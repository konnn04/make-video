import { type Graphics, type Text, TextStyle } from 'pixi.js';
import { computeSteppedIndex, FIXED_FX_CLOCK_HZ } from '@/engine/fx/fxCommon';
import { applyEasing } from '@/lib/easing';
import { resolveFontFamily } from '@/lib/fonts';
import { clamp, hexToNumber, lerp, mulberry32 } from '@/lib/math';

export interface CrossMarkOptions {
  cx: number;
  cy: number;
  sizePctH?: number; // fraction of frameHeight, default 0.036
  thicknessPctH?: number;
  frameHeight: number;
  colorHex: string;
  mode?: 'solid' | 'outline';
  progress?: number; // 0..1 pop-in with easeOutBack overshoot
  rotationDeg?: number;
  alpha?: number;
}

export function drawCrossMark(gfx: Graphics, opts: CrossMarkOptions): void {
  const p = clamp(opts.progress ?? 1, 0, 1);
  if (p <= 0.001) return;

  const popScale = applyEasing(p, 'easeOutBack');
  const arm = Math.max(3, opts.frameHeight * (opts.sizePctH ?? 0.036) * 0.5 * popScale);
  const thick = Math.max(1.5, opts.frameHeight * (opts.thicknessPctH ?? 0.006) * popScale);
  const rot = ((opts.rotationDeg ?? 45) * Math.PI) / 180;
  const color = hexToNumber(opts.colorHex, 0xffffff);
  const alpha = clamp(opts.alpha ?? 1, 0, 1);

  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const rotPt = (lx: number, ly: number): [number, number] => [
    opts.cx + lx * cos - ly * sin,
    opts.cy + lx * sin + ly * cos,
  ];

  const drawRotatedBar = (halfW: number, halfH: number) => {
    const [x0, y0] = rotPt(-halfW, -halfH);
    const [x1, y1] = rotPt(halfW, -halfH);
    const [x2, y2] = rotPt(halfW, halfH);
    const [x3, y3] = rotPt(-halfW, halfH);
    gfx.poly([x0, y0, x1, y1, x2, y2, x3, y3], true);
    if (opts.mode === 'outline') {
      gfx.stroke({ color, width: Math.max(1, opts.frameHeight * 0.002), alpha });
    } else {
      gfx.fill({ color, alpha });
    }
  };

  drawRotatedBar(arm, thick * 0.5);
  drawRotatedBar(thick * 0.5, arm);
}

export interface DotGridOptions {
  x: number;
  y: number;
  cols: number;
  rows: number;
  spacingPctH?: number;
  dotRadiusPctH?: number;
  frameHeight: number;
  colorHex: string;
  baseAlpha?: number;
  timeSec: number;
  seed?: number;
}

export function drawDotGrid(gfx: Graphics, opts: DotGridOptions): void {
  const spacing = Math.max(4, opts.frameHeight * (opts.spacingPctH ?? 0.022));
  const r = Math.max(1, opts.frameHeight * (opts.dotRadiusPctH ?? 0.0028));
  const color = hexToNumber(opts.colorHex, 0xffffff);
  const baseAlpha = clamp(opts.baseAlpha ?? 0.45, 0, 1);
  const rng = mulberry32(opts.seed ?? 701);

  for (let row = 0; row < opts.rows; row += 1) {
    for (let col = 0; col < opts.cols; col += 1) {
      const phase = rng() * Math.PI * 2;
      const pulse = 0.55 + 0.45 * Math.sin(opts.timeSec * 4.2 + phase + (row + col) * 0.35);
      const alpha = clamp(baseAlpha * pulse, 0.04, 1);
      const cx = Math.round(opts.x + col * spacing);
      const cy = Math.round(opts.y + row * spacing);
      gfx.circle(cx, cy, r).fill({ color, alpha });
    }
  }
}

export interface LineBarOptions {
  x: number;
  y: number;
  width: number;
  height: number;
  colorHex: string;
  alpha?: number;
  enterProgress?: number; // 0..1 wipe in
  exitProgress?: number; // 0..1 wipe out
  vertical?: boolean;
}

export function drawLineBar(gfx: Graphics, opts: LineBarOptions): void {
  const enter = clamp(opts.enterProgress ?? 1, 0, 1);
  const exit = clamp(opts.exitProgress ?? 0, 0, 1);
  if (enter <= exit + 0.002) return;

  const color = hexToNumber(opts.colorHex, 0xf7e800);
  const alpha = clamp(opts.alpha ?? 1, 0, 1);

  if (opts.vertical) {
    const y0 = Math.round(opts.y + opts.height * exit);
    const y1 = Math.round(opts.y + opts.height * enter);
    const h = Math.max(1, y1 - y0);
    gfx.rect(Math.round(opts.x), y0, Math.max(1, Math.round(opts.width)), h).fill({ color, alpha });
  } else {
    const x0 = Math.round(opts.x + opts.width * exit);
    const x1 = Math.round(opts.x + opts.width * enter);
    const w = Math.max(1, x1 - x0);
    gfx.rect(x0, Math.round(opts.y), w, Math.max(1, Math.round(opts.height))).fill({ color, alpha });
  }
}

