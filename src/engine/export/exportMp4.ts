import {
  AudioBufferSource,
  BufferTarget,
  EncodedPacket,
  EncodedVideoPacketSource,
  Mp4OutputFormat,
  Output,
  getFirstEncodableAudioCodec,
  type VideoCodec,
} from 'mediabunny';
import { renderAudioMix } from '@/engine/audio/audioLibrary';
import { probeEncoderConfig } from '@/engine/capabilities/systemCheck';
import { resolveProject } from '@/templates/mix';
import { createProjectRenderSession } from '@/templates/projectSession';
import { computeTimeline, getActiveSectionsAt } from '@/engine/timeline/timeline';
import type { FrameContext, Project } from '@/engine/types';
import { ensureFontsReady } from '@/lib/fonts';
import { buildFrameTimestampEntry, computeExportFrameCount } from './frameSchedule';

export interface ExportProgress {
  framesDone: number;
  totalFrames: number;
  elapsedMs: number;
  etaMs: number;
  previewDataUrl?: string;
}

export interface ExportOptions {
  project: Project;
  width: number;
  height: number;
  fps: number;
  bitrateMbps: number;
  safeMode?: boolean;
  signal?: AbortSignal;
  onProgress?: (progress: ExportProgress) => void;
}

export interface ExportResult {
  blob: Blob;
  totalFrames: number;
  durationMs: number;
  codecString: string;
  muxerCodec: VideoCodec;
  hardwareAccelerated: boolean;
  /** Có ghép nhạc vào video hay không (false nếu không có nhạc hoặc trình duyệt không mã hoá được). */
  audioIncluded: boolean;
}

/**
 * Exports a Project deterministically to an MP4 Blob using an offscreen `TemplateRenderSession`
 * (backend-agnostic: does not know whether PixiJS or Three.js renders each frame),
 * WebCodecs `VideoEncoder` with queue back-pressure, and Mediabunny MP4 muxing.
 *
 * Extension points:
 * - Audio: nhạc nền (project.audio) được dựng bằng OfflineAudioContext rồi mã hoá bằng `AudioBufferSource`.
 * - Phase 2 Motion Blur: render `subFrameCount` sub-steps per frame `i` and accumulate before `new VideoFrame`.
 */
