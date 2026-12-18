import { describe, expect, it } from 'vitest';
import { getBeatMarkers, getHalfBeatSeconds, quantizeToHalfBeat } from './beatGrid';
import { snapDuration } from './timeline';

describe('beatGrid and beat snapping', () => {
  it('computes half-beat duration accurately from BPM', () => {
    expect(getHalfBeatSeconds(120)).toBeCloseTo(0.25, 6);
    expect(getHalfBeatSeconds(60)).toBeCloseTo(0.5, 6);
  });

  it('quantizes section durations to multiples of half-beat while respecting min/max', () => {
    const bounds = { minDuration: 0.7, maxDuration: 2.0 };
    // At 120 BPM, half-beat = 0.25s
    expect(quantizeToHalfBeat(1.12, 120, bounds)).toBe(1.0);
    expect(quantizeToHalfBeat(1.15, 120, bounds)).toBe(1.25);
    // Clamped to minDuration
    expect(quantizeToHalfBeat(0.3, 120, bounds)).toBe(0.7);
    // Clamped to maxDuration
    expect(quantizeToHalfBeat(3.0, 120, bounds)).toBe(2.0);
  });

  it('integrates beatSnap cleanly into snapDuration unless Shift freeMode is active', () => {
    const bounds = { minDuration: 0.7, maxDuration: 3.0 };
    expect(snapDuration(1.18, bounds, false, { enabled: true, bpm: 120 })).toBe(1.25);
    expect(snapDuration(1.18, bounds, true, { enabled: true, bpm: 120 })).toBe(1.18);
    expect(snapDuration(1.18, bounds, false, { enabled: false, bpm: 120 })).toBe(1.2);
  });

  it('generates beat markers with downbeats every 4 beats', () => {
    const markers = getBeatMarkers(2.5, 120); // 1 beat = 0.5s -> 0, 0.5, 1.0, 1.5, 2.0, 2.5
    expect(markers).toHaveLength(6);
    expect(markers[0]).toEqual({ timeSec: 0, beatIndex: 0, isDownbeat: true });
    expect(markers[2]).toEqual({ timeSec: 1, beatIndex: 2, isDownbeat: false });
    expect(markers[4]).toEqual({ timeSec: 2, beatIndex: 4, isDownbeat: true });
  });
});