export interface SquareConfettiOptions {
  frameWidth: number;
  frameHeight: number;
  count?: number;
  timeSec: number;
  seed: number;
  primaryHex: string;
  secondaryHex?: string;
  alpha?: number;
}

export function drawSquareConfetti(gfx: Graphics, opts: SquareConfettiOptions): void {
  const count = Math.round(clamp(opts.count ?? 22, 4, 64));
  const rng = mulberry32(opts.seed);
  const c1 = hexToNumber(opts.primaryHex, 0xf7e800);
  const c2 = hexToNumber(opts.secondaryHex ?? '#FFFFFF', 0xffffff);
  const baseAlpha = clamp(opts.alpha ?? 0.85, 0, 1);

  for (let i = 0; i < count; i += 1) {
    const startX = (0.1 + rng() * 0.8) * opts.frameWidth;
    const startY = (0.08 + rng() * 0.78) * opts.frameHeight;
    const vx = (rng() - 0.5) * opts.frameWidth * 0.16;
    const vy = (0.08 + rng() * 0.18) * opts.frameHeight;
    const size = Math.max(2, Math.round(opts.frameHeight * (0.005 + rng() * 0.009)));
    const isOutline = rng() > 0.65;
    const col = i % 3 === 0 ? c2 : c1;

    const x = Math.round((startX + vx * opts.timeSec + opts.frameWidth) % opts.frameWidth);
    const y = Math.round((startY + vy * opts.timeSec) % opts.frameHeight);
    const fade = 0.45 + 0.55 * Math.sin(opts.timeSec * 5 + i);

    if (isOutline) {
      gfx
        .rect(x, y, size, size)
        .stroke({ color: col, width: Math.max(1, opts.frameHeight * 0.0018), alpha: baseAlpha * fade });
    } else {
      gfx.rect(x, y, size, size).fill({ color: col, alpha: baseAlpha * fade });
    }
  }
}

export interface VerticalPillTagOptions {
  x: number;
  y: number;
  frameHeight: number;
  text: string;
  bgHex: string;
  textHex: string;
  fontName?: string;
  alpha?: number;
}

export function drawVerticalPillTag(
  gfx: Graphics,
  labelNode: Text,
  opts: VerticalPillTagOptions,
): void {
  const clean = opts.text.trim();
  if (!clean) {
    labelNode.visible = false;
    return;
  }

  const fontSize = Math.max(10, Math.round(opts.frameHeight * 0.017));
  const padX = Math.round(opts.frameHeight * 0.012);
  const padY = Math.round(opts.frameHeight * 0.02);

  labelNode.visible = true;
  labelNode.text = clean.toUpperCase();
  labelNode.style = new TextStyle({
    fontFamily: resolveFontFamily(opts.fontName ?? 'Montserrat'),
    fontSize: fontSize * 2,
    fontWeight: '700',
    letterSpacing: fontSize * 0.24,
    fill: opts.textHex,
  });
  labelNode.scale.set(0.5);
  labelNode.anchor.set(0.5);
  labelNode.rotation = -Math.PI / 2;
  labelNode.alpha = clamp(opts.alpha ?? 0.92, 0, 1);

  const pillW = Math.max(16, Math.round(fontSize + padX * 2));
  const pillH = Math.max(pillW * 1.6, Math.round(labelNode.width + padY * 2));
  const px = Math.round(opts.x - pillW * 0.5);
  const py = Math.round(opts.y - pillH * 0.5);

  gfx
    .roundRect(px, py, pillW, pillH, Math.round(pillW * 0.5))
    .fill({ color: hexToNumber(opts.bgHex, 0x111317), alpha: clamp((opts.alpha ?? 0.92) * 0.88, 0, 1) })
    .stroke({
      color: hexToNumber(opts.textHex, 0xffffff),
      width: Math.max(1, Math.round(opts.frameHeight * 0.0015)),
      alpha: 0.35,
    });

  labelNode.position.set(px + pillW * 0.5, py + pillH * 0.5);
}

export interface CornerSquareOptions {
  x: number;
  y: number;
  sizePctH?: number;
  frameHeight: number;
  colorHex: string;
  filled?: boolean;
  alpha?: number;
}

export function drawCornerSquare(gfx: Graphics, opts: CornerSquareOptions): void {
  const size = Math.max(4, Math.round(opts.frameHeight * (opts.sizePctH ?? 0.024)));
  const color = hexToNumber(opts.colorHex, 0xf7e800);
  const alpha = clamp(opts.alpha ?? 0.9, 0, 1);
  const rx = Math.round(opts.x);
  const ry = Math.round(opts.y);

  if (opts.filled) {
    gfx.rect(rx, ry, size, size).fill({ color, alpha });
  } else {
    gfx
      .rect(rx, ry, size, size)
      .stroke({ color, width: Math.max(1.5, Math.round(opts.frameHeight * 0.0024)), alpha });
  }
}

