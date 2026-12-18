import { FillGradient } from 'pixi.js';
import { toHex, type ImmediateScene } from '@/engine/renderer/immediateScene';
import { createSceneRenderer, type SceneEnv } from '@/engine/renderer/sceneRenderer';
import type { RendererContext, TemplateRenderer } from '@/engine/types';
import { applyEasing } from '@/lib/easing';
import { clamp, lerp } from '@/lib/math';
import { paletteOf, readLayers, resolveColor, resolveFont, type Layer, type TokenPalette } from './layers';

const gradientCache = new Map<string, FillGradient>();
function gradient(c1: number, c2: number, angleDeg: number): FillGradient {
  const key = `${c1}:${c2}:${angleDeg}`;
  let g = gradientCache.get(key);
  if (!g) {
    const a = (angleDeg * Math.PI) / 180;
    g = new FillGradient({
      type: 'linear',
      start: { x: 0.5 - Math.cos(a) / 2, y: 0.5 - Math.sin(a) / 2 },
      end: { x: 0.5 + Math.cos(a) / 2, y: 0.5 + Math.sin(a) / 2 },
      colorStops: [
        { offset: 0, color: c1 },
        { offset: 1, color: c2 },
      ],
      textureSpace: 'local',
    });
    if (gradientCache.size > 40) gradientCache.clear();
    gradientCache.set(key, g);
  }
  return g;
}

const easeOut = (v: number) => applyEasing(clamp(v, 0, 1), 'easeOutCubic');
const easeBack = (v: number) => applyEasing(clamp(v, 0, 1), 'easeOutBack');

function drawLayer(scene: ImmediateScene, env: SceneEnv, layer: Layer, pal: TokenPalette): void {
  const { w, h, t, dur, s } = env;
  const start = Math.max(0, layer.start);
  const end = layer.end > 0 ? Math.min(layer.end, dur) : dur;
  if (t < start || t > end + 1e-6) return;

  const lt = t - start;
  const life = Math.max(0.05, end - start);
  const ad = Math.max(0.05, layer.animDur);
  const pin = easeOut(lt / ad);
  const pout = clamp((end - t) / ad, 0, 1);

  let alpha = layer.opacity;
  let dx = 0;
  let dy = 0;
  let scale = 1;
  let rot = (layer.rot * Math.PI) / 180;
  let wipe = 1;

  switch (layer.animIn) {
    case 'fade':
      alpha *= pin;
      break;
    case 'slideUp':
      dy = (1 - pin) * h * 0.12;
      alpha *= pin;
      break;
    case 'slideDown':
      dy = -(1 - pin) * h * 0.12;
      alpha *= pin;
      break;
    case 'slideLeft':
      dx = (1 - pin) * w * 0.12;
      alpha *= pin;
      break;
    case 'slideRight':
      dx = -(1 - pin) * w * 0.12;
      alpha *= pin;
      break;
    case 'zoom':
      scale *= lerp(0.6, 1, pin);
      alpha *= pin;
      break;
    case 'pop':
      scale *= Math.max(0.001, easeBack(lt / ad));
      alpha *= clamp(lt / (ad * 0.35), 0, 1);
      break;
    case 'wipe':
      wipe = pin;
      alpha *= clamp(pin * 2, 0, 1);
      break;
    default:
      break;
  }
  if (layer.animOut !== 'none' && layer.end > 0) {
    const o = easeOut(pout);
    if (layer.animOut === 'fade') alpha *= o;
    else if (layer.animOut === 'slideDown') {
      dy += (1 - o) * h * 0.08;
      alpha *= o;
    } else if (layer.animOut === 'zoomOut') {
      scale *= lerp(0.8, 1, o);
      alpha *= o;
    }
  }
  let zoom = layer.zoom;
  switch (layer.loop) {
    case 'float':
      dy += Math.sin(t * 2) * h * 0.012;
      break;
    case 'pulse':
      scale *= 1 + 0.04 * Math.sin(t * 3);
      break;
    case 'spin':
      rot += lt * 0.8;
      break;
    case 'kenburns':
      zoom *= 1 + 0.12 * clamp(lt / life, 0, 1);
      break;
    default:
      break;
  }
  if (alpha <= 0.002) return;

  const W = layer.w * w;
  const H = layer.kind === 'text' ? layer.size * h * 2 : layer.h * h;
  const host = scene.box();
  host.position.set(layer.x * w + dx, layer.y * h + dy);
  host.rotation = rot;
  host.scale.set(scale, scale);
  host.alpha = alpha;
  if (wipe < 0.999) scene.maskRect(host, -W / 2 - 40 * s, -H * 2, (W + 80 * s) * wipe, H * 4, 0, host);

  if (layer.kind === 'shape') {
    const g = scene.gfx(host);
    const fill = toHex(resolveColor(layer.fill, pal));
    if (layer.shape === 'ellipse') g.ellipse(0, 0, W / 2, H / 2);
    else g.roundRect(-W / 2, -H / 2, W, H, layer.radius * Math.min(W, H));
    g.fill(fill);
    if (layer.strokeW > 0) g.stroke({ color: toHex(resolveColor(layer.strokeColor, pal)), width: layer.strokeW * s });
    return;
  }

  if (layer.kind === 'image') {
    if (layer.shadow) {
      scene.gfx(host).roundRect(-W / 2, -H / 2 + 14 * s, W, H, layer.radius * Math.min(W, H)).fill({ color: 0x000000, alpha: 0.3 });
    }
    env.media(layer.slot, { x: -W / 2, y: -H / 2, w: W, h: H }, {
      parent: host,
      radius: layer.radius * Math.min(W, H),
      zoom,
      contain: layer.contain,
      clip: true,
    });
    if (layer.strokeW > 0) {
      scene.gfx(host).roundRect(-W / 2, -H / 2, W, H, layer.radius * Math.min(W, H)).stroke({ color: toHex(resolveColor(layer.strokeColor, pal)), width: layer.strokeW * s });
    }
    return;
  }

  // chữ
  const text = layer.upper ? layer.text.toUpperCase() : layer.text;
  const ax = layer.align === 'left' ? 0 : layer.align === 'right' ? 1 : 0.5;
  const size = layer.size * h;
  scene.text({
    text,
    x: (ax - 0.5) * W,
    y: 0,
    size,
    weight: layer.weight,
    font: resolveFont(layer.font, env.g),
    color: resolveColor(layer.color, pal),
    align: layer.align,
    anchorX: ax,
    anchorY: 0.5,
    wrapWidth: W > size ? W : undefined,
    lineHeight: layer.lineHeight,
    tracking: layer.tracking * size,
    shadow: layer.shadow,
    outline: layer.outline > 0 ? { color: resolveColor(layer.outlineColor, pal), width: layer.outline * s } : undefined,
    parent: host,
  });
}

export function createFreeCanvasRenderer(ctx: RendererContext): TemplateRenderer {
  return createSceneRenderer(ctx, (scene, env) => {
    const pal = paletteOf(env.g);
    const bg1 = String(env.p.bgColor ?? '@bg');
    const bg2 = String(env.p.bgColor2 ?? '');
    const c1 = toHex(resolveColor(bg1, pal));
    const g = scene.gfx();
    g.rect(0, 0, env.w, env.h);
    if (bg2) g.fill(gradient(c1, toHex(resolveColor(bg2, pal)), Number(env.p.bgAngle ?? 135)));
    else g.fill(c1);
    for (const layer of readLayers(env.p)) drawLayer(scene, env, layer, pal);
    return [];
  });
}