export async function exportProjectToMp4(options: ExportOptions): Promise<ExportResult> {
  const { width, height, fps, bitrateMbps, safeMode, signal, onProgress } = options;
  // Áp ràng buộc liên kết trước khi tính timeline => xuất video khớp 100% với xem trước
  const project = resolveProject(options.project);

  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    throw new Error('Trình duyệt không hỗ trợ WebCodecs (VideoEncoder / VideoFrame).');
  }

  const bitrateBps = Math.max(500_000, Math.round(bitrateMbps * 1_000_000));
  const probe = await probeEncoderConfig(width, height, fps, bitrateBps);
  if (!probe.supported) {
    throw new Error(probe.reason ?? 'Cấu hình xuất video không được GPU/trình duyệt hỗ trợ.');
  }

  await ensureFontsReady();

  const timeline = computeTimeline(project.sections);
  const totalFrames = computeExportFrameCount(timeline.totalDuration, fps);

  const exportProject: Project = {
    ...project,
    output: { width, height, fps },
  };

  const session = await createProjectRenderSession({
    project: exportProject,
    width,
    height,
    mode: 'export',
    preserveDrawingBuffer: true,
    antialias: true,
    safeMode: Boolean(safeMode),
  });

  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = 192;
  thumbCanvas.height = Math.max(2, Math.round((192 * height) / width));
  const thumbCtx = thumbCanvas.getContext('2d');

  const target = new BufferTarget();
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
    target,
  });
  const videoSource = new EncodedVideoPacketSource(probe.muxerCodec);
  output.addVideoTrack(videoSource, { frameRate: fps });

  // Nhạc nền: dựng sẵn (cắt, đặt vị trí, fade) rồi mã hoá AAC (hoặc Opus) song song với video
  let audioSource: AudioBufferSource | null = null;
  let audioMix: AudioBuffer | null = null;
  if (project.audio) {
    const codec = await getFirstEncodableAudioCodec(['aac', 'opus']).catch(() => null);
    if (codec) {
      audioMix = await renderAudioMix(project.audio, timeline.totalDuration).catch(() => null);
      if (audioMix) {
        audioSource = new AudioBufferSource({ codec, bitrate: 160_000 });
        output.addAudioTrack(audioSource);
      }
    }
  }
  await output.start();
  const audioDone: Promise<void> = audioSource && audioMix
    ? audioSource.add(audioMix).then(() => audioSource!.close())
    : Promise.resolve();

  let muxChain: Promise<void> = Promise.resolve();
  let encoderError: Error | null = null;
  let encoderClosed = false;

  const encoder = new VideoEncoder({
    output: (chunk, metadata) => {
      const packet = EncodedPacket.fromEncodedChunk(chunk);
      muxChain = muxChain.then(() => videoSource.add(packet, metadata));
    },
    error: (err) => {
      encoderError = err instanceof Error ? err : new Error(String(err));
    },
  });

  try {
    encoder.configure({
      codec: probe.codecString,
      width,
      height,
      bitrate: bitrateBps,
      framerate: fps,
      hardwareAcceleration: probe.hardwareAcceleration,
      latencyMode: 'quality',
    });

    const startedAt = performance.now();

    for (let i = 0; i < totalFrames; i += 1) {
      if (signal?.aborted) {
        throw new DOMException('Export cancelled by user.', 'AbortError');
      }
      if (encoderError) {
        throw encoderError;
      }

      const schedule = buildFrameTimestampEntry(i, fps);
      const activeSlices = getActiveSectionsAt(timeline, schedule.timeSec);
      const frameCtx: FrameContext = {
        width,
        height,
        fps,
        activeSlices,
        totalDuration: timeline.totalDuration,
        mode: 'export',
        previewDegraded: false,
      };

      await session.prepareFrame(exportProject, schedule.timeSec, frameCtx);
      session.renderFrame(exportProject, schedule.timeSec, frameCtx);

      // Apply encoder back-pressure so GPU/RAM frames do not queue unboundedly
      while (encoder.encodeQueueSize >= 4) {
        if (signal?.aborted) {
          throw new DOMException('Export cancelled by user.', 'AbortError');
        }
        if (encoderError) {
          throw encoderError;
        }
        await waitTick(8);
      }

      const videoFrame = new VideoFrame(session.canvas, {
        timestamp: schedule.timestampUs,
        duration: schedule.durationUs,
      });

      try {
        encoder.encode(videoFrame, { keyFrame: schedule.keyFrame });
      } finally {
        videoFrame.close();
      }

      let previewDataUrl: string | undefined;
      if (thumbCtx && (i === 0 || i % 10 === 0 || i === totalFrames - 1)) {
        thumbCtx.drawImage(session.canvas, 0, 0, thumbCanvas.width, thumbCanvas.height);
        previewDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.65);
      }

      const elapsedMs = performance.now() - startedAt;
      const framesDone = i + 1;
      const avgPerFrame = elapsedMs / framesDone;
      const etaMs = Math.max(0, (totalFrames - framesDone) * avgPerFrame);

      onProgress?.({
        framesDone,
        totalFrames,
        elapsedMs,
        etaMs,
        previewDataUrl,
      });

      if (i % 2 === 0) {
        await waitTick(0);
      }
    }

    await encoder.flush();
    if (encoderError) {
      throw encoderError;
    }
    await muxChain;
    videoSource.close();
    await audioDone;
    await output.finalize();

    const buffer = target.buffer;
    if (!buffer) {
      throw new Error('Không thể tạo dữ liệu MP4 đầu ra.');
    }

    return {
      blob: new Blob([buffer], { type: 'video/mp4' }),
      totalFrames,
      durationMs: performance.now() - startedAt,
      codecString: probe.codecString,
      muxerCodec: probe.muxerCodec,
      hardwareAccelerated: probe.isHardware,
      audioIncluded: audioSource !== null,
    };
  } catch (err) {
    if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
      await output.cancel().catch(() => {});
    }
    throw err;
  } finally {
    if (!encoderClosed) {
      try {
        if (encoder.state !== 'closed') {
          encoder.close();
        }
        encoderClosed = true;
      } catch {
        // Ignore close errors
      }
    }
    session.dispose();
  }
}

function waitTick(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
