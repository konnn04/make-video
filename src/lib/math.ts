export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function snapToStep(value: number, step: number): number {
  if (step <= 0) return value;
  return Math.round(value / step) * step;
}

/**
 * Stop-motion frame quantizer: returns floor(t * fps) so stepped animations stay deterministic.
 */
export function stepped(t: number, fps: number): number {
  const safeT = Number.isFinite(t) ? Math.max(0, t) : 0;
  const safeFps = Number.isFinite(fps) && fps > 0 ? fps : 1;
  return Math.floor(safeT * safeFps);
}

/**
 * Deterministic Mulberry32 PRNG so renderFrame(t) never touches Math.random() or Date.now().
 */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const createSeededRng = mulberry32;

export function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function hexToNumber(hex: string, fallback = 0x000000): number {
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return fallback;
  return Number.parseInt(clean, 16);
}

export function hexToRgb(hex: string): [number, number, number] {
  const num = hexToNumber(hex, 0x000000);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const srgb = c / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

export function pickReadableTextColor(
  bgHex: string,
  textOnDark = '#FFFFFF',
  textOnLight = '#1E1B1C',
): string {
  const contrastDark = getContrastRatio(bgHex, textOnDark);
  const contrastLight = getContrastRatio(bgHex, textOnLight);
  return contrastDark >= contrastLight ? textOnDark : textOnLight;
}
