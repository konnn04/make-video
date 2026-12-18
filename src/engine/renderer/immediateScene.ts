import { Container, Graphics, Sprite, Text, TextStyle, Texture } from 'pixi.js';
import { resolveFontFamily } from '@/lib/fonts';
import { hexToNumber } from '@/lib/math';

type Weight = '300' | '400' | '500' | '600' | '700' | '800' | '900';

export interface SceneTextOptions {
  text: string;
  x: number;
  y: number;
  /** Cỡ chữ (px của khung hình đích). */
  size: number;
  color?: string | number;
  weight?: Weight;
  font?: string;
  /** Khoảng cách chữ, px. */
  tracking?: number;
  anchorX?: number;
  anchorY?: number;
  alpha?: number;
  scale?: number;
  rotation?: number;
  skewX?: number;
  align?: 'left' | 'center' | 'right';
  /** Chữ rỗng ruột (chỉ viền). */
  outline?: { color: string | number; width: number };
  shadow?: boolean;
  /** Tự xuống dòng khi vượt chiều rộng này (px). */
  wrapWidth?: number;
  lineHeight?: number;
  parent?: Container;
}

interface PoolItem<T> {
  node: T;
  key: string;
}

const SUPERSAMPLE = 2;

/**
 * Cảnh "immediate-mode": mỗi khung hình, template xin node (sprite / graphics / text / container) theo
 * thứ tự vẽ từ dưới lên; node được tái sử dụng từ pool, tự reset và tự xếp đúng z-order.
 * Nhờ đó một section chỉ cần mô tả "vẽ gì" mà không phải quản lý vòng đời node (nguyên nhân gốc của
 * lỗi chồng/khuất ảnh khi thêm bớt section).
 */
export class ImmediateScene {
  readonly root = new Container();

  private sprites: Sprite[] = [];
  private gfxs: Graphics[] = [];
  private boxes: Container[] = [];
  private texts: PoolItem<Text>[] = [];

  private usedSprites = 0;
  private usedGfx = 0;
  private usedBoxes = 0;
  private usedTexts = 0;
  private order = new Map<Container, number>();

  /** Gọi đầu mỗi khung: ẩn toàn bộ node và reset bộ đếm. */
  begin(): void {
    for (let i = 0; i < this.usedSprites; i += 1) this.sprites[i]!.visible = false;
    for (let i = 0; i < this.usedGfx; i += 1) this.gfxs[i]!.visible = false;
    for (let i = 0; i < this.usedBoxes; i += 1) this.boxes[i]!.visible = false;
    for (let i = 0; i < this.usedTexts; i += 1) this.texts[i]!.node.visible = false;
    this.usedSprites = 0;
    this.usedGfx = 0;
    this.usedBoxes = 0;
    this.usedTexts = 0;
    this.order.clear();
  }

  private place(node: Container, parent: Container): void {
    const idx = this.order.get(parent) ?? 0;
    this.order.set(parent, idx + 1);
    if (node.parent !== parent) parent.addChild(node);
    const target = Math.min(idx, parent.children.length - 1);
    if (parent.getChildIndex(node) !== target) parent.setChildIndex(node, target);
  }

  private reset(node: Container): void {
    node.visible = true;
    node.alpha = 1;
    node.position.set(0, 0);
    node.scale.set(1, 1);
    node.skew.set(0, 0);
    node.pivot.set(0, 0);
    node.rotation = 0;
    node.mask = null;
    node.filters = null;
    node.blendMode = 'normal';
  }

  box(parent: Container = this.root): Container {
    let node = this.boxes[this.usedBoxes];
    if (!node) {
      node = new Container();
      this.boxes.push(node);
    }
    this.usedBoxes += 1;
    this.reset(node);
    this.place(node, parent);
    return node;
  }

  gfx(parent: Container = this.root): Graphics {
    let node = this.gfxs[this.usedGfx];
    if (!node) {
      node = new Graphics();
      this.gfxs.push(node);
    }
    this.usedGfx += 1;
    node.clear();
    this.reset(node);
    this.place(node, parent);
    return node;
  }

  sprite(texture: Texture | null, parent: Container = this.root): Sprite {
    let node = this.sprites[this.usedSprites];
    if (!node) {
      node = new Sprite(Texture.EMPTY);
      this.sprites.push(node);
    }
    this.usedSprites += 1;
    this.reset(node);
    node.anchor.set(0, 0);
    node.tint = 0xffffff;
    node.texture = texture ?? Texture.EMPTY;
    this.place(node, parent);
    return node;
  }

