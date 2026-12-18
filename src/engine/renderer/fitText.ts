import { resolveFontFamily } from '@/lib/fonts';

export interface FitTextBox {
  width: number;
  height: number;
}

export interface FitTextStyle {
  fontName: string;
  fontWeight?: '300' | '400' | '500' | '600' | '700' | '800' | '900';
  letterSpacing?: number; // px or ratio when < 1? Pass px directly here
  lineHeightRatio?: number;
  maxFontSize?: number;
  minFontSize?: number;
  wordWrap?: boolean;
}

export interface FitTextResult {
  fontSize: number;
  measuredWidth: number;
  measuredHeight: number;
  lines: string[];
  text: string;
}

let measureCtx: CanvasRenderingContext2D | null = null;

function getMeasureContext(): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null;
  if (measureCtx) return measureCtx;
  const canvas = document.createElement('canvas');
  measureCtx = canvas.getContext('2d');
  return measureCtx;
}

function estimateCharFactor(fontName: string, weight: string): number {
  const lower = fontName.toLowerCase();
  if (lower.includes('bebas') || lower.includes('barlow') || lower.includes('oswald')) {
    return 0.48;
  }
  if (weight === '900' || weight === '800') {
    return 0.68;
  }
  return 0.58;
}

function measureLineWidth(
  line: string,
  fontSize: number,
  style: FitTextStyle,
): number {
  const letterSpacing = style.letterSpacing ?? 0;
  const extraTracking = Math.max(0, line.length - 1) * letterSpacing;
  const ctx = getMeasureContext();
  if (ctx) {
    const family = resolveFontFamily(style.fontName);
    const weight = style.fontWeight ?? '700';
    ctx.font = `${weight} ${fontSize}px ${family}`;
    return ctx.measureText(line).width + extraTracking;
  }

  // Deterministic Node/SSR fallback metric for unit tests
  const factor = estimateCharFactor(style.fontName, style.fontWeight ?? '700');
  return line.length * fontSize * factor + extraTracking;
}

function wrapLines(
  text: string,
  maxWidth: number,
  fontSize: number,
  style: FitTextStyle,
): string[] {
  const rawParagraphs = text.split('\n');
  const lines: string[] = [];

  for (const para of rawParagraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }

    let current = words[0]!;
    for (let i = 1; i < words.length; i += 1) {
      const candidate = `${current} ${words[i]!}`;
      if (measureLineWidth(candidate, fontSize, style) <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i]!;
      }
    }
    lines.push(current);
  }

  return lines.length > 0 ? lines : [''];
}

/**
 * Fits text cleanly inside `box` using binary search across font sizes.
 * Works identically in browser (Canvas 2D measurement) and pure Node/Vitest (deterministic fallback).
 */
export function fitText(
  rawText: string,
  box: FitTextBox,
  style: FitTextStyle,
): FitTextResult {
  const text = rawText.trim().length > 0 ? rawText : ' ';
  const boxW = Math.max(12, box.width);
  const boxH = Math.max(12, box.height);
  const lineHeightRatio = style.lineHeightRatio ?? 1.08;
  const minFs = Math.max(2, style.minFontSize ?? 4);
  const maxFs = Math.max(minFs, Math.min(style.maxFontSize ?? boxH * 0.95, boxH * 1.1));
  const wordWrap = style.wordWrap ?? false;

  const evalSize = (fs: number): { fits: boolean; lines: string[]; w: number; h: number } => {
    const lines = wordWrap ? wrapLines(text, boxW, fs, style) : text.split('\n');
    let maxW = 0;
    for (const line of lines) {
      const w = measureLineWidth(line, fs, style);
      if (w > maxW) maxW = w;
    }
    const totalH = lines.length * fs * lineHeightRatio;
    const fits = maxW <= boxW * 0.995 && totalH <= boxH * 0.995;
    return { fits, lines, w: maxW, h: totalH };
  };

  let lo = minFs;
  let hi = maxFs;
  let bestSize = minFs;
  let bestEval = evalSize(minFs);

  for (let iter = 0; iter < 18; iter += 1) {
    const mid = (lo + hi) / 2;
    const res = evalSize(mid);
    if (res.fits) {
      bestSize = mid;
      bestEval = res;
      lo = mid;
    } else {
      hi = mid;
    }
    if (hi - lo < 0.5) break;
  }

  return {
    fontSize: Number(bestSize.toFixed(2)),
    measuredWidth: Number(bestEval.w.toFixed(2)),
    measuredHeight: Number(bestEval.h.toFixed(2)),
    lines: bestEval.lines,
    text: bestEval.lines.join('\n'),
  };
}
