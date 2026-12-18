import { describe, expect, it } from 'vitest';
import {
  clampSectionDuration,
  computeTimeline,
  getActiveSectionsAt,
  snapDuration,
} from './timeline';
import type { SectionInstance } from '@/engine/types';

function makeSection(id: string, duration: number, transDur = 0): SectionInstance {
  return {
    id,
    typeId: 'titleCard',
    duration,
    params: {},
    slots: {},
    transitionIn: {
      type: transDur > 0 ? 'crossfade' : 'none',
      duration: transDur,
      easing: 'easeInOutCubic',
    },
  };
}

describe('timeline math', () => {
  it('computes total duration and section offsets without overlap', () => {
    const sections = [makeSection('a', 3), makeSection('b', 4), makeSection('c', 2.5)];
    const timeline = computeTimeline(sections);

    expect(timeline.totalDuration).toBe(9.5);
    expect(timeline.entries[0]?.startTime).toBe(0);
    expect(timeline.entries[1]?.startTime).toBe(3);
    expect(timeline.entries[2]?.startTime).toBe(7);
  });

  it('overlaps adjacent sections when transitionIn is active', () => {
    const sections = [makeSection('a', 4, 0), makeSection('b', 4, 1.0)];
    const timeline = computeTimeline(sections);

    // b overlaps a by 1.0s => starts at 3.0s, ends at 7.0s
    expect(timeline.entries[1]?.startTime).toBe(3);
    expect(timeline.totalDuration).toBe(7);

    // At t = 3.5s, both sections are active and b is at transitionInProgress = 0.5
    const active = getActiveSectionsAt(timeline, 3.5);
    expect(active).toHaveLength(2);
    expect(active[0]?.section.id).toBe('a');
    expect(active[1]?.section.id).toBe('b');
    expect(active[1]?.isTransitioningIn).toBe(true);
    expect(active[1]?.transitionInProgress).toBeCloseTo(0.5, 5);
  });

  it('clamps and snaps section duration to 0.1s increments or free mode', () => {
    const bounds = { minDuration: 1.5, maxDuration: 10 };
    expect(clampSectionDuration(0.2, bounds)).toBe(1.5);
    expect(clampSectionDuration(25, bounds)).toBe(10);
    expect(snapDuration(3.26, bounds, false)).toBe(3.3);
    expect(snapDuration(3.26, bounds, true)).toBe(3.26);
  });

  it('renders the final section cleanly at exact totalDuration', () => {
    const sections = [makeSection('a', 2), makeSection('b', 3)];
    const timeline = computeTimeline(sections);
    const active = getActiveSectionsAt(timeline, 5);
    expect(active).toHaveLength(1);
    expect(active[0]?.section.id).toBe('b');
    expect(active[0]?.localProgress).toBe(1);
  });
});
