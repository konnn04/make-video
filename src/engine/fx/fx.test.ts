import { describe, expect, it } from 'vitest';
import {
  applyBlockGlitchAt,
  applyDirectionalBlurAt,
  applyDuotoneAt,
  applyMirrorTileAt,
  applyRadialZoomBlurAt,
  applyRgbSplitAt,
  applySliceDisplaceAt,
  applyVignetteGrainAt,
  computeSteppedIndex,
  evaluateEnvelopeAt,
  FIXED_FX_CLOCK_HZ,
  sortFxSpecs,
  tintMultiply,
  type FxEnvelope,
} from './index';
import { hashString } from '@/lib/math';

describe('engine/fx envelopes, 30Hz stepped clock, and seeded determinism', () => {
  it('evaluates attack-hold-release envelopes accurately at start, mid, hold, and end', () => {
    const env: FxEnvelope = {
      startSec: 0.2,
      attackSec: 0.2,
      holdSec: 0.4,
      releaseSec: 0.2,
      peak: 1.0,
    };

    expect(evaluateEnvelopeAt(0.0, env)).toBe(0);
    expect(evaluateEnvelopeAt(0.2, env)).toBeCloseTo(0, 5);
    expect(evaluateEnvelopeAt(0.3, env)).toBeCloseTo(0.5, 5); // mid-attack
    expect(evaluateEnvelopeAt(0.4, env)).toBeCloseTo(1.0, 5); // start of hold
    expect(evaluateEnvelopeAt(0.6, env)).toBeCloseTo(1.0, 5); // mid-hold
    expect(evaluateEnvelopeAt(0.9, env)).toBeCloseTo(0.5, 5); // mid-release
    expect(evaluateEnvelopeAt(1.05, env)).toBe(0); // post-release
  });

  it('produces identical stepped states between 30 fps and 60 fps export timestamps', () => {
    const seed = hashString('sec_uo_09_glitch');
    // For every 30fps frame k, frame 2k of a 60fps export lands on the exact same timestamp t = k / 30
    for (let k = 0; k < 45; k += 1) {
      const t30 = k / 30;
      const t60Even = (2 * k) / 60;
      const t60OddSubFrame = (2 * k + 1) / 60; // halfway inside the same 1/30s bucket!

      expect(computeSteppedIndex(t30, FIXED_FX_CLOCK_HZ)).toBe(k);
      expect(computeSteppedIndex(t60Even, FIXED_FX_CLOCK_HZ)).toBe(k);
      expect(computeSteppedIndex(t60OddSubFrame, FIXED_FX_CLOCK_HZ)).toBe(k);

      const glitch30 = applyBlockGlitchAt(t30, { intensity: 0.85, stepHz: 15 }, seed);
      const glitch60Even = applyBlockGlitchAt(t60Even, { intensity: 0.85, stepHz: 15 }, seed);
      const glitch60Odd = applyBlockGlitchAt(t60OddSubFrame, { intensity: 0.85, stepHz: 15 }, seed);

      expect(glitch30.packedRects).toEqual(glitch60Even.packedRects);
      expect(glitch30.packedRects).toEqual(glitch60Odd.packedRects);
      expect(glitch30.packedMeta).toEqual(glitch60Odd.packedMeta);
    }
  });

  it('guarantees seeded blockGlitch & sliceDisplace determinism and spec geometry bounds', () => {
    const seedA = hashString('urban-opener:sec_a:3');
    const seedB = hashString('urban-opener:sec_b:4');

    const g1 = applyBlockGlitchAt(
      0.42,
      { intensity: 1, blockCount: 6, frameWidth: 1920, frameHeight: 1080 },
      seedA,
    );
    const g2 = applyBlockGlitchAt(
      0.42,
      { intensity: 1, blockCount: 6, frameWidth: 1920, frameHeight: 1080 },
      seedA,
    );
    const gOther = applyBlockGlitchAt(
      0.42,
      { intensity: 1, blockCount: 6, frameWidth: 1920, frameHeight: 1080 },
      seedB,
    );

    expect(g1.blocks).toEqual(g2.blocks);
    expect(g1.blocks).not.toEqual(gOther.blocks);
    expect(g1.blocks.length).toBeGreaterThan(0);

    for (const blk of g1.blocks) {
      const [, , w, h] = blk.rect;
      // Spec: height 3-12% of frame, width 15-40% of frame
      expect(w).toBeGreaterThanOrEqual(0.15);
      expect(w).toBeLessThanOrEqual(0.4);
      expect(h).toBeGreaterThanOrEqual(0.03);
      expect(h).toBeLessThanOrEqual(0.12);
      // Spec: horizontal shift 20-60 px at 1080p scale
      const shiftPx = Math.abs(blk.shiftUvX) * 1920;
      expect(shiftPx).toBeGreaterThanOrEqual(19.9);
      expect(shiftPx).toBeLessThanOrEqual(60.1);
    }

    const s1 = applySliceDisplaceAt(0.35, { orientation: 'vertical', count: 8 }, seedA);
    const s2 = applySliceDisplaceAt(0.35, { orientation: 'vertical', count: 8 }, seedA);
    expect(s1.offsets).toEqual(s2.offsets);
  });

  it('scales pixel parameters proportionally with output height and never degrades export taps', () => {
    const rgb1080 = applyRgbSplitAt(0.1, { amountPx: 12, frameHeight: 1080 });
    const rgb1440 = applyRgbSplitAt(0.1, { amountPx: 12, frameHeight: 1440 });
    expect(rgb1440.effectiveAmountPx / rgb1080.effectiveAmountPx).toBeCloseTo(1440 / 1080, 5);

    const blurPreview = applyRadialZoomBlurAt(0.2, {
      strengthPx: 28,
      quality: 'preview',
      degraded: false,
    });
    const blurDegraded = applyRadialZoomBlurAt(0.2, {
      strengthPx: 28,
      quality: 'preview',
      degraded: true,
    });
    const blurExport = applyRadialZoomBlurAt(0.2, {
      strengthPx: 28,
      quality: 'export',
      degraded: true, // export must ignore degraded flag!
    });
    const dirExport = applyDirectionalBlurAt(0.2, {
      strengthPx: 40,
      angleDeg: 45,
      quality: 'export',
    });

    expect(blurPreview.tapCount).toBe(12);
    expect(blurDegraded.tapCount).toBe(8);
    expect(blurExport.tapCount).toBe(32);
    expect(dirExport.tapCount).toBe(32);

    const tile = applyMirrorTileAt(0.5, { tiles: 3, scale: 0.33, rotationDeg: 45 });
    expect(tile.active).toBe(true);
    expect(tile.tiles).toBe(3);

    const duo = applyDuotoneAt(0.5, tintMultiply('#D90B31', 0.8));
    expect(duo.active).toBe(true);
    expect(duo.modeCode).toBe(1);

    const vig = applyVignetteGrainAt(0.5, { vignette: 0.3, grain: 0.1 }, 77);
    expect(vig.active).toBe(true);
  });

  it('sorts stacked FX canonically to avoid redundant or out-of-order passes', () => {
    const sorted = sortFxSpecs([
      { kind: 'vignetteGrain', params: { vignette: 0.2 } },
      { kind: 'rgbSplit', params: { amountPx: 6 } },
      { kind: 'duotone', params: { shadowColor: '#000000', highlightColor: '#FFFFFF' } },
      { kind: 'sliceDisplace', params: { maxOffsetPct: 0.05 } },
    ]);

    expect(sorted.map((s) => s.kind)).toEqual([
      'duotone',
      'sliceDisplace',
      'rgbSplit',
      'vignetteGrain',
    ]);
  });
});
