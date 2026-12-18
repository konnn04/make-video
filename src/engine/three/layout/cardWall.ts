import { createSeededRng } from '@/lib/math';
import type { ThreeCardSpec } from '../types';

export interface CardWallItem {
  id: string;
  assetId: string;
  aspectRatio: number;
}

export interface CardWallParams {
  seed: number;
  cols: number;
  rows: number;
  spacingX: number;
  spacingY: number;
  zLayers: number[];
  baseHeight: number;
  heroIds?: Set<string>;
}

const WALL_TINTS = ['#FFFFFF', '#FDE6C4', '#DCE6F5', '#F3DFD0', '#E5EBF2'];

/**
 * Arranges staggered rounded cards across multiple Z depths alternating landscape
 * and portrait shapes, deterministically applying subtle tint/crop variations when
 * user photos repeat.
 */
export function cardWall(
  userCards: CardWallItem[],
  params: CardWallParams,
): ThreeCardSpec[] {
  const rng = createSeededRng(params.seed);
  const cols = Math.max(2, params.cols);
  const rows = Math.max(2, params.rows);
  const pool = userCards.length > 0 ? userCards : [{ id: 'bg_0', assetId: 'demo_sunset_01', aspectRatio: 1.5 }];
  const zLayers = params.zLayers.length > 0 ? params.zLayers : [-3.5, -1.8, 0.2, 2.2];

  const specs: ThreeCardSpec[] = [];
  const totalW = (cols - 1) * params.spacingX;
  const totalH = (rows - 1) * params.spacingY;

  let idx = 0;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const source = pool[idx % pool.length]!;
      const isPortrait = (r + c) % 2 === 1;
      const targetAspect = isPortrait ? 0.72 : 1.48;
      const height = params.baseHeight * (isPortrait ? 1.15 : 0.92) * (0.92 + rng() * 0.16);
      const width = height * targetAspect;

      const staggerX = (r % 2 === 0 ? -0.18 : 0.18) * params.spacingX + (rng() - 0.5) * 0.32;
      const staggerY = (rng() - 0.5) * 0.26 * params.spacingY;
      const x = -totalW * 0.5 + c * params.spacingX + staggerX;
      const y = totalH * 0.5 - r * params.spacingY + staggerY;
      const z = zLayers[(r * 3 + c) % zLayers.length]! + (rng() - 0.5) * 0.45;

      const tintIdx = Math.floor(rng() * WALL_TINTS.length);
      const repeatCycle = Math.floor(idx / pool.length);
      const cropScaleX = repeatCycle > 0 ? 0.85 : 1.0;
      const cropScaleY = repeatCycle > 0 ? 0.85 : 1.0;
      const cropOffX = repeatCycle > 0 ? (rng() - 0.5) * 0.12 : 0;
      const cropOffY = repeatCycle > 0 ? (rng() - 0.5) * 0.12 : 0;

      specs.push({
        id: `wall_${r}_${c}`,
        assetId: source.assetId,
        position: [x, y, z],
        rotation: [(rng() - 0.5) * 0.05, (rng() - 0.5) * 0.09, (rng() - 0.5) * 0.14],
        width,
        height,
        aspectRatio: targetAspect,
        tint: WALL_TINTS[tintIdx]!,
        tintStrength: repeatCycle > 0 ? 0.18 : 0.06,
        cropScale: [cropScaleX, cropScaleY],
        cropOffset: [cropOffX, cropOffY],
      });

      idx += 1;
    }
  }

  return specs;
}
