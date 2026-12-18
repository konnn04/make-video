import * as THREE from 'three';
import { paintDemoFrame } from '@/engine/media/demoAssets';
import type { AssetMeta, Project } from '@/engine/types';
import { loadAssetBlob } from '@/lib/idb';
import type { TextureTier, ThreeCardSpec } from '../types';

export const DEFAULT_THREE_TEXTURE_BUDGET_BYTES = 1024 * 1024 * 1024; // 1.0 GB

export interface VisibilityPlanInput {
  id: string;
  assetId: string;
  startTime?: number;
  endTime?: number;
}

/**
 * Deterministic window visibility plan for a timestamp t.
 * Returns the exact set of card IDs active at t (plus optional lookahead window for pre-warming).
 */
export function computeVisibilityPlan(
  cards: VisibilityPlanInput[],
  timeSec: number,
  lookaheadSec = 0,
  maxVisible = 60,
): Set<string> {
  const active: VisibilityPlanInput[] = [];
  for (const card of cards) {
    const start = card.startTime ?? -Infinity;
    const end = card.endTime ?? Infinity;
    if (timeSec >= start - 0.001 && timeSec <= end + lookaheadSec + 0.001) {
      active.push(card);
    }
  }

  const bounded = active.slice(0, Math.max(1, maxVisible));
  return new Set(bounded.map((c) => c.id));
}

export function selectTierForDistance(
  distanceFromFocus: number,
  options: { safeMode?: boolean; isHero?: boolean } = {},
): TextureTier {
  if (options.safeMode) {
    return options.isHero || distanceFromFocus < 1.5 ? 1024 : 512;
  }
  if (options.isHero || distanceFromFocus < 2.2) return 2048;
  if (distanceFromFocus < 8.5) return 1024;
  return 512;
}

export function estimateMipmappedTextureBytes(width: number, height: number): number {
  // RGBA8 base level + ~33.3% mipmap pyramid overhead
  return Math.round(Math.max(1, width) * Math.max(1, height) * 4 * 1.334);
}

export function computeTierDimensions(
  srcWidth: number,
  srcHeight: number,
  tier: TextureTier,
): { width: number; height: number } {
  const w = Math.max(2, srcWidth);
  const h = Math.max(2, srcHeight);
  const maxSide = Math.max(w, h);
  if (maxSide <= tier) {
    return { width: Math.round(w), height: Math.round(h) };
  }
  const scale = tier / maxSide;
  return {
    width: Math.max(2, Math.round(w * scale)),
    height: Math.max(2, Math.round(h * scale)),
  };
}

export interface TextureCacheEntry<T> {
  key: string;
  assetId: string;
  tier: TextureTier;
  bytes: number;
  lastUsedSeq: number;
  value: T;
}

/**
 * Pure deterministic LRU cache tracking GPU byte budget and active window retention.
 * Decoupled from WebGL so eviction behavior is 100% unit-testable in Node.
 */
export class TextureLruStore<T> {
  private entries = new Map<string, TextureCacheEntry<T>>();
  private totalBytes = 0;
  private seq = 0;
  readonly budgetBytes: number;
  private readonly onDispose: (entry: TextureCacheEntry<T>) => void;

  constructor(
    budgetBytes = DEFAULT_THREE_TEXTURE_BUDGET_BYTES,
    onDispose: (entry: TextureCacheEntry<T>) => void,
  ) {
    this.budgetBytes = Math.max(1024, budgetBytes);
    this.onDispose = onDispose;
  }

  static makeKey(assetId: string, tier: TextureTier): string {
    return `${assetId}@${tier}`;
  }

