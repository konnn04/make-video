import { describe, expect, it } from 'vitest';
import {
  computeAsymmetricLGridLayout,
  computeCollage2x2Layout,
  computeHorizontalBandLayout,
  computeVerticalSplitLayout,
  generateBokehCircles,
} from './gridLayout';

const RESOLUTIONS: [number, number][] = [
  [1920, 1080],
  [2560, 1440],
  [3840, 2160],
];

describe('split-grid-slideshow pixel-snapped grid layout', () => {
  it.each(RESOLUTIONS)(
    'produces zero-gap integer shared edges at %ix%i',
    (width, height) => {
      // Vertical split (left & right)
      const leftSplit = computeVerticalSplitLayout(0.75, 'left', width, height);
      expect(leftSplit.hero.right).toBe(leftSplit.strip.x);
      expect(leftSplit.hero.width + leftSplit.strip.width).toBe(width);
      expect(Number.isInteger(leftSplit.dividerX)).toBe(true);

      const rightSplit = computeVerticalSplitLayout(0.75, 'right', width, height);
      expect(rightSplit.strip.right).toBe(rightSplit.hero.x);
      expect(rightSplit.strip.width + rightSplit.hero.width).toBe(width);

      // Asymmetric L-grid
      const lGrid = computeAsymmetricLGridLayout(0.2, 0.85, width, height);
      expect(lGrid.side.right).toBe(lGrid.main.x);
      expect(lGrid.side.bottom).toBe(lGrid.bottom.y);
      expect(lGrid.main.bottom).toBe(lGrid.bottom.y);
      expect(lGrid.side.width + lGrid.main.width).toBe(width);
      expect(lGrid.side.height + lGrid.bottom.height).toBe(height);

      // Horizontal bands
      const bands = computeHorizontalBandLayout(0.1, 0.8, width, height);
      expect(bands.top.bottom).toBe(bands.middle.y);
      expect(bands.middle.bottom).toBe(bands.bottom.y);
      expect(bands.top.height + bands.middle.height + bands.bottom.height).toBe(height);

      // 2x2 collage with sliding center
      const collage = computeCollage2x2Layout(0.437, 0.513, width, height);
      expect(collage.tl.right).toBe(collage.tr.x);
      expect(collage.bl.right).toBe(collage.br.x);
      expect(collage.tl.bottom).toBe(collage.bl.y);
      expect(collage.tr.bottom).toBe(collage.br.y);
      expect(collage.tl.width + collage.tr.width).toBe(width);
      expect(collage.tl.height + collage.bl.height).toBe(height);
    },
  );

  it('generates deterministic bokeh circles for identical seed and time', () => {
    const a = generateBokehCircles({ count: 22, width: 1920, height: 1080, seed: 777, localTime: 2.35 });
    const b = generateBokehCircles({ count: 22, width: 1920, height: 1080, seed: 777, localTime: 2.35 });
    const c = generateBokehCircles({ count: 22, width: 1920, height: 1080, seed: 778, localTime: 2.35 });

    expect(a).toHaveLength(22);
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });
});
