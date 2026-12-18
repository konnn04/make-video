import { ALL_FORMATS, BlobSource, Input, VideoSampleSink } from 'mediabunny';
import { CanvasSource, Texture } from 'pixi.js';
import type { AssetMeta, MediaSourceAccessor, Project } from '@/engine/types';
import { computeTimeline, getActiveSectionsAt } from '@/engine/timeline/timeline';
import { loadAssetBlob } from '@/lib/idb';
import { clamp } from '@/lib/math';
import { paintDemoFrame } from './demoAssets';

interface ImageCacheEntry {
  texture: Texture;
  bitmap?: ImageBitmap;
  canvas?: HTMLCanvasElement;
}

interface LookAheadFrame {
  timeSec: number;
  bitmap: ImageBitmap;
}

interface VideoDecoderEntry {
  instanceKey: string;
  assetId: string;
  kind: 'mediabunny' | 'html' | 'demo';
  width: number;
  height: number;
  duration: number;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: Texture;
  seed?: number;
  input?: Input;
  sink?: VideoSampleSink;
  lookAhead: LookAheadFrame[];
  videoEl?: HTMLVideoElement;
  objectUrl?: string;
  lastSampleTime?: number;
}

const LOOKAHEAD_CACHE_LIMIT = 4;

export function makeVideoInstanceKey(sectionId: string, slotId: string, assetId: string): string {
  return `${sectionId}::${slotId}::${assetId}`;
}

export function resolveVideoSampleTime(
  localTime: number,
  videoDuration: number,
  trimStart: number,
  endBehavior: 'loop' | 'freeze',
  speed = 1,
): number {
  const safeDur = Math.max(0.05, videoDuration);
  const start = Math.max(0, Math.min(safeDur - 0.05, trimStart));
  const playable = Math.max(0.05, safeDur - start);
  const safeSpeed = clamp(Number.isFinite(speed) ? speed : 1, 0.25, 4);
  const scaledTime = Math.max(0, localTime) * safeSpeed;

  if (endBehavior === 'loop') {
    return start + (scaledTime % playable);
  }
  return Math.min(safeDur - 0.02, start + scaledTime);
}

/**
 * Manages decoded GPU textures for images and independent per-slot video decoder instances.
 * Keeping independent decoder instances per (sectionId, slotId, assetId) guarantees that two
 * overlapping sections A and B during a transition never clobber each other's video frame.
 */
export class MediaRuntime implements MediaSourceAccessor {
  private mode: 'preview' | 'export';
  private images = new Map<string, ImageCacheEntry>();
  private videos = new Map<string, VideoDecoderEntry>();
  private latestKeyByAsset = new Map<string, string>();
  private pendingImageLoads = new Map<string, Promise<void>>();
  private pendingVideoInits = new Map<string, Promise<void>>();

  constructor(mode: 'preview' | 'export') {
    this.mode = mode;
  }

  getImageTexture(assetId: string): Texture | null {
    return this.images.get(assetId)?.texture ?? null;
  }

  getSlotVideoTexture(
    sectionId: string,
    slotId: string,
    assetId: string,
    mediaTimeSec: number,
    endBehavior: 'loop' | 'freeze',
    speed = 1,
  ): Texture | null {
    const key = makeVideoInstanceKey(sectionId, slotId, assetId);
    const entry = this.videos.get(key);
    if (!entry) {
      return this.getVideoTexture(assetId, mediaTimeSec, endBehavior, speed);
    }
    return this.readEntryTexture(entry, mediaTimeSec, endBehavior, speed);
  }

  getVideoTexture(
    assetId: string,
    mediaTimeSec: number,
    endBehavior: 'loop' | 'freeze',
    speed = 1,
  ): Texture | null {
    const mappedKey = this.latestKeyByAsset.get(assetId);
    const entry =
      (mappedKey ? this.videos.get(mappedKey) : undefined) ??
      Array.from(this.videos.values()).find((v) => v.assetId === assetId);
    if (!entry) return null;
    return this.readEntryTexture(entry, mediaTimeSec, endBehavior, speed);
  }

