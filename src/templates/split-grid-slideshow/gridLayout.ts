import { clamp, mulberry32 } from '@/lib/math';

export interface NormalizedRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PixelRect {
  x: number;
  y: number;
  width: number;
  height: number;
  right: number;
  bottom: number;
}

/**
 * Converts a normalized 0..1 rectangle into integer-snapped pixel edges.
 * Adjacent panes whose normalized edges meet at the exact same value are guaranteed
 * to share exact integer coordinates with zero subpixel gaps or overlaps.
 */
export function resolvePixelRect(
  norm: NormalizedRect,
  frameWidth: number,
  frameHeight: number,
): PixelRect {
  const x0 = Math.round(clamp(norm.x, 0, 1) * frameWidth);
  const x1 = Math.round(clamp(norm.x + norm.w, 0, 1) * frameWidth);
  const y0 = Math.round(clamp(norm.y, 0, 1) * frameHeight);
  const y1 = Math.round(clamp(norm.y + norm.h, 0, 1) * frameHeight);

  return {
    x: x0,
    y: y0,
    width: Math.max(0, x1 - x0),
    height: Math.max(0, y1 - y0),
    right: x1,
    bottom: y1,
  };
}

export function computeVerticalSplitLayout(
  heroFraction: number,
  splitSide: 'left' | 'right',
  frameWidth: number,
  frameHeight: number,
): { hero: PixelRect; strip: PixelRect; dividerX: number } {
  const frac = clamp(heroFraction, 0.1, 0.9);
  if (splitSide === 'right') {
    const divNorm = 1 - frac;
    const strip = resolvePixelRect({ x: 0, y: 0, w: divNorm, h: 1 }, frameWidth, frameHeight);
    const hero = resolvePixelRect({ x: divNorm, y: 0, w: 1 - divNorm, h: 1 }, frameWidth, frameHeight);
    return { hero, strip, dividerX: strip.right };
  }
  const hero = resolvePixelRect({ x: 0, y: 0, w: frac, h: 1 }, frameWidth, frameHeight);
  const strip = resolvePixelRect({ x: frac, y: 0, w: 1 - frac, h: 1 }, frameWidth, frameHeight);
  return { hero, strip, dividerX: hero.right };
}

export function computeAsymmetricLGridLayout(
  divXNorm: number,
  divYNorm: number,
  frameWidth: number,
  frameHeight: number,
): {
  side: PixelRect;
  main: PixelRect;
  bottom: PixelRect;
  dividerX: number;
  dividerY: number;
} {
  const dx = clamp(divXNorm, 0.1, 0.5);
  const dy = clamp(divYNorm, 0.5, 0.92);
  const side = resolvePixelRect({ x: 0, y: 0, w: dx, h: dy }, frameWidth, frameHeight);
  const main = resolvePixelRect({ x: dx, y: 0, w: 1 - dx, h: dy }, frameWidth, frameHeight);
  const bottom = resolvePixelRect({ x: 0, y: dy, w: 1, h: 1 - dy }, frameWidth, frameHeight);
  return {
    side,
    main,
    bottom,
    dividerX: side.right,
    dividerY: side.bottom,
  };
}

export function computeHorizontalBandLayout(
  topFrac: number,
  midFrac: number,
  frameWidth: number,
  frameHeight: number,
): {
  top: PixelRect;
  middle: PixelRect;
  bottom: PixelRect;
  y1: number;
  y2: number;
} {
  const y1Norm = clamp(topFrac, 0.04, 0.45);
  const y2Norm = clamp(y1Norm + midFrac, y1Norm + 0.1, 0.96);
  const top = resolvePixelRect({ x: 0, y: 0, w: 1, h: y1Norm }, frameWidth, frameHeight);
  const middle = resolvePixelRect({ x: 0, y: y1Norm, w: 1, h: y2Norm - y1Norm }, frameWidth, frameHeight);
  const bottom = resolvePixelRect({ x: 0, y: y2Norm, w: 1, h: 1 - y2Norm }, frameWidth, frameHeight);
  return { top, middle, bottom, y1: top.bottom, y2: middle.bottom };
}

export function computeCollage2x2Layout(
  centerXNorm: number,
  centerYNorm: number,
  frameWidth: number,
  frameHeight: number,
): {
  tl: PixelRect;
  tr: PixelRect;
  bl: PixelRect;
  br: PixelRect;
  dividerX: number;
  dividerY: number;
} {
  const cx = clamp(centerXNorm, 0.2, 0.8);
  const cy = clamp(centerYNorm, 0.2, 0.8);
  const tl = resolvePixelRect({ x: 0, y: 0, w: cx, h: cy }, frameWidth, frameHeight);
  const tr = resolvePixelRect({ x: cx, y: 0, w: 1 - cx, h: cy }, frameWidth, frameHeight);
  const bl = resolvePixelRect({ x: 0, y: cy, w: cx, h: 1 - cy }, frameWidth, frameHeight);
  const br = resolvePixelRect({ x: cx, y: cy, w: 1 - cx, h: 1 - cy }, frameWidth, frameHeight);
  return { tl, tr, bl, br, dividerX: tl.right, dividerY: tl.bottom };
}

export interface BokehCircle {
  x: number;
  y: number;
  radius: number;
  color: number;
  alpha: number;
}

const BOKEH_WARM_PALETTE = [0xfef3c7, 0xfde68a, 0xfdba74, 0xfb923c, 0xfca5a5];

/**
 * Generates deterministic seeded bokeh circles for the outro overlay.
 */
export function generateBokehCircles(options: {
  count: number;
  width: number;
  height: number;
  seed: number;
  localTime: number;
}): BokehCircle[] {
  const count = clamp(Math.round(options.count), 12, 30);
  const rng = mulberry32(options.seed >>> 0);
  const h = Math.max(1, options.height);
  const w = Math.max(1, options.width);
  const circles: BokehCircle[] = [];

  for (let i = 0; i < count; i += 1) {
    const bx = rng() * w;
    const by = rng() * h;
    const radius = h * (0.025 + rng() * 0.075);
    const phase = rng() * Math.PI * 2;
    const speed = 0.35 + rng() * 0.45;
    const color = BOKEH_WARM_PALETTE[Math.floor(rng() * BOKEH_WARM_PALETTE.length)]!;
    const alpha = 0.14 + rng() * 0.24;

    circles.push({
      x: bx + Math.cos(options.localTime * speed + phase) * w * 0.015,
      y: by + Math.sin(options.localTime * speed * 0.8 + phase) * h * 0.02,
      radius,
      color,
      alpha,
    });
  }

  return circles;
}
