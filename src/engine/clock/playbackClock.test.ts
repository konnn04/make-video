import { describe, expect, it } from 'vitest';
import { advancePlaybackClock } from './playbackClock';

describe('engine/clock advancePlaybackClock', () => {
  it('clamps tab-resume delta spikes to 120ms and stops cleanly at totalDuration when loop is off', () => {
    const spiked = advancePlaybackClock({
      currentTimeSec: 1.0,
      deltaSec: 2.5,
      totalDurationSec: 10,
      loop: false,
    });
    expect(spiked.nextTimeSec).toBeCloseTo(1.12, 5);
    expect(spiked.stillPlaying).toBe(true);

    const ended = advancePlaybackClock({
      currentTimeSec: 9.98,
      deltaSec: 0.04,
      totalDurationSec: 10,
      loop: false,
    });
    expect(ended.nextTimeSec).toBe(10);
    expect(ended.stillPlaying).toBe(false);
    expect(ended.wrapped).toBe(false);
  });

  it('wraps back to 0s when reaching totalDuration with loop enabled', () => {
    const wrapped = advancePlaybackClock({
      currentTimeSec: 4.99,
      deltaSec: 0.03,
      totalDurationSec: 5,
      loop: true,
    });
    expect(wrapped.nextTimeSec).toBe(0);
    expect(wrapped.stillPlaying).toBe(true);
    expect(wrapped.wrapped).toBe(true);
  });
});