  private readEntryTexture(
    entry: VideoDecoderEntry,
    mediaTimeSec: number,
    endBehavior: 'loop' | 'freeze',
    speed: number,
  ): Texture {
    if (entry.kind === 'demo') {
      const t = resolveVideoSampleTime(mediaTimeSec, entry.duration, 0, endBehavior, speed);
      if (entry.lastSampleTime === undefined || Math.abs(entry.lastSampleTime - t) > 0.0005) {
        paintDemoFrame(entry.ctx, entry.width, entry.height, entry.seed ?? 404, t);
        entry.texture.source.update();
        entry.lastSampleTime = t;
      }
    }
    return entry.texture;
  }

  async prepareFrameMedia(project: Project, timeSec: number): Promise<void> {
    const timeline = computeTimeline(project.sections);
    const active = getActiveSectionsAt(timeline, timeSec);
    const frameStepSec = 1 / Math.max(1, project.output.fps || 30);

    const activeVideoKeys = new Set<string>();
    const tasks: Promise<void>[] = [];

    for (const slice of active) {
      for (const [slotId, assetId] of Object.entries(slice.section.slots)) {
        if (!assetId) continue;
        const meta = project.assets[assetId];
        if (!meta) continue;

        if (meta.kind === 'image') {
          if (!this.images.has(assetId)) {
            tasks.push(this.ensureImageLoaded(meta));
          }
        } else {
          const instanceKey = makeVideoInstanceKey(slice.section.id, slotId, assetId);
          activeVideoKeys.add(instanceKey);
          this.latestKeyByAsset.set(assetId, instanceKey);

          const vOpts = slice.section.slotVideoOptions?.[slotId] ?? slice.section.videoOptions;
          const trimStart = vOpts?.trimStart ?? 0;
          const endBehavior = vOpts?.endBehavior ?? 'loop';
          const speed = vOpts?.speed ?? 1;
          tasks.push(
            this.ensureVideoFrameAt(
              instanceKey,
              meta,
              slice.localTime,
              trimStart,
              endBehavior,
              speed,
              frameStepSec,
            ),
          );
        }
      }
    }

    // Free independent video decoder instances as soon as an outgoing transition section ends
    for (const [key, entry] of this.videos.entries()) {
      if (!activeVideoKeys.has(key)) {
        this.disposeVideoEntry(entry);
        this.videos.delete(key);
      }
    }

    if (tasks.length > 0) {
      await Promise.all(tasks);
    }
  }

  private async ensureImageLoaded(meta: AssetMeta): Promise<void> {
    if (this.images.has(meta.id)) return;
    const inflight = this.pendingImageLoads.get(meta.id);
    if (inflight) return inflight;

    const promise = (async () => {
      try {
        if (meta.isDemo) {
          const canvas = document.createElement('canvas');
          canvas.width = 1280;
          canvas.height = 720;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            paintDemoFrame(ctx, canvas.width, canvas.height, meta.demoSeed ?? 101, 0);
          }
          const texture = new Texture({ source: new CanvasSource({ resource: canvas }) });
          this.images.set(meta.id, { texture, canvas });
          return;
        }

        const blob = await loadAssetBlob(meta.id);
        if (!blob) return;
        const bitmap = await createImageBitmap(blob);
        const texture = Texture.from(bitmap);
        this.images.set(meta.id, { texture, bitmap });
      } finally {
        this.pendingImageLoads.delete(meta.id);
      }
    })();