  get(key: string): TextureCacheEntry<T> | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    this.seq += 1;
    entry.lastUsedSeq = this.seq;
    return entry;
  }

  has(key: string): boolean {
    return this.entries.has(key);
  }

  set(assetId: string, tier: TextureTier, bytes: number, value: T): TextureCacheEntry<T> {
    const key = TextureLruStore.makeKey(assetId, tier);
    const existing = this.entries.get(key);
    if (existing) {
      this.totalBytes -= existing.bytes;
      this.onDispose(existing);
      this.entries.delete(key);
    }

    this.seq += 1;
    const entry: TextureCacheEntry<T> = {
      key,
      assetId,
      tier,
      bytes: Math.max(0, bytes),
      lastUsedSeq: this.seq,
      value,
    };
    this.entries.set(key, entry);
    this.totalBytes += entry.bytes;
    this.evictToBudget();
    return entry;
  }

  evictOutsideWindow(activeKeys: Set<string>, minKeepCount = 0): string[] {
    const evicted: string[] = [];
    if (this.entries.size <= minKeepCount) return evicted;

    const candidates = Array.from(this.entries.values())
      .filter((e) => !activeKeys.has(e.key))
      .sort((a, b) => a.lastUsedSeq - b.lastUsedSeq);

    for (const entry of candidates) {
      if (this.entries.size <= minKeepCount) break;
      this.entries.delete(entry.key);
      this.totalBytes -= entry.bytes;
      this.onDispose(entry);
      evicted.push(entry.key);
    }
    return evicted;
  }

  evictToBudget(protectedKeys?: Set<string>): string[] {
    const evicted: string[] = [];
    if (this.totalBytes <= this.budgetBytes) return evicted;

    const ordered = Array.from(this.entries.values()).sort(
      (a, b) => a.lastUsedSeq - b.lastUsedSeq,
    );

    for (const entry of ordered) {
      if (this.totalBytes <= this.budgetBytes) break;
      if (protectedKeys?.has(entry.key)) continue;
      this.entries.delete(entry.key);
      this.totalBytes -= entry.bytes;
      this.onDispose(entry);
      evicted.push(entry.key);
    }
    return evicted;
  }

  getTotalBytes(): number {
    return this.totalBytes;
  }

  getCount(): number {
    return this.entries.size;
  }

  keys(): string[] {
    return Array.from(this.entries.keys());
  }

  clear(): void {
    for (const entry of this.entries.values()) {
      this.onDispose(entry);
    }
    this.entries.clear();
    this.totalBytes = 0;
  }
}

export interface LoadedThreeTexture {
  texture: THREE.Texture;
  width: number;
  height: number;
}

/**
 * Browser-side Three.js texture manager with tiered decoding (512/1024/2048),
 * immediate ImageBitmap cleanup after GPU upload, mipmapping, and LRU eviction.
 */
export class ThreeTexturePool {
  private readonly store: TextureLruStore<LoadedThreeTexture>;
  private readonly pending = new Map<string, Promise<LoadedThreeTexture | null>>();
  private readonly videoFallbackSet = new Set<string>();
  private readonly renderer: THREE.WebGLRenderer | null;

  constructor(
    renderer: THREE.WebGLRenderer | null,
    budgetBytes = DEFAULT_THREE_TEXTURE_BUDGET_BYTES,
  ) {
    this.renderer = renderer;
    this.store = new TextureLruStore<LoadedThreeTexture>(budgetBytes, (entry) => {
      entry.value.texture.dispose();
    });
  }

  getTexture(assetId: string, tier: TextureTier): LoadedThreeTexture | null {
    const exact = this.store.get(TextureLruStore.makeKey(assetId, tier));
    if (exact) return exact.value;

    // Graceful fallback to another cached tier for the same asset if available
    for (const fallbackTier of [2048, 1024, 512] as TextureTier[]) {
      const hit = this.store.get(TextureLruStore.makeKey(assetId, fallbackTier));
      if (hit) return hit.value;
    }
    return null;
  }

  getStats(): { totalBytes: number; budgetBytes: number; activeTextures: number; videoFallbackCount: number } {
    return {
      totalBytes: this.store.getTotalBytes(),
      budgetBytes: this.store.budgetBytes,
      activeTextures: this.store.getCount(),
      videoFallbackCount: this.videoFallbackSet.size,
    };
  }

  getVideoFallbackAssetIds(): string[] {
    return Array.from(this.videoFallbackSet);
  }

