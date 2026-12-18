export interface FrameTimestampEntry {
  frameIndex: number;
  timeSec: number;
  timestampUs: number;
  durationUs: number;
  keyFrame: boolean;
}

export function computeExportFrameCount(totalDurationSec: number, fps: number): number {
  const safeDuration = Math.max(0.1, Number.isFinite(totalDurationSec) ? totalDurationSec : 0.1);
  const safeFps = Math.max(1, Math.round(fps));
  return Math.max(1, Math.ceil(safeDuration * safeFps));
}

export function buildFrameTimestampEntry(frameIndex: number, fps: number): FrameTimestampEntry {
  const safeFps = Math.max(1, Math.round(fps));
  const keyFrameInterval = Math.max(1, safeFps * 2); // Keyframe every 2 seconds
  return {
    frameIndex,
    timeSec: frameIndex / safeFps,
    timestampUs: Math.round((frameIndex * 1_000_000) / safeFps),
    durationUs: Math.round(1_000_000 / safeFps),
    keyFrame: frameIndex % keyFrameInterval === 0,
  };
}

export function buildExportFrameSchedule(
  totalDurationSec: number,
  fps: number,
): FrameTimestampEntry[] {
  const count = computeExportFrameCount(totalDurationSec, fps);
  const entries: FrameTimestampEntry[] = [];
  for (let i = 0; i < count; i += 1) {
    entries.push(buildFrameTimestampEntry(i, fps));
  }
  return entries;
}
