import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import { computeSteppedIndex, FIXED_FX_CLOCK_HZ } from '@/engine/fx/fxCommon';
import { RgbSplitFilter, applyRgbSplitAt, type RgbSplitTintMode } from '@/engine/fx/rgbSplit';
import { fitText, type FitTextBox } from '@/engine/renderer/fitText';
import { applyEasing, type EasingName } from '@/lib/easing';
import { resolveFontFamily } from '@/lib/fonts';
import { clamp, hexToNumber, mulberry32 } from '@/lib/math';

const SCRAMBLE_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#/%+';

export type KineticRenderStyle = 'solid' | 'outline' | 'knockout';

export interface KineticTextRenderOptions {
  text: string;
  box: FitTextBox;
  centerX: number;
  centerY: number;
  align?: 'left' | 'center' | 'right';
  fontName: string;
  fontWeight?: '400' | '500' | '700' | '800' | '900';
  maxFontSize: number;
  minFontSize?: number;
  colorHex: string;
  style?: KineticRenderStyle;
  strokeWidthPx?: number;
  outerGlowHex?: string;
  outerGlowBlurPx?: number;
  /** Tracking expressed as a fraction of fontSize (e.g. 0.05 = 5%, 1.0 = 100%, 2.0 = 200%). */
  trackingEm?: number;
  skewDeg?: number;
  scale?: number;
  alpha?: number;
  /** Per-character stagger reveal progress: localTime & per-char delay in seconds. */
  localTime: number;
  revealDurationSec?: number;
  staggerSec?: number;
  revealEasing?: EasingName;
  /** Mask slide-up distance in pixels (0 = disabled). */
  maskSlideUpPx?: number;
  /** Deterministic scramble-in duration in seconds (0 = disabled). */
  scrambleDurationSec?: number;
  /** Per-letter stepped 30 Hz slice/scatter displacement amplitude in pixels (0 = disabled). */
  letterSlicePx?: number;
  /** Optional container-level RGB split in pixels at 1080p scale. */
  rgbSplitPx?: number;
  rgbTintMode?: RgbSplitTintMode;
  frameHeight: number;
  seed: number;
}

export interface KineticTextMetrics {
  fontSize: number;
  totalWidth: number;
  height: number;
  visibleCharCount: number;
}

/**
 * Splits a title line into pooled per-character Pixi `Text` sprites with deterministic
 * tracking animation, per-letter stagger, scramble-in, 30 Hz stepped slice jitter,
 * mask slide-up, shear/skew, outline/knockout rendering, and RGB split.
 */
export class KineticText {
  readonly container = new Container();
  private charsContainer = new Container();
  private clipMask = new Graphics();
  private glyphPool: Text[] = [];
  private rgbFilter = new RgbSplitFilter();
  private maxGlyphs: number;

  constructor(maxGlyphs = 40) {
    this.maxGlyphs = maxGlyphs;
    this.container.addChild(this.charsContainer, this.clipMask);
    this.clipMask.visible = false;
  }