  /** Hình chữ nhật dùng làm mặt nạ cho `target` (cùng cha để toạ độ khớp). */
  maskRect(target: Container, x: number, y: number, w: number, h: number, radius = 0, parent: Container = this.root): Graphics {
    const g = this.gfx(parent);
    if (radius > 0) g.roundRect(x, y, w, h, radius);
    else g.rect(x, y, w, h);
    g.fill(0xffffff);
    target.mask = g;
    return g;
  }

  text(opts: SceneTextOptions): Text | null {
    const clean = opts.text;
    if (clean === undefined || clean === '' || opts.size < 1) return null;

    let item = this.texts[this.usedTexts];
    if (!item) {
      item = { node: new Text({ text: '' }), key: '' };
      this.texts.push(item);
    }
    this.usedTexts += 1;
    const node = item.node;
    this.reset(node);

    const ss = SUPERSAMPLE;
    const fill = opts.outline ? { color: 0xffffff, alpha: 0 } : (opts.color ?? '#FFFFFF');
    const key = [
      clean,
      Math.round(opts.size * 10),
      opts.font ?? '',
      opts.weight ?? '',
      String(opts.color ?? ''),
      Math.round((opts.tracking ?? 0) * 10),
      opts.outline ? `${opts.outline.color}:${opts.outline.width}` : '',
      opts.shadow ? 's' : '',
      opts.align ?? '',
      opts.wrapWidth ? Math.round(opts.wrapWidth) : '',
      opts.lineHeight ?? '',
    ].join('|');

    if (item.key !== key) {
      item.key = key;
      node.text = clean;
      node.style = new TextStyle({
        fontFamily: resolveFontFamily(opts.font ?? 'Montserrat'),
        fontSize: Math.max(2, Math.round(opts.size * ss)),
        fontWeight: opts.weight ?? '700',
        fill,
        align: opts.align ?? 'center',
        letterSpacing: (opts.tracking ?? 0) * ss,
        lineHeight: Math.round(opts.size * ss * (opts.lineHeight ?? 1.15)),
        wordWrap: Boolean(opts.wrapWidth),
        wordWrapWidth: opts.wrapWidth ? opts.wrapWidth * ss : 0,
        stroke: opts.outline
          ? { color: opts.outline.color, width: opts.outline.width * ss, join: 'round' }
          : undefined,
        dropShadow: opts.shadow
          ? {
              color: '#000000',
              alpha: 0.35,
              blur: Math.max(3, Math.round(opts.size * 0.08)),
              distance: Math.max(2, Math.round(opts.size * 0.03)),
              angle: Math.PI / 2,
            }
          : undefined,
      });
    }

    node.anchor.set(opts.anchorX ?? 0.5, opts.anchorY ?? 0.5);
    node.position.set(opts.x, opts.y);
    const sc = (opts.scale ?? 1) / ss;
    node.scale.set(sc, sc);
    node.rotation = opts.rotation ?? 0;
    node.skew.set(opts.skewX ?? 0, 0);
    node.alpha = opts.alpha ?? 1;
    this.place(node, opts.parent ?? this.root);
    return node;
  }

  destroy(): void {
    this.root.destroy({ children: true });
    this.sprites = [];
    this.gfxs = [];
    this.boxes = [];
    this.texts = [];
  }
}

export function toHex(color: string | number | undefined, fallback = 0xffffff): number {
  if (typeof color === 'number') return color;
  return hexToNumber(color ?? '', fallback);
}

let measureCtx: CanvasRenderingContext2D | null | undefined;
const measureCache = new Map<string, number>();

/** Đo bề rộng chữ (px) bằng canvas 2D, có cache; dùng để canh giữa từng ký tự / vừa khung. */
export function measureTextWidth(
  text: string,
  font: string,
  weight: Weight,
  size: number,
  tracking = 0,
): number {
  const key = `${font}|${weight}|${Math.round(size)}|${text}`;
  let w = measureCache.get(key);
  if (w === undefined) {
    if (measureCtx === undefined) {
      measureCtx = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
    }
    if (measureCtx) {
      measureCtx.font = `${weight} ${Math.max(2, Math.round(size))}px ${resolveFontFamily(font)}`;
      w = measureCtx.measureText(text).width;
    } else {
      w = text.length * size * 0.62;
    }
    if (measureCache.size > 2000) measureCache.clear();
    measureCache.set(key, w);
  }
  return w + Math.max(0, text.length - 1) * tracking;
}

/** Thu cỡ chữ để vừa `maxWidth` (giữ nguyên nếu đã vừa). */
export function fitFontSize(
  text: string,
  font: string,
  weight: Weight,
  size: number,
  trackingEm: number,
  maxWidth: number,
): number {
  const w = measureTextWidth(text, font, weight, size, size * trackingEm);
  return w > maxWidth ? Math.max(6, size * (maxWidth / w)) : size;
}
