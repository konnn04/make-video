import { clamp } from '@/lib/math';

export interface PlaybackClockStep {
  nextTimeSec: number;
  stillPlaying: boolean;
  wrapped: boolean;
}

/**
 * Pure playback clock stepping math (`engine/clock`).
 * Caps delta-time spikes (e.g. background tab wakeup) to 120ms (đủ để phát đúng tốc độ thật ở ~8fps khi dựng nặng) and handles loop/end-of-timeline cleanly.
 */
export function advancePlaybackClock(options: {
  currentTimeSec: number;
  deltaSec: number;
  totalDurationSec: number;
  loop: boolean;
}): PlaybackClockStep {
  const safeDuration = Math.max(0.05, options.totalDurationSec);
  const clampedDt = clamp(options.deltaSec, 0, 0.12);
  const rawNext = Math.max(0, options.currentTimeSec) + clampedDt;

  if (rawNext >= safeDuration) {
    if (options.loop) {
      return {
        nextTimeSec: 0,
        stillPlaying: true,
        wrapped: true,
      };
    }
    return {
      nextTimeSec: safeDuration,
      stillPlaying: false,
      wrapped: false,
    };
  }

  return {
    nextTimeSec: rawNext,
    stillPlaying: true,
    wrapped: false,
  };
}