export interface DiagonalStripesOptions {
  frameWidth: number;
  frameHeight: number;
  bandCount?: number; // default 5
  angleDeg?: number; // default 20 deg
  colorHex: string;
  alpha?: number;
  timeSec: number;
}

export function drawDiagonalStripes(gfx: Graphics, opts: DiagonalStripesOptions): void {
  const bands = Math.round(clamp(opts.bandCount ?? 5, 2, 10));
  const angleRad = ((opts.angleDeg ?? 20) * Math.PI) / 180;
  const shearX = Math.tan(angleRad) * opts.frameHeight;
  const bandW = opts.frameWidth * 0.075;
  const span = opts.frameWidth + Math.abs(shearX) + bandW * 2;
  const step = span / bands;
  const drift = (opts.timeSec * opts.frameWidth * 0.08) % step;
  const color = hexToNumber(opts.colorHex, 0xffffff);
  const alpha = clamp(opts.alpha ?? 0.14, 0, 0.75);

  for (let i = -1; i <= bands; i += 1) {
    const xTop = -Math.abs(shearX) + i * step + drift;
    const xBot = xTop - shearX;
    gfx
      .poly([xTop, 0, xTop + bandW, 0, xBot + bandW, opts.frameHeight, xBot, opts.frameHeight], true)
      .fill({ color, alpha });
  }
}

export interface GradientWashOptions {
  frameWidth: number;
  frameHeight: number;
  direction: 'left' | 'top' | 'radial-grunge';
  colorHex: string;
  secondaryHex?: string;
  alpha?: number;
  progress?: number; // for animated fill washes (e.g. outro_logo_wash 0.4s fill)
  seed?: number;
  timeSec?: number;
}

export function drawGradientWash(gfx: Graphics, opts: GradientWashOptions): void {
  const maxAlpha = clamp(opts.alpha ?? 0.55, 0, 1);
  if (maxAlpha <= 0.002) return;

  const color = hexToNumber(opts.colorHex, 0x111317);
  const steps = 18;

  if (opts.direction === 'left') {
    const reachW = opts.frameWidth * 0.68;
    const sliceW = Math.ceil(reachW / steps) + 1;
    for (let i = 0; i < steps; i += 1) {
      const t = i / steps;
      const a = maxAlpha * Math.pow(1 - t, 1.75);
      gfx.rect(Math.floor(t * reachW), 0, sliceW, opts.frameHeight).fill({ color, alpha: a });
    }
    return;
  }

  if (opts.direction === 'top') {
    const reachH = opts.frameHeight * 0.55;
    const sliceH = Math.ceil(reachH / steps) + 1;
    for (let i = 0; i < steps; i += 1) {
      const t = i / steps;
      const a = maxAlpha * Math.pow(1 - t, 1.75);
      gfx.rect(0, Math.floor(t * reachH), opts.frameWidth, sliceH).fill({ color, alpha: a });
    }
    return;
  }

  // Radial crimson + procedural ink-grunge wash (used by outro_logo_wash)
  const prog = clamp(opts.progress ?? 1, 0, 1);
  if (prog <= 0.002) return;

  const deepColor = hexToNumber(opts.secondaryHex ?? '#120509', 0x120509);
  gfx
    .rect(0, 0, opts.frameWidth, opts.frameHeight)
    .fill({ color: deepColor, alpha: clamp(maxAlpha * prog * 0.94, 0, 1) });

  const cx = opts.frameWidth * 0.5;
  const cy = opts.frameHeight * 0.5;
  const maxR = Math.hypot(cx, cy) * (0.45 + 0.65 * prog);
  for (let i = 10; i >= 1; i -= 1) {
    const frac = i / 10;
    const r = maxR * frac;
    const ringAlpha = maxAlpha * prog * (1 - frac * 0.72) * 0.24;
    gfx.circle(cx, cy, r).fill({ color, alpha: ringAlpha });
  }

  // Procedural ink-grunge splatter dots & scratches (seeded, stepped gently)
  const stepIdx = computeSteppedIndex(opts.timeSec ?? 0, FIXED_FX_CLOCK_HZ / 3);
  const rng = mulberry32(((opts.seed ?? 808) ^ (stepIdx * 131)) >>> 0);
  for (let k = 0; k < 28; k += 1) {
    const gx = rng() * opts.frameWidth;
    const gy = rng() * opts.frameHeight;
    const gr = opts.frameHeight * lerp(0.004, 0.028, rng()) * prog;
    const gc = k % 3 === 0 ? color : deepColor;
    gfx.circle(gx, gy, gr).fill({ color: gc, alpha: 0.22 * prog });
  }
}
