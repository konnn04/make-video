import type { Graphics } from 'pixi.js';
import { clamp, lerp, mulberry32, stepped } from '@/lib/math';

export interface DoodleDot {
  x: number;
  y: number;
  radius: number;
  alpha: number;
}

export interface DoodleStroke {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
  alpha: number;
}

export interface DoodleFrame {
  stepIndex: number;
  dots: DoodleDot[];
  strokes: DoodleStroke[];
}

/**
 * Pure deterministic doodle generator seeded by `stepped(timeSec, 8)`.
 * Same (seed, timeSec, dimensions, intensity) always yields identical shapes.
 */
export function generateDoodleFrame(options: {
  width: number;
  height: number;
  timeSec: number;
  baseSeed: number;
  intensity: number;
}): DoodleFrame {
  const stepIndex = stepped(options.timeSec, 8);
  const clampedIntensity = clamp(options.intensity, 0, 1);
  if (clampedIntensity <= 0.001) {
    return { stepIndex, dots: [], strokes: [] };
  }

  const rng = mulberry32((options.baseSeed ^ (stepIndex * 2654435761)) >>> 0);
  const h = Math.max(1, options.height);
  const w = Math.max(1, options.width);
  const baseOpacity = lerp(0.05, 0.22, clampedIntensity);

  const dots: DoodleDot[] = [];
  const patchCount = 2 + Math.floor(rng() * 2);
  for (let p = 0; p < patchCount; p += 1) {
    const cx = (0.08 + rng() * 0.84) * w;
    const cy = (0.08 + rng() * 0.84) * h;
    const cols = 3 + Math.floor(rng() * 3);
    const rows = 2 + Math.floor(rng() * 3);
    const spacing = h * 0.016;
    const dotRadius = Math.max(1, h * 0.0022);
    const angle = (rng() - 0.5) * 0.5;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);

    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const lx = (c - (cols - 1) / 2) * spacing;
        const ly = (r - (rows - 1) / 2) * spacing;
        dots.push({
          x: cx + lx * cosA - ly * sinA,
          y: cy + lx * sinA + ly * cosA,
          radius: dotRadius * (0.75 + rng() * 0.5),
          alpha: baseOpacity * (0.7 + rng() * 0.45),
        });
      }
    }
  }

  const strokes: DoodleStroke[] = [];
  const hatchCount = 4 + Math.floor(rng() * 4);
  const strokeW = Math.max(1, h * 0.002);
  for (let s = 0; s < hatchCount; s += 1) {
    const x1 = (0.05 + rng() * 0.9) * w;
    const y1 = (0.05 + rng() * 0.9) * h;
    const len = h * (0.04 + rng() * 0.08);
    const theta = rng() * Math.PI * 2;
    strokes.push({
      x1,
      y1,
      x2: x1 + Math.cos(theta) * len,
      y2: y1 + Math.sin(theta) * len,
      width: strokeW,
      alpha: baseOpacity * (0.8 + rng() * 0.35),
    });
  }

  return { stepIndex, dots, strokes };
}

export function drawDoodleFrame(
  gfx: Graphics,
  frame: DoodleFrame,
  inkColorHex: number,
): void {
  gfx.clear();
  for (const dot of frame.dots) {
    gfx.circle(dot.x, dot.y, dot.radius).fill({
      color: inkColorHex,
      alpha: dot.alpha,
    });
  }
  for (const stroke of frame.strokes) {
    gfx.moveTo(stroke.x1, stroke.y1).lineTo(stroke.x2, stroke.y2).stroke({
      color: inkColorHex,
      width: stroke.width,
      alpha: stroke.alpha,
      cap: 'round',
    });
  }
}
