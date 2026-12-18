import { describe, expect, it } from 'vitest';
import { cardWall } from './cardWall';
import { donutMask, mosaicGrid, serpentineOrder } from './mosaicGrid';
import { scatterCloud } from './scatterCloud';

describe('Three.js layout toolkit', () => {
  it('scatterCloud is deterministic and keeps central view cone clear for 8 and 120 photos', () => {
    for (const count of [8, 120]) {
      const inputs = Array.from({ length: count }).map((_, i) => ({
        id: `c_${i}`,
        assetId: `a_${i % 12}`,
        aspectRatio: i % 2 === 0 ? 1.5 : 0.75,
      }));
      const a = scatterCloud(inputs, {
        seed: 404,
        zStart: -26,
        zEnd: 16,
        tunnelRadiusX: 7.4,
        tunnelRadiusY: 4.3,
        innerClearRadius: 1.55,
        cardBaseHeight: 1.75,
        finalCardId: 'c_0',
      });
      const b = scatterCloud(inputs, {
        seed: 404,
        zStart: -26,
        zEnd: 16,
        tunnelRadiusX: 7.4,
        tunnelRadiusY: 4.3,
        innerClearRadius: 1.55,
        cardBaseHeight: 1.75,
        finalCardId: 'c_0',
      });

      expect(a).toEqual(b);
      expect(a).toHaveLength(count);

      // Every non-final card must avoid the central corridor
      const tunnelCards = a.filter((c) => c.id !== 'c_0');
      for (const card of tunnelCards) {
        const distFromAxis = Math.hypot(card.position[0], card.position[1]);
        expect(distFromAxis).toBeGreaterThan(1.0);
      }
    }
  });

  it('mosaicGrid + donutMask computes deterministic 10x10 donut ring count and serpentine order', () => {
    const orderA = serpentineOrder(10, 10, 909);
    const orderB = serpentineOrder(10, 10, 909);
    expect(orderA).toEqual(orderB);
    expect(new Set(orderA).size).toBe(100);

    const grid = mosaicGrid(
      Array.from({ length: 76 }).map((_, i) => `tile_${i}`),
      10,
      10,
      { wallHeight: 1.0, gapPxAt1080: 3, outerDiameterPct: 84, innerDiameterPct: 44, seed: 909 },
    );
    expect(grid).toHaveLength(100);
    const inDonut = grid.filter((c) => c.inDonut).length;
    expect(inDonut).toBeGreaterThanOrEqual(36);
    expect(inDonut).toBeLessThanOrEqual(80);
    expect(donutMask(0, 0, 84, 44)).toBe(false);
    expect(donutMask(0.32, 0, 84, 44)).toBe(true);
    expect(donutMask(0.49, 0, 84, 44)).toBe(false);
  });

  it('cardWall alternates landscape/portrait cards deterministically', () => {
    const cards = [
      { id: '1', assetId: 'img_1', aspectRatio: 1.5 },
      { id: '2', assetId: 'img_2', aspectRatio: 0.7 },
    ];
    const w1 = cardWall(cards, {
      seed: 707,
      cols: 6,
      rows: 4,
      spacingX: 3.0,
      spacingY: 2.2,
      zLayers: [-4, -2, 0],
      baseHeight: 1.8,
    });
    const w2 = cardWall(cards, {
      seed: 707,
      cols: 6,
      rows: 4,
      spacingX: 3.0,
      spacingY: 2.2,
      zLayers: [-4, -2, 0],
      baseHeight: 1.8,
    });
    expect(w1).toEqual(w2);
    expect(w1).toHaveLength(24);
    expect(w1.some((c) => c.aspectRatio > 1.2)).toBe(true);
    expect(w1.some((c) => c.aspectRatio < 0.9)).toBe(true);
  });
});
