export type LayerKind = 'text' | 'image' | 'shape';
export type AnimIn = 'none' | 'fade' | 'slideUp' | 'slideDown' | 'slideLeft' | 'slideRight' | 'zoom' | 'pop' | 'wipe';
export type AnimOut = 'none' | 'fade' | 'slideDown' | 'zoomOut';
export type LayerLoop = 'none' | 'float' | 'pulse' | 'kenburns' | 'spin';

/**
 * Một lớp (layer) trên khung hình. Toạ độ chuẩn hoá theo khung: x,y = TÂM (0..1), w,h = bề rộng/cao (0..1).
 * Màu có thể là mã hex hoặc "màu chung" (@bg @text @accent @accent2); phông có thể là "@font".
 */
export interface Layer {
  id: string;
  kind: LayerKind;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
  opacity: number;
  start: number;
  /** 0 = đến hết section */
  end: number;
  animIn: AnimIn;
  animOut: AnimOut;
  animDur: number;
  loop: LayerLoop;
  // chữ
  text: string;
  font: string;
  weight: '400' | '600' | '700' | '900';
  size: number; // theo chiều cao khung (0.06 = 6%)
  color: string;
  align: 'left' | 'center' | 'right';
  upper: boolean;
  tracking: number; // theo cỡ chữ
  lineHeight: number;
  outline: number; // px thiết kế 1080p, 0 = không
  outlineColor: string;
  shadow: boolean;
  // ảnh
  slot: string;
  contain: boolean;
  radius: number; // 0..0.5 theo cạnh ngắn
  zoom: number;
  // hình
  shape: 'rect' | 'ellipse';
  fill: string;
  strokeW: number;
  strokeColor: string;
}

export const IMAGE_SLOT_IDS = ['m1', 'm2', 'm3', 'm4', 'm5', 'm6'] as const;

export const LAYER_DEFAULTS: Layer = {
  id: 'l0',
  kind: 'text',
  name: '',
  x: 0.5,
  y: 0.5,
  w: 0.6,
  h: 0.2,
  rot: 0,
  opacity: 1,
  start: 0,
  end: 0,
  animIn: 'fade',
  animOut: 'none',
  animDur: 0.5,
  loop: 'none',
  text: 'Chữ mới',
  font: '@font',
  weight: '700',
  size: 0.08,
  color: '@text',
  align: 'center',
  upper: false,
  tracking: 0,
  lineHeight: 1.15,
  outline: 0,
  outlineColor: '#000000',
  shadow: false,
  slot: 'm1',
  contain: false,
  radius: 0,
  zoom: 1,
  shape: 'rect',
  fill: '@accent',
  strokeW: 0,
  strokeColor: '#FFFFFF',
};

export function makeLayer(kind: LayerKind, patch: Partial<Layer> = {}): Layer {
  const base: Partial<Layer> =
    kind === 'image'
      ? { name: 'Ảnh', w: 0.5, h: 0.5, animIn: 'fade', loop: 'kenburns' }
      : kind === 'shape'
        ? { name: 'Hình', w: 0.3, h: 0.1, animIn: 'wipe' }
        : { name: 'Chữ' };
  return { ...LAYER_DEFAULTS, ...base, kind, ...patch };
}

/** Đọc layers từ params (bù mặc định cho trường thiếu, bỏ mục hỏng). */
export function readLayers(params: Record<string, unknown>): Layer[] {
  const raw = params.layers;
  if (!Array.isArray(raw)) return [];
  const out: Layer[] = [];
  raw.forEach((item, i) => {
    if (!item || typeof item !== 'object') return;
    const l = { ...LAYER_DEFAULTS, ...(item as Partial<Layer>) };
    if (!l.id) l.id = `l${i + 1}`;
    out.push(l);
  });
  return out;
}

export function nextFreeSlot(layers: Layer[]): string | null {
  const used = new Set(layers.filter((l) => l.kind === 'image').map((l) => l.slot));
  return IMAGE_SLOT_IDS.find((s) => !used.has(s)) ?? null;
}

export function visibleSlotsOf(params: Record<string, unknown>): string[] {
  return readLayers(params)
    .filter((l) => l.kind === 'image')
    .map((l) => l.slot);
}

export interface TokenPalette {
  '@bg': string;
  '@text': string;
  '@accent': string;
  '@accent2': string;
}

export function paletteOf(g: Record<string, unknown>): TokenPalette {
  const s = (k: string, d: string) => (typeof g[k] === 'string' ? (g[k] as string) : d);
  return {
    '@bg': s('bgColor', '#111827'),
    '@text': s('textColor', '#FFFFFF'),
    '@accent': s('accentColor', '#FFCE00'),
    '@accent2': s('secondaryColor', '#3B82F6'),
  };
}

export function resolveColor(v: string, pal: TokenPalette): string {
  return v.startsWith('@') ? (pal[v as keyof TokenPalette] ?? '#FFFFFF') : v;
}

export function resolveFont(v: string, g: Record<string, unknown>): string {
  return v === '@font' || !v ? String(g.fontFamily ?? 'Plus Jakarta Sans') : v;
}

/** Hộp bao gần đúng của layer (đơn vị khung), dùng để vẽ khung chọn trên preview. */
export function layerBox(l: Layer): { x: number; y: number; w: number; h: number } {
  const h = l.kind === 'text' ? Math.max(l.size * 1.3 * Math.max(1, l.text.split('\n').length), 0.04) : l.h;
  return { x: l.x - l.w / 2, y: l.y - h / 2, w: l.w, h };
}
