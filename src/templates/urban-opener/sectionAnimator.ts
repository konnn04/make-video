import { clamp } from '@/lib/math';

export interface SectionTimelinePhases {
  /** 0..1 progress across fixed-duration entry phase (clamped safely if section is very short). */
  entryProgress: number;
  /** 0..1 progress across stretchy middle hold phase. */
  holdProgress: number;
  /** 0..1 progress across fixed-duration exit phase at the end of the section. */
  exitProgress: number;
  /** Absolute seconds elapsed since section start. */
  localTime: number;
  /** Absolute seconds remaining before section end. */
  remainingTime: number;
  effectiveEntrySec: number;
  effectiveExitSec: number;
}

/**
 * Rescales a section's internal animation timeline when the user edits `duration`:
 * entry and exit animations keep their crisp absolute durations (clamped to <= 45% each
 * on extreme micro-durations), while the middle hold stretches or compresses smoothly.
 */
export function computeSectionTimelinePhases(
  localTime: number,
  duration: number,
  entrySec: number,
  exitSec: number,
): SectionTimelinePhases {
  const safeDur = Math.max(0.1, duration);
  const t = clamp(localTime, 0, safeDur);
  const effectiveEntrySec = Math.min(Math.max(0, entrySec), safeDur * 0.45);
  const effectiveExitSec = Math.min(Math.max(0, exitSec), safeDur * 0.45);

  const entryProgress =
    effectiveEntrySec > 0 ? clamp(t / effectiveEntrySec, 0, 1) : 1;

  const remainingTime = Math.max(0, safeDur - t);
  const exitProgress =
    effectiveExitSec > 0 ? clamp(1 - remainingTime / effectiveExitSec, 0, 1) : 0;

  const holdSpan = Math.max(0.001, safeDur - effectiveEntrySec - effectiveExitSec);
  const holdProgress = clamp((t - effectiveEntrySec) / holdSpan, 0, 1);

  return {
    entryProgress,
    holdProgress,
    exitProgress,
    localTime: t,
    remainingTime,
    effectiveEntrySec,
    effectiveExitSec,
  };
}
