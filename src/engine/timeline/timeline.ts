import type {
  ActiveSectionSlice,
  AspectRatio,
  SectionInstance,
  SectionTypeDefinition,
} from '@/engine/types';
import { createId } from '@/lib/ids';
import { clamp, snapToStep } from '@/lib/math';
import { quantizeToHalfBeat } from './beatGrid';

export const ASPECT_RATIO_DIMENSIONS: Record<AspectRatio, { width: number; height: number }> = {
  '16:9': { width: 1920, height: 1080 },
  '9:16': { width: 1080, height: 1920 },
  '1:1': { width: 1080, height: 1080 },
  '4:5': { width: 1080, height: 1350 },
};

export interface TimelineEntry {
  section: SectionInstance;
  index: number;
  startTime: number;
  endTime: number;
  transitionInDuration: number;
}

export interface ComputedTimeline {
  entries: TimelineEntry[];
  totalDuration: number;
}

export function clampSectionDuration(
  duration: number,
  def?: Pick<SectionTypeDefinition, 'minDuration' | 'maxDuration'>,
): number {
  const min = def?.minDuration ?? 0.5;
  const max = def?.maxDuration ?? 60;
  return Number(clamp(duration, min, max).toFixed(3));
}

export function snapDuration(
  rawDuration: number,
  def?: Pick<SectionTypeDefinition, 'minDuration' | 'maxDuration'>,
  freeMode = false,
  beatSnap?: { enabled: boolean; bpm: number },
): number {
  if (freeMode) {
    return clampSectionDuration(rawDuration, def);
  }
  if (beatSnap?.enabled && beatSnap.bpm > 0) {
    return quantizeToHalfBeat(rawDuration, beatSnap.bpm, def);
  }
  const stepped = snapToStep(rawDuration, 0.1);
  return clampSectionDuration(stepped, def);
}

export function computeTimeline(sections: SectionInstance[]): ComputedTimeline {
  if (sections.length === 0) {
    return { entries: [], totalDuration: 0 };
  }

  const entries: TimelineEntry[] = [];
  let cursor = 0;

  for (let i = 0; i < sections.length; i += 1) {
    const section = sections[i]!;
    const duration = Math.max(0.1, section.duration);

    const isHardCut =
      section.transitionIn.type === 'none' || section.transitionIn.type === 'cut';

    let overlap = 0;
    if (i > 0 && !isHardCut) {
      const prev = entries[i - 1]!;
      const maxOverlap = Math.min(prev.section.duration * 0.5, duration * 0.5);
      overlap = clamp(section.transitionIn.duration, 0, maxOverlap);
    }

    const startTime = Math.max(0, cursor - overlap);
    const endTime = startTime + duration;
    const transitionInDuration = !isHardCut
      ? clamp(section.transitionIn.duration, 0, duration * 0.5)
      : 0;

    entries.push({
      section,
      index: i,
      startTime,
      endTime,
      transitionInDuration,
    });
    cursor = endTime;
  }

  const totalDuration = entries[entries.length - 1]?.endTime ?? 0;
  return { entries, totalDuration };
}

export function getActiveSectionsAt(
  timeline: ComputedTimeline,
  timeSec: number,
): ActiveSectionSlice[] {
  const { entries, totalDuration } = timeline;
  if (entries.length === 0) return [];

  const t = clamp(timeSec, 0, totalDuration);
  const slices: ActiveSectionSlice[] = [];

  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i]!;
    const isLast = i === entries.length - 1;
    const within = isLast
      ? t >= entry.startTime && t <= entry.endTime
      : t >= entry.startTime && t < entry.endTime;

    if (!within) continue;

    const localTime = clamp(t - entry.startTime, 0, entry.section.duration);
    const localProgress = clamp(localTime / entry.section.duration, 0, 1);
    const transDur = entry.transitionInDuration;
    const isTransitioningIn = transDur > 0 && localTime < transDur;
    const transitionInProgress =
      transDur > 0 ? clamp(localTime / transDur, 0, 1) : 1;

    slices.push({
      section: entry.section,
      index: entry.index,
      startTime: entry.startTime,
      endTime: entry.endTime,
      localTime,
      localProgress,
      transitionInDuration: transDur,
      transitionInProgress,
      isTransitioningIn,
    });
  }

  return slices;
}

export function createSectionFromType(
  typeId: string,
  def: SectionTypeDefinition,
): SectionInstance {
  const slots: Record<string, string | null> = {};
  for (const slot of def.slots) {
    slots[slot.id] = null;
  }

  return {
    id: createId('sec'),
    typeId,
    duration: def.defaultDuration,
    params: { ...def.defaultParams },
    slots,
    transitionIn: {
      type: 'crossfade',
      duration: 0.45,
      easing: 'easeInOutCubic',
    },
    videoOptions: {
      trimStart: 0,
      endBehavior: 'loop',
    },
  };
}
