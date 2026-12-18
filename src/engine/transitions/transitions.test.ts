import { describe, expect, it } from 'vitest';
import { computeTimeline, getActiveSectionsAt } from '@/engine/timeline/timeline';
import type { SectionInstance } from '@/engine/types';
import {
  createDefaultTransitionForType,
  evaluateTransitionStateAt,
  TransitionParamsSchema,
} from './transitionSchemas';

describe('engine/transitions progress mapping, 30Hz stepping, and overlap rules', () => {
  it('maps transition progress p in [0,1] through easing, direction, and quality taps', () => {
    const spinCw = evaluateTransitionStateAt({
      transition: {
        type: 'spinZoomWhip',
        duration: 0.38,
        easing: 'easeInOutCubic',
        direction: 'cw',
        intensity: 1.2,
      },
      rawProgress: 0,
      timeSec: 1.0,
      seed: 123,
      quality: 'export',
    });
    expect(spinCw.easedProgress).toBe(0);
    expect(spinCw.directionSign).toBe(1);
    expect(spinCw.tapCount).toBe(32);

    const spinCcwEnd = evaluateTransitionStateAt({
      transition: {
        type: 'spinZoomWhip',
        duration: 0.38,
        easing: 'easeInOutCubic',
        direction: 'ccw',
        intensity: 1.2,
      },
      rawProgress: 1,
      timeSec: 1.38,
      seed: 123,
      quality: 'preview',
    });
    expect(spinCcwEnd.easedProgress).toBe(1);
    expect(spinCcwEnd.directionSign).toBe(-1);
    expect(spinCcwEnd.tapCount).toBe(12);
  });

  it('validates transition Zod schemas and keeps hard cut at zero timeline overlap', () => {
    const parsed = TransitionParamsSchema.parse({
      type: 'mirrorWhipDiagonal',
      duration: 0.34,
      easing: 'easeInOutExpo',
      direction: 'ccw',
      intensity: 1.1,
    });
    expect(parsed.type).toBe('mirrorWhipDiagonal');

    const sections: SectionInstance[] = [
      {
        id: 's1',
        typeId: 'intro_zoom_title',
        duration: 1.5,
        params: {},
        slots: {},
        transitionIn: createDefaultTransitionForType('cut'),
      },
      {
        id: 's2',
        typeId: 'giant_marquee',
        duration: 1.5,
        params: {},
        slots: {},
        transitionIn: createDefaultTransitionForType('cut'),
      },
      {
        id: 's3',
        typeId: 'center_title',
        duration: 1.6,
        params: {},
        slots: {},
        transitionIn: createDefaultTransitionForType('zoomPunch'),
      },
    ];

    const tl = computeTimeline(sections);
    // s1 -> s2 is a hard cut (0 overlap), while s2 -> s3 overlaps by 0.26s
    expect(tl.entries[1]!.startTime).toBeCloseTo(1.5, 5);
    expect(tl.entries[2]!.startTime).toBeCloseTo(3.0 - 0.26, 5);

    const midOverlap = getActiveSectionsAt(tl, 2.85);
    expect(midOverlap).toHaveLength(2);
    expect(midOverlap[0]!.section.id).toBe('s2');
    expect(midOverlap[1]!.section.id).toBe('s3');
  });
});
