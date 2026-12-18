import { createSeededRng } from '@/lib/math';
import type { ThreeCardSpec } from '../types';

export interface ScatterCardInput {
  id: string;
  assetId: string;
  aspectRatio: number;
}

export interface ScatterCloudParams {
  seed: number;
  zStart: number;
  zEnd: number;
  tunnelRadiusX: number;
  tunnelRadiusY: number;
  /** Keep cards outside the central view cone radius so hero path stays clear. */
  innerClearRadius: number;
  cardBaseHeight: number;
  /** Optional index/ID of hero final card placed squarely at end of tunnel. */
  finalCardId?: string;
}

/**
 * Deterministically places photo cards along a 3D Z-tunnel using seeded Poisson-like
 * rejection sampling while keeping the central camera corridor unobstructed.
 */
export function scatterCloud(
  cards: ScatterCardInput[],
  params: ScatterCloudParams,
): ThreeCardSpec[] {
  const rng = createSeededRng(params.seed);
  const placed: ThreeCardSpec[] = [];
  const count = cards.length;
  if (count === 0) return placed;

  const zMin = Math.min(params.zStart, params.zEnd);
  const zMax = Math.max(params.zStart, params.zEnd);

  for (let i = 0; i < count; i += 1) {
    const card = cards[i]!;
    const aspect = Math.max(0.45, Math.min(2.4, card.aspectRatio || 1.5));
    const isFinal = params.finalCardId === card.id;

    // Preserve natural aspect ratio (portrait cards taller, landscape wider)
    const sizeScale = isFinal ? 1.0 : 0.78 + rng() * 0.42;
    const height = params.cardBaseHeight * sizeScale;
    const width = height * aspect;

    if (isFinal) {
      placed.push({
        id: card.id,
        assetId: card.assetId,
        position: [0, 0, zMin],
        rotation: [0, 0, 0],
        width,
        height,
        aspectRatio: aspect,
        tierHint: 2048,
      });
      continue;
    }

    // Distribute Z evenly with deterministic jitter so camera travels past cards smoothly
    const baseT = count > 1 ? i / (count - 1) : 0.5;
    const zJitter = (rng() - 0.5) * ((zMax - zMin) / Math.max(4, count * 0.35));
    const z = Math.max(zMin + 1.5, Math.min(zMax, zMax - baseT * (zMax - zMin - 2.0) + zJitter));

    let bestX = 0;
    let bestY = 0;
    let found = false;

    for (let attempt = 0; attempt < 36; attempt += 1) {
      const angle = rng() * Math.PI * 2;
      const radialBias = 0.25 + 0.75 * Math.sqrt(rng());
      const rx = params.innerClearRadius + radialBias * Math.max(0.5, params.tunnelRadiusX - params.innerClearRadius);
      const ry = params.innerClearRadius * 0.75 + radialBias * Math.max(0.4, params.tunnelRadiusY - params.innerClearRadius * 0.75);

      const candX = Math.cos(angle) * rx;
      const candY = Math.sin(angle) * ry;

      // Guarantee candidate stays outside central view cone corridor
      const coneDist = Math.hypot(candX / Math.max(0.1, width * 0.5 + params.innerClearRadius), candY / Math.max(0.1, height * 0.5 + params.innerClearRadius * 0.75));
      if (coneDist < 0.72) continue;

      let overlaps = false;
      for (let j = placed.length - 1; j >= 0 && j >= placed.length - 20; j -= 1) {
        const prev = placed[j]!;
        if (Math.abs(prev.position[2] - z) > 2.4) continue;
        const minDx = (prev.width + width) * 0.48;
        const minDy = (prev.height + height) * 0.48;
        if (
          Math.abs(prev.position[0] - candX) < minDx &&
          Math.abs(prev.position[1] - candY) < minDy
        ) {
          overlaps = true;
          break;
        }
      }

      if (!overlaps || attempt === 35) {
        bestX = candX;
        bestY = candY;
        found = true;
        if (!overlaps) break;
      }
    }

    if (!found) {
      const fallbackAngle = (i * 2.39996) % (Math.PI * 2);
      bestX = Math.cos(fallbackAngle) * (params.innerClearRadius + 1.4);
      bestY = Math.sin(fallbackAngle) * (params.innerClearRadius + 0.9);
    }

    const tiltZ = (rng() - 0.5) * 0.11;
    const tiltY = -Math.atan2(bestX, 14) * 0.35 + (rng() - 0.5) * 0.08;
    const tiltX = Math.atan2(bestY, 14) * 0.25 + (rng() - 0.5) * 0.06;

    placed.push({
      id: card.id,
      assetId: card.assetId,
      position: [bestX, bestY, z],
      rotation: [tiltX, tiltY, tiltZ],
      width,
      height,
      aspectRatio: aspect,
    });
  }

  return placed;
}
