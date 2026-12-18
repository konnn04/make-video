import { describe, expect, it } from 'vitest';
import { applyEasing } from './easing';
import { createSeededRng } from './math';

describe('deterministic PRNG and easing', () => {
  it('produces identical sequence for the same seed', () => {
    const rngA = createSeededRng(12345);
    const rngB = createSeededRng(12345);
    expect([rngA(), rngA(), rngA()]).toEqual([rngB(), rngB(), rngB()]);
  });

  it('keeps easing endpoints bounded at 0 and 1', () => {
    for (const curve of [
      'linear',
      'easeInOutCubic',
      'easeOutCubic',
      'easeInCubic',
      'easeOutExpo',
      'easeOutBack',
    ] as const) {
      expect(applyEasing(0, curve)).toBeCloseTo(0, 5);
      expect(applyEasing(1, curve)).toBeCloseTo(1, 5);
    }
  });
});
