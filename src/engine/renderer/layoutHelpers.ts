import { Sprite, TextStyle, type Texture } from 'pixi.js';
import { resolveFontFamily } from '@/lib/fonts';
import { lerp } from '@/lib/math';
export { fitText, type FitTextBox, type FitTextResult, type FitTextStyle } from './fitText';

export type KenBurnsDirection = 'zoomIn' | 'zoomOut' | 'panLeft' | 'panRight' | 'panUp';

export function applyCoverFit(
  sprite: Sprite,
  texture: Texture,
  boxWidth: number,
  boxHeight: number,
  centerX = boxWidth / 2,
  centerY = boxHeight / 2,
): number {
  sprite.texture = texture;
  sprite.anchor.set(0.5);
  const texW = Math.max(1, texture.width);
  const texH = Math.max(1, texture.height);
  const scale = Math.max(boxWidth / texW, boxHeight / texH);
  sprite.scale.set(scale);
  sprite.position.set(centerX, centerY);
  return scale;
}

export function applyContainFit(
  sprite: Sprite,
  texture: Texture,
  boxWidth: number,
  boxHeight: number,
  centerX = boxWidth / 2,
  centerY = boxHeight / 2,
): number {
  sprite.texture = texture;
  sprite.anchor.set(0.5);
  const texW = Math.max(1, texture.width);
  const texH = Math.max(1, texture.height);
  const scale = Math.min(boxWidth / texW, boxHeight / texH);
  sprite.scale.set(scale);
  sprite.position.set(centerX, centerY);
  return scale;
}

export function applyKenBurns(
  sprite: Sprite,
  texture: Texture,
  boxWidth: number,
  boxHeight: number,
  progress: number,
  strength: number,
  direction: KenBurnsDirection = 'zoomIn',
  centerX = boxWidth / 2,
  centerY = boxHeight / 2,
): void {
  const baseScale = applyCoverFit(sprite, texture, boxWidth, boxHeight, centerX, centerY);
  const amount = Math.max(0, Math.min(0.45, strength));
  if (amount <= 0.001) return;

  let scaleFactor = 1;
  let offsetX = 0;
  let offsetY = 0;

  switch (direction) {
    case 'zoomOut':
      scaleFactor = lerp(1 + amount, 1, progress);
      break;
    case 'panLeft':
      scaleFactor = 1 + amount;
      offsetX = lerp(boxWidth * amount * 0.3, -boxWidth * amount * 0.3, progress);
      break;
    case 'panRight':
      scaleFactor = 1 + amount;
      offsetX = lerp(-boxWidth * amount * 0.3, boxWidth * amount * 0.3, progress);
      break;
    case 'panUp':
      scaleFactor = 1 + amount;
      offsetY = lerp(boxHeight * amount * 0.25, -boxHeight * amount * 0.25, progress);
      break;
    case 'zoomIn':
    default:
      scaleFactor = lerp(1, 1 + amount, progress);
      break;
  }

  sprite.scale.set(baseScale * scaleFactor);
  sprite.position.set(centerX + offsetX, centerY + offsetY);
}

export function createTemplateTextStyle(options: {
  fontName: string;
  fontSize: number;
  fill: string | number;
  fontWeight?: '300' | '400' | '600' | '700' | '800' | '900';
  align?: 'left' | 'center' | 'right';
  letterSpacing?: number;
  lineHeight?: number;
  wordWrapWidth?: number;
  strokeColor?: string | number;
  strokeWidth?: number;
  dropShadow?: boolean;
}): TextStyle {
  return new TextStyle({
    fontFamily: resolveFontFamily(options.fontName),
    fontSize: options.fontSize,
    fontWeight: options.fontWeight ?? '700',
    fill: options.fill,
    align: options.align ?? 'center',
    letterSpacing: options.letterSpacing ?? 0,
    wordWrap: Boolean(options.wordWrapWidth),
    wordWrapWidth: options.wordWrapWidth ?? 0,
    lineHeight: options.lineHeight ?? Math.round(options.fontSize * 1.15),
    stroke:
      options.strokeWidth && options.strokeWidth > 0
        ? {
            color: options.strokeColor ?? '#FFFFFF',
            width: options.strokeWidth,
            join: 'round',
          }
        : undefined,
    dropShadow: options.dropShadow
      ? {
          color: '#000000',
          alpha: 0.45,
          blur: Math.max(4, Math.round(options.fontSize * 0.14)),
          distance: Math.max(2, Math.round(options.fontSize * 0.04)),
          angle: Math.PI / 2,
        }
      : undefined,
  });
}
