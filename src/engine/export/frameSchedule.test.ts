import { describe, expect, it } from 'vitest';
import {
  buildExportFrameSchedule,
  buildFrameTimestampEntry,
  computeExportFrameCount,
} from './frameSchedule';

describe('export frame schedule', () => {
  it('computes frame count using ceil(total * fps)', () => {
    expect(computeExportFrameCount(2.5, 30)).toBe(75);
    expect(computeExportFrameCount(1.01, 60)).toBe(61);
  });

  it('generates monotonic microsecond timestamps and forces keyframe every 2 seconds', () => {
    const schedule = buildExportFrameSchedule(4.1, 30);
    expect(schedule[0]).toEqual({
      frameIndex: 0,
      timeSec: 0,
      timestampUs: 0,
      durationUs: 33333,
      keyFrame: true,
    });

    expect(schedule[1]?.keyFrame).toBe(false);
    expect(schedule[60]?.keyFrame).toBe(true); // 2 seconds at 30fps
    expect(schedule[120]?.keyFrame).toBe(true); // 4 seconds at 30fps

    const f59 = buildFrameTimestampEntry(59, 60);
    const f60 = buildFrameTimestampEntry(60, 60);
    expect(f60.timestampUs).toBe(1_000_000);
    expect(f60.timestampUs).toBeGreaterThan(f59.timestampUs);
  });
});