  async prepareTexturesForCards(
    project: Project,
    cards: Array<{ spec: ThreeCardSpec; tier: TextureTier }>,
  ): Promise<void> {
    const activeKeys = new Set<string>();
    const tasks: Promise<unknown>[] = [];

    for (const item of cards) {
      const meta = project.assets[item.spec.assetId];
      if (!meta) continue;
      const key = TextureLruStore.makeKey(meta.id, item.tier);
      activeKeys.add(key);

      if (!this.store.has(key)) {
        tasks.push(this.loadTier(meta, item.tier));
      } else {
        this.store.get(key);
      }
    }

    if (tasks.length > 0) {
      await Promise.all(tasks);
    }

    // Keep up to 72 textures warm; evict older entries outside current window first
    this.store.evictOutsideWindow(activeKeys, 72);
    this.store.evictToBudget(activeKeys);
  }

  private async loadTier(meta: AssetMeta, tier: TextureTier): Promise<LoadedThreeTexture | null> {
    const key = TextureLruStore.makeKey(meta.id, tier);
    const inflight = this.pending.get(key);
    if (inflight) return inflight;

    const promise = (async (): Promise<LoadedThreeTexture | null> => {
      try {
        const dims = computeTierDimensions(meta.width, meta.height, tier);

        if (meta.kind === 'video') {
          this.videoFallbackSet.add(meta.id);
        }

        if (meta.isDemo) {
          const canvas = document.createElement('canvas');
          canvas.width = dims.width;
          canvas.height = dims.height;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            paintDemoFrame(ctx, dims.width, dims.height, meta.demoSeed ?? 101, 0);
          }
          const texture = this.finalizeCanvasTexture(canvas);
          const bytes = estimateMipmappedTextureBytes(dims.width, dims.height);
          const record = { texture, width: dims.width, height: dims.height };
          this.store.set(meta.id, tier, bytes, record);
          return record;
        }

        const blob = await loadAssetBlob(meta.id);
        if (!blob) return null;

        if (meta.kind === 'video') {
          const firstFrameCanvas = await extractVideoFirstFrameCanvas(blob, dims.width, dims.height);
          const texture = this.finalizeCanvasTexture(firstFrameCanvas);
          const bytes = estimateMipmappedTextureBytes(firstFrameCanvas.width, firstFrameCanvas.height);
          const record = {
            texture,
            width: firstFrameCanvas.width,
            height: firstFrameCanvas.height,
          };
          this.store.set(meta.id, tier, bytes, record);
          return record;
        }

        const bitmap = await createImageBitmap(blob, {
          resizeWidth: dims.width,
          resizeHeight: dims.height,
          resizeQuality: 'high',
        });

        try {
          const uploadCanvas = document.createElement('canvas');
          uploadCanvas.width = bitmap.width;
          uploadCanvas.height = bitmap.height;
          const uctx = uploadCanvas.getContext('2d');
          if (uctx) {
            uctx.drawImage(bitmap, 0, 0);
          }
          const texture = this.finalizeCanvasTexture(uploadCanvas);
          const bytes = estimateMipmappedTextureBytes(bitmap.width, bitmap.height);
          const record = { texture, width: bitmap.width, height: bitmap.height };
          this.store.set(meta.id, tier, bytes, record);
          return record;
        } finally {
          bitmap.close();
        }
      } finally {
        this.pending.delete(key);
      }
    })();

    this.pending.set(key, promise);
    return promise;
  }

  private finalizeCanvasTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.needsUpdate = true;
    if (this.renderer) {
      this.renderer.initTexture(texture);
    }
    return texture;
  }

  dispose(): void {
    this.store.clear();
    this.pending.clear();
    this.videoFallbackSet.clear();
  }
}

async function extractVideoFirstFrameCanvas(
  blob: Blob,
  targetW: number,
  targetH: number,
): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');

  const url = URL.createObjectURL(blob);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';

  try {
    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      video.onloadeddata = done;
      video.onerror = done;
      video.src = url;
      setTimeout(done, 800);
    });
    if (ctx && video.readyState >= 2) {
      ctx.drawImage(video, 0, 0, targetW, targetH);
    } else if (ctx) {
      paintDemoFrame(ctx, targetW, targetH, 404, 0);
    }
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
  return canvas;
}

export function estimateThreeProjectGpuBytes(
  project: Project,
  maxTier: TextureTier = 2048,
): number {
  let total = 0;
  for (const asset of Object.values(project.assets)) {
    const dims = computeTierDimensions(asset.width, asset.height, maxTier);
    total += estimateMipmappedTextureBytes(dims.width, dims.height);
  }
  return total;
}