  update(opts: KineticTextRenderOptions): KineticTextMetrics {
    const raw = (opts.text ?? '').toUpperCase();
    const chars = Array.from(raw).slice(0, this.maxGlyphs);
    this.ensurePoolSize(chars.length);

    if (chars.length === 0 || (opts.alpha ?? 1) <= 0.001) {
      this.container.visible = false;
      return { fontSize: 12, totalWidth: 0, height: 0, visibleCharCount: 0 };
    }

    this.container.visible = true;
    const trackingEm = clamp(opts.trackingEm ?? 0.04, -0.1, 3.5);

    // Account for expanded tracking inside auto-fit box so wide tracking never overflows frame width
    const trackingInflation = 1 + Math.max(0, chars.length - 1) * Math.max(0, trackingEm) * 0.55;
    const effectiveFitWidth = Math.max(24, opts.box.width / Math.max(1, Math.min(2.6, trackingInflation)));

    const fit = fitText(raw, { width: effectiveFitWidth, height: opts.box.height }, {
      fontName: opts.fontName,
      fontWeight: opts.fontWeight ?? '900',
      maxFontSize: opts.maxFontSize,
      minFontSize: opts.minFontSize ?? Math.max(10, Math.round(opts.frameHeight * 0.018)),
      wordWrap: false,
    });

    // Final safety clamp if trackingEm is huge (e.g. 180%-200% tracking_title)
    const approxCharAdvance = fit.fontSize * (0.62 + trackingEm);
    const estSpan = chars.length * approxCharAdvance;
    const fontSize =
      estSpan > opts.box.width && estSpan > 1
        ? Math.max(10, Math.floor((fit.fontSize * opts.box.width) / estSpan))
        : fit.fontSize;

    const supersample = 2;
    const renderFs = Math.max(12, Math.round(fontSize * supersample));
    const styleMode = opts.style ?? 'solid';
    const isOutline = styleMode === 'outline';
    const strokeW = Math.max(1.5, opts.strokeWidthPx ?? opts.frameHeight * 0.0026) * supersample;
    const skewRad = ((opts.skewDeg ?? 0) * Math.PI) / 180;
    const stepIndex = computeSteppedIndex(opts.localTime, FIXED_FX_CLOCK_HZ);

    const textStyle = new TextStyle({
      fontFamily: resolveFontFamily(opts.fontName),
      fontSize: renderFs,
      fontWeight: opts.fontWeight ?? '900',
      fill: isOutline ? 'rgba(0,0,0,0)' : opts.colorHex,
      stroke: isOutline
        ? { color: hexToNumber(opts.colorHex, 0xffffff), width: strokeW }
        : undefined,
      dropShadow: opts.outerGlowHex
        ? {
            color: hexToNumber(opts.outerGlowHex, 0xffffff),
            alpha: 0.55,
            blur: Math.max(2, (opts.outerGlowBlurPx ?? opts.frameHeight * 0.012) * supersample),
            distance: 0,
          }
        : undefined,
      padding: Math.ceil(strokeW + 12),
    });

    // First pass: assign glyphs (including deterministic scramble-in) and measure widths
    const advances: number[] = [];
    const spacingPx = fontSize * trackingEm;
    let totalWidth = 0;

    for (let i = 0; i < this.glyphPool.length; i += 1) {
      const node = this.glyphPool[i]!;
      if (i >= chars.length) {
        node.visible = false;
        continue;
      }

      const targetCh = chars[i]!;
      let displayCh = targetCh;

      if (opts.scrambleDurationSec && opts.scrambleDurationSec > 0 && targetCh !== ' ') {
        const charDelay = i * (opts.staggerSec ?? 0.03);
        const scramP = clamp((opts.localTime - charDelay) / opts.scrambleDurationSec, 0, 1);
        if (scramP < 1) {
          const rng = mulberry32(((opts.seed + i * 97) ^ (stepIndex * 193)) >>> 0);
          const pick = Math.floor(rng() * SCRAMBLE_ALPHABET.length) % SCRAMBLE_ALPHABET.length;
          displayCh = SCRAMBLE_ALPHABET[pick]!;
        }
      }

      node.visible = true;
      node.text = displayCh;
      node.style = textStyle;
      node.scale.set(1 / supersample);
      node.anchor.set(0.5, 0.5);
      node.skew.set(skewRad, 0);

      const glyphW = displayCh === ' ' ? fontSize * 0.34 : Math.max(fontSize * 0.22, node.width);
      advances.push(glyphW);
      totalWidth += glyphW + (i < chars.length - 1 ? spacingPx : 0);
    }

    // Compute starting X relative to container origin (0, 0) based on horizontal alignment
    const align = opts.align ?? 'center';
    let cursorX =
      align === 'left' ? 0 : align === 'right' ? -totalWidth : -totalWidth * 0.5;

    const revealDur = opts.revealDurationSec ?? 0.24;
    const stagger = opts.staggerSec ?? 0;
    const easing: EasingName = opts.revealEasing ?? 'easeOutExpo';
    const slideDist = opts.maskSlideUpPx ?? 0;
    const sliceAmp = opts.letterSlicePx ?? 0;
    const baseAlpha =
      (opts.alpha ?? 1) * (styleMode === 'knockout' ? 0.72 : 1);

    for (let i = 0; i < chars.length; i += 1) {
      const node = this.glyphPool[i]!;
      const adv = advances[i]!;
      const delay = i * stagger;
      const rawP = revealDur > 0 ? clamp((opts.localTime - delay) / revealDur, 0, 1) : 1;
      const easedP = applyEasing(rawP, easing);

      let dx = 0;
      let dy = (1 - easedP) * slideDist;

      if (sliceAmp > 0.2) {
        const rng = mulberry32(((opts.seed + i * 313) ^ (stepIndex * 617)) >>> 0);
        dx += (rng() - 0.5) * 2 * sliceAmp;
        dy += (rng() - 0.5) * 0.8 * sliceAmp;
      }

      node.position.set(cursorX + adv * 0.5 + dx, dy);
      node.alpha = clamp(baseAlpha * (stagger > 0 ? clamp(rawP * 1.6, 0, 1) : 1), 0, 1);
      cursorX += adv + spacingPx;
    }

    this.container.position.set(opts.centerX, opts.centerY);
    this.container.scale.set(opts.scale ?? 1);

    // Optional rectangular clip mask for crisp baseline slide-up reveals
    const boxH = Math.max(fontSize * 1.38, opts.box.height * 0.85);
    if (slideDist > 0.5) {
      const maskX =
        align === 'left'
          ? -fontSize * 0.3
          : align === 'right'
            ? -totalWidth - fontSize * 0.3
            : -totalWidth * 0.5 - fontSize * 0.3;
      this.clipMask.visible = true;
      this.clipMask.clear();
      this.clipMask
        .rect(maskX, -boxH * 0.54, totalWidth + fontSize * 0.6, boxH * 1.08)
        .fill(0xffffff);
      this.charsContainer.mask = this.clipMask;
    } else {
      this.charsContainer.mask = null;
      this.clipMask.visible = false;
    }

    // Optional container-level RGB split (usable directly on this text container!)
    if ((opts.rgbSplitPx ?? 0) > 0.2) {
      const u = applyRgbSplitAt(opts.localTime, {
        amountPx: opts.rgbSplitPx ?? 0,
        angleDeg: 0,
        tintMode: opts.rgbTintMode ?? 'rgb',
        frameHeight: opts.frameHeight,
      });
      if (u.active) {
        this.rgbFilter.setUniforms(u, true);
        this.charsContainer.filters = [this.rgbFilter];
      } else {
        this.charsContainer.filters = null;
      }
    } else {
      this.charsContainer.filters = null;
    }

    return {
      fontSize,
      totalWidth,
      height: fontSize * 1.15,
      visibleCharCount: chars.length,
    };
  }

  private ensurePoolSize(needed: number): void {
    while (this.glyphPool.length < needed) {
      const t = new Text({ text: '' });
      t.visible = false;
      this.glyphPool.push(t);
      this.charsContainer.addChild(t);
    }
  }

  dispose(): void {
    this.charsContainer.filters = null;
    this.rgbFilter.destroy();
    this.container.destroy({ children: true });
    this.glyphPool.length = 0;
  }
}