    this.pendingImageLoads.set(meta.id, promise);
    return promise;
  }

  private async ensureVideoFrameAt(
    instanceKey: string,
    meta: AssetMeta,
    localTime: number,
    trimStart: number,
    endBehavior: 'loop' | 'freeze',
    speed: number,
    frameStepSec: number,
  ): Promise<void> {
    let entry = this.videos.get(instanceKey);
    if (!entry) {
      const inflight = this.pendingVideoInits.get(instanceKey);
      if (inflight) {
        await inflight;
        entry = this.videos.get(instanceKey);
      } else {
        const initPromise = this.initVideoEntry(instanceKey, meta);
        this.pendingVideoInits.set(instanceKey, initPromise);
        try {
          await initPromise;
        } finally {
          this.pendingVideoInits.delete(instanceKey);
        }
        entry = this.videos.get(instanceKey);
      }
    }

    if (!entry) return;

    const targetTime = resolveVideoSampleTime(
      localTime,
      entry.duration,
      trimStart,
      endBehavior,
      speed,
    );

    if (entry.kind === 'demo') {
      paintDemoFrame(entry.ctx, entry.width, entry.height, entry.seed ?? 404, targetTime);
      entry.texture.source.update();
      entry.lastSampleTime = targetTime;
      return;
    }

    // Export ALWAYS uses Mediabunny VideoSampleSink for frame-accurate WebCodecs decoding
    if (entry.kind === 'mediabunny' && entry.sink) {
      if (
        entry.lastSampleTime !== undefined &&
        Math.abs(entry.lastSampleTime - targetTime) < 0.002
      ) {
        return;
      }

      const cachedIdx = entry.lookAhead.findIndex(
        (f) => Math.abs(f.timeSec - targetTime) < 0.004,
      );
      if (cachedIdx >= 0) {
        const hit = entry.lookAhead[cachedIdx]!;
        entry.ctx.drawImage(hit.bitmap, 0, 0, entry.width, entry.height);
        entry.texture.source.update();
        entry.lastSampleTime = targetTime;
        // Drop older look-ahead entries behind targetTime
        const stale = entry.lookAhead.splice(0, cachedIdx + 1);
        for (const item of stale) item.bitmap.close();
        return;
      }

      const sample = await entry.sink.getSample(targetTime);
      if (sample) {
        try {
          sample.draw(entry.ctx, 0, 0, entry.width, entry.height);
          entry.texture.source.update();
          entry.lastSampleTime = targetTime;
        } finally {
          sample.close();
        }
      }

      // Populate tiny 2-frame look-ahead cache when empty so sequential frames hit warm decodes
      if (entry.lookAhead.length === 0 && typeof createImageBitmap !== 'undefined') {
        for (let k = 1; k <= 2; k += 1) {
          const futureLocal = localTime + k * frameStepSec;
          const futureTarget = resolveVideoSampleTime(
            futureLocal,
            entry.duration,
            trimStart,
            endBehavior,
            speed,
          );
          const nextSample = await entry.sink.getSample(futureTarget);
          if (!nextSample) break;
          try {
            const tempCanvas = document.createElement('canvas');
            tempCanvas.width = entry.width;
            tempCanvas.height = entry.height;
            const tempCtx = tempCanvas.getContext('2d');
            if (tempCtx) {
              nextSample.draw(tempCtx, 0, 0, entry.width, entry.height);
              const bmp = await createImageBitmap(tempCanvas);
              if (entry.lookAhead.length >= LOOKAHEAD_CACHE_LIMIT) {
                const evicted = entry.lookAhead.shift();
                evicted?.bitmap.close();
              }
              entry.lookAhead.push({ timeSec: futureTarget, bitmap: bmp });
            }
          } finally {
            nextSample.close();
          }
        }
      }
      return;
    }

    // Preview HTMLVideoElement seek path
    if (entry.kind === 'html' && entry.videoEl) {
      const video = entry.videoEl;
      if (Math.abs(video.currentTime - targetTime) > 0.03) {
        await seekHtmlVideo(video, targetTime);
      }
      entry.ctx.drawImage(video, 0, 0, entry.width, entry.height);
      entry.texture.source.update();
      entry.lastSampleTime = targetTime;
    }
  }

  private async initVideoEntry(instanceKey: string, meta: AssetMeta): Promise<void> {
    if (this.videos.has(instanceKey)) return;

    const canvas = document.createElement('canvas');
    const maxDim = this.mode === 'preview' ? 960 : 1920;
    const scale = Math.min(1, maxDim / Math.max(meta.width, meta.height, 1));
    const width = Math.max(2, Math.round(meta.width * scale));
    const height = Math.max(2, Math.round(meta.height * scale));
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const texture = new Texture({ source: new CanvasSource({ resource: canvas }) });

    if (meta.isDemo) {
      paintDemoFrame(ctx, width, height, meta.demoSeed ?? 404, 0);
      texture.source.update();
      this.videos.set(instanceKey, {
        instanceKey,
        assetId: meta.id,
        kind: 'demo',
        width,
        height,
        duration: meta.duration ?? 8,
        canvas,
        ctx,
        texture,
        seed: meta.demoSeed ?? 404,
        lookAhead: [],
      });
      return;
    }

    const blob = await loadAssetBlob(meta.id);
    if (!blob) return;

    // Export path: independent Mediabunny demuxer + WebCodecs VideoDecoder per slot instance
    if (this.mode === 'export') {
      const input = new Input({
        source: new BlobSource(blob),
        formats: ALL_FORMATS,
      });
      const track = await input.getPrimaryVideoTrack();
      if (track && (await track.canDecode())) {
        const duration = await track.computeDuration();
        const sink = new VideoSampleSink(track);
        this.videos.set(instanceKey, {
          instanceKey,
          assetId: meta.id,
          kind: 'mediabunny',
          width,
          height,
          duration: Math.max(0.1, duration),
          canvas,
          ctx,
          texture,
          input,
          sink,
          lookAhead: [],
        });
        return;
      }
      input.dispose();
    }

    const objectUrl = URL.createObjectURL(blob);
    const videoEl = document.createElement('video');
    videoEl.muted = true;
    videoEl.playsInline = true;
    videoEl.preload = 'auto';
    videoEl.src = objectUrl;
    await new Promise<void>((resolve) => {
      videoEl.onloadeddata = () => resolve();
      videoEl.onerror = () => resolve();
    });

    this.videos.set(instanceKey, {
      instanceKey,
      assetId: meta.id,
      kind: 'html',
      width,
      height,
      duration:
        Number.isFinite(videoEl.duration) && videoEl.duration > 0
          ? videoEl.duration
          : (meta.duration ?? 5),
      canvas,
      ctx,
      texture,
      videoEl,
      objectUrl,
      lookAhead: [],
    });
  }

  private disposeVideoEntry(vid: VideoDecoderEntry): void {
    for (const cached of vid.lookAhead) {
      cached.bitmap.close();
    }
    vid.lookAhead.length = 0;
    vid.texture.destroy(true);
    vid.input?.dispose();
    if (vid.videoEl) {
      vid.videoEl.pause();
      vid.videoEl.removeAttribute('src');
      vid.videoEl.load();
    }
    if (vid.objectUrl) {
      URL.revokeObjectURL(vid.objectUrl);
    }
  }

  getActiveVideoInstanceCount(): number {
    return this.videos.size;
  }

  dispose(): void {
    for (const img of this.images.values()) {
      img.texture.destroy(true);
      img.bitmap?.close();
    }
    this.images.clear();

    for (const vid of this.videos.values()) {
      this.disposeVideoEntry(vid);
    }
    this.videos.clear();
    this.latestKeyByAsset.clear();
  }
}

function seekHtmlVideo(video: HTMLVideoElement, timeSec: number): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      video.removeEventListener('seeked', done);
      resolve();
    };
    video.addEventListener('seeked', done);
    video.currentTime = timeSec;
    setTimeout(done, 120);
  });
}
