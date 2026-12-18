import { describe, expect, it } from 'vitest';
import { applyEasing, EASING_OPTIONS } from './easing';

const NON_OVERSHOOT_CURVES = EASING_OPTIONS.map((e) => e.value).filter(
  (name) => name !== 'easeOutBack' && name !== 'easeOutElastic',
);

describe('easing library', () => {
  it('evaluates to exact 0 at t=0 and 1 at t=1 for all 15 curves', () => {
    expect(EASING_OPTIONS).toHaveLength(15);
    for (const { value } of EASING_OPTIONS) {
      expect(applyEasing(0, value)).toBeCloseTo(0, 6);
      expect(applyEasing(1, value)).toBeCloseTo(1, 6);
      // Out-of-range inputs clamp safely
      expect(applyEasing(-0.5, value)).toBeCloseTo(0, 6);
      expect(applyEasing(1.5, value)).toBeCloseTo(1, 6);
    }
  });

  it('keeps non-overshoot curves strictly inside [0, 1]', () => {
    for (const curve of NON_OVERSHOOT_CURVES) {
      for (let step = 0; step <= 20; step += 1) {
        const val = applyEasing(step / 20, curve);
        expect(val).toBeGreaterThanOrEqual(0);
        expect(val).toBeLessThanOrEqual(1);
      }
    }
  });

  it('allows intentional overshoot (> 1) on easeOutBack and easeOutElastic', () => {
    const backSamples = Array.from({ length: 20 }, (_, i) =>
      applyEasing(i / 20, 'easeOutBack'),
    );
    const elasticSamples = Array.from({ length: 40 }, (_, i) =>
      applyEasing(i / 40, 'easeOutElastic'),
    );

    expect(Math.max(...backSamples)).toBeGreaterThan(1.05);
    expect(Math.max(...elasticSamples)).toBeGreaterThan(1.05);
  });
});
