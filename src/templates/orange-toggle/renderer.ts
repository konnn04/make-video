import type { Container } from 'pixi.js';
import { measureTextWidth, toHex, type ImmediateScene } from '@/engine/renderer/immediateScene';
import { createSceneRenderer, type SceneEnv } from '@/engine/renderer/sceneRenderer';
import type { RendererContext, TemplateRenderer } from '@/engine/types';
import { applyEasing, type EasingName } from '@/lib/easing';
import { clamp, lerp } from '@/lib/math';

const ease = (name: EasingName, v: number) => applyEasing(clamp(v, 0, 1), name);
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const str = (v: unknown, d: string) => (typeof v === 'string' ? v : d);

interface Palette {
  bg: number;
  circle: number;
  accent: number;
  text: string;
  shadow: number;
  font: string;
}

function palette(env: SceneEnv): Palette {
  const g = env.g;
  return {
    bg: toHex(str(g.bgColor, '#FF5500')),
    circle: toHex(str(g.circleColor, '#FF7315')),
    accent: toHex(str(g.accentColor, '#FFCE00')),
    text: str(g.textColor, '#FFFFFF'),
    shadow: toHex(str(g.shadowColor, '#E04700')),
    font: str(g.fontFamily, 'Plus Jakarta Sans'),
  };
}

/** Nền cam + vài vòng tròn đồng tâm trôi rất nhẹ. */
function drawBackground(scene: ImmediateScene, env: SceneEnv, pal: Palette): void {
  const { w, h, t } = env;
  const wob = num(env.g.wobble, 0.5);
  const g = scene.gfx();
  g.rect(0, 0, w, h).fill(pal.bg);
  const cx = w * (0.5 + 0.04 * Math.sin(t * 0.5) * wob);
  const cy = h * (0.5 + 0.05 * Math.cos(t * 0.4) * wob);
  for (let i = 0; i < 5; i += 1) {
    g.circle(cx, cy, h * (0.35 + i * 0.22) + Math.sin(t * 0.8 + i) * h * 0.01 * wob).stroke({
      color: pal.circle,
      width: h * 0.05,
      alpha: 0.28 - i * 0.04,
    });
  }
}

function drawShadowCircle(parent: ImmediateScene, host: Container, cx: number, cy: number, r: number, pal: Palette, s: number): void {
  parent.gfx(host).circle(cx, cy + 10 * s, r).fill({ color: pal.shadow, alpha: 0.28 });
}

/** Nút gạt: viên thuốc + núm tròn trượt theo k (0..1). */
function drawToggle(
  scene: ImmediateScene,
  x: number,
  y: number,
  w: number,
  h: number,
  k: number,
  fill: number,
  pal: Palette,
  s: number,
  host?: Container,
): void {
  const g = scene.gfx(host);
  g.roundRect(x, y + 6 * s, w, h, h / 2).fill({ color: pal.shadow, alpha: 0.22 });
  g.roundRect(x, y, w, h, h / 2).fill(fill);
  const r = h * 0.38;
  const kx = x + h / 2 + (w - h) * clamp(k, 0, 1);
  g.circle(kx, y + h / 2 + 3 * s, r).fill({ color: 0x000000, alpha: 0.12 });
  g.circle(kx, y + h / 2, r).fill(0xffffff);
}

/** Chu kỳ gạt qua lại có easing: 0→1→0 theo thời gian. */
function knobCycle(t: number, period: number, delay = 0): number {
  const u = ((t - delay) / period) % 2;
  const tri = u < 0 ? 0 : u <= 1 ? u : 2 - u;
  return ease('easeInOutCubic', tri);
}

/** Chữ lộ dần từ trái sang phải (mặt nạ quét + mờ vào). */
function wipeText(
  scene: ImmediateScene,
  o: {
    text: string;
    x: number;
    y: number;
    size: number;
    weight: '400' | '600' | '700';
    font: string;
    color: string;
    progress: number;
    anchorX?: 0 | 0.5 | 1;
    wrapWidth?: number;
    anchorY?: number;
    align?: 'left' | 'center' | 'right';
    parent?: Container;
    lineHeight?: number;
  },
): void {
  if (!o.text || o.progress <= 0.001) return;
  const holder = scene.box(o.parent);
  const ax = o.anchorX ?? 0;
  const width = o.wrapWidth ?? measureTextWidth(o.text, o.font, o.weight, o.size) + o.size;
  const left = o.x - width * ax;
  scene.maskRect(holder, left - o.size * 0.5, o.y - o.size * 3, (width + o.size) * o.progress, o.size * 8, 0, o.parent);
  holder.alpha = clamp(o.progress * 1.6, 0, 1);
  scene.text({
    text: o.text,
    x: o.x,
    y: o.y,
    size: o.size,
    weight: o.weight,
    font: o.font,
    color: o.color,
    anchorX: ax,
    anchorY: o.anchorY ?? 0.5,
    align: o.align ?? (ax === 0 ? 'left' : ax === 1 ? 'right' : 'center'),
    wrapWidth: o.wrapWidth,
    lineHeight: o.lineHeight,
    parent: holder,
  });
}

/** Ảnh tròn mở kiểu xoáy: vòng tròn nở ra trong khi ảnh xoay về đúng hướng. */
function circlePhoto(
  scene: ImmediateScene,
  env: SceneEnv,
  slot: string,
  cx: number,
  cy: number,
  d: number,
  reveal: number,
  pal: Palette,
  host?: Container,
): void {
  const r = (d / 2) * ease('easeOutCubic', reveal);
  if (r < 1) return;
  drawShadowCircle(scene, host ?? scene.root, cx, cy, r, pal, env.s);
  const sprite = env.media(slot, { x: cx - r, y: cy - r, w: r * 2, h: r * 2 }, { radius: r, zoom: 1.12, parent: host });
  if (sprite) sprite.rotation = lerp(-0.9, 0, ease('easeOutCubic', reveal));
}

function drawWatermark(scene: ImmediateScene, env: SceneEnv, pal: Palette): void {
  if (env.g.showWatermark === false) return;
  const { w, h } = env;
  const size = h * 0.09;
  const x = w * 0.93 - size / 2;
  const y = h * 0.88 - size / 2;
  scene.gfx().roundRect(x, y, size, size, size * 0.26).fill({ color: 0xffffff, alpha: 0.92 });
  scene.text({
    text: str(env.g.watermark, 'MPC').slice(0, 4),
    x: x + size / 2,
    y: y + size / 2,
    size: size * 0.34,
    weight: '700',
    font: pal.font,
    color: '#' + pal.bg.toString(16).padStart(6, '0'),
  });
}

export function createOrangeToggleRenderer(ctx: RendererContext): TemplateRenderer {
  return createSceneRenderer(ctx, (scene, env) => {
    const pal = palette(env);
    drawBackground(scene, env, pal);

    switch (env.section.typeId) {
      case 'circle_intro':
        drawCircleIntro(scene, env, pal);
        break;
      case 'three_circles':
        drawThreeCircles(scene, env, pal);
        break;
      case 'dual_cards':
        drawDualCards(scene, env, pal);
        break;
      case 'card_gallery':
        drawGallery(scene, env, pal);
        break;
      case 'contact_outro':
        drawContact(scene, env, pal);
        break;
      default:
        break;
    }
    drawWatermark(scene, env, pal);
    return [];
  });
}

function drawCircleIntro(scene: ImmediateScene, env: SceneEnv, pal: Palette): void {
  const { p, w, h, t, s } = env;
  const right = str(p.photoSide, 'right') !== 'left';
  const d = h * (num(p.circleSizePct, 90) / 100);
  const cx = right ? w * 0.78 : w * 0.17;
  const cy = right ? h * 0.56 : h * 0.44;

  // Nút gạt trang trí
  drawToggle(scene, right ? -w * 0.02 : w * 0.8, right ? h * 0.82 : h * 0.1, w * 0.2, h * 0.13, knobCycle(t, 0.9, 0.2), pal.accent, pal, s);
  drawToggle(scene, right ? w * 0.81 : w * 0.02, right ? h * 0.1 : h * 0.84, w * 0.2, h * 0.12, knobCycle(t, 1.1, 0.5), pal.accent, pal, s);
  scene.gfx().circle(right ? w * 0.52 : w * 0.46, h * 0.93, h * 0.05).fill(pal.accent);

  circlePhoto(scene, env, 'photo', cx, cy, d, t / 0.7, pal);

  const x = right ? w * 0.15 : w * 0.46;
  const lines = str(p.headline, '').split('\n');
  wipeText(scene, { text: str(p.leadIn, ''), x, y: h * 0.29, size: h * 0.035, weight: '400', font: pal.font, color: pal.text, progress: ease('easeOutCubic', (t - 0.1) / 0.5) });
  lines.forEach((line, i) => {
    wipeText(scene, {
      text: line,
      x,
      y: h * (0.4 + i * 0.1),
      size: h * 0.075,
      weight: '700',
      font: pal.font,
      color: pal.text,
      progress: ease('easeOutCubic', (t - 0.25 - i * 0.18) / 0.6),
    });
  });
}

function drawThreeCircles(scene: ImmediateScene, env: SceneEnv, pal: Palette): void {
  const { p, w, h, t, s } = env;
  const splitAt = num(p.splitAt, 0.9);
  const mv = ease('easeOutCubic', (t - splitAt) / 0.6);
  const d = h * 0.46;
  const xs = [w * 0.18, w * 0.5, w * 0.82];
  const photoY = [lerp(h * 0.5, h * 0.74, mv), lerp(h * 0.5, h * 0.26, mv), lerp(h * 0.5, h * 0.74, mv)];
  const descY = [h * 0.25, h * 0.74, h * 0.25];
  const dd = h * 0.52;

  // Vòng tròn mô tả (hiện sau khi tách)
  const circleIn = ease('easeOutCubic', (t - splitAt - 0.3) / 0.5);
  const titles = [str(p.t1, ''), str(p.t2, ''), str(p.t3, '')];
  const descs = [str(p.d1, ''), str(p.d2, ''), str(p.d3, '')];
  xs.forEach((x, i) => {
    if (circleIn <= 0.01) return;
    const r = (dd / 2) * lerp(0.8, 1, circleIn);
    const g = scene.gfx();
    g.circle(x, descY[i]! + 10 * s, r).fill({ color: pal.shadow, alpha: 0.25 });
    g.circle(x, descY[i]!, r).fill(pal.circle);
    const wipe = ease('easeOutCubic', (t - splitAt - 0.5 - i * 0.15) / 0.7);
    const tw = dd * 0.78;
    wipeText(scene, { text: titles[i]!, x, y: descY[i]! - h * 0.045, size: h * 0.04, weight: '700', font: pal.font, color: pal.text, progress: wipe, anchorX: 0.5, anchorY: 1, wrapWidth: tw, align: 'center' });
    wipeText(scene, { text: descs[i]!, x, y: descY[i]! - h * 0.025, size: h * 0.026, weight: '400', font: pal.font, color: pal.text, progress: wipe, anchorX: 0.5, anchorY: 0, wrapWidth: tw, align: 'center', lineHeight: 1.3 });
  });

  xs.forEach((x, i) => {
    circlePhoto(scene, env, `photo${i + 1}`, x, photoY[i]!, d, (t - 0.1 - i * 0.05) / 0.6, pal);
  });
}

function drawDualCards(scene: ImmediateScene, env: SceneEnv, pal: Palette): void {
  const { p, w, h, t, s } = env;

  // Trang trí
  scene.gfx().circle(w * 0.08, h * 0.2, h * 0.27).fill(pal.circle);
  scene.gfx().circle(w * 0.86, h * 1.02, h * 0.3).fill(pal.accent);
  drawToggle(scene, w * 0.36, h * 0.09, w * 0.24, h * 0.12, ease('linear', (t - 1) / 6), pal.accent, pal, s);

  wipeText(scene, { text: str(p.category, ''), x: w * 0.05, y: h * 0.11, size: h * 0.04, weight: '400', font: pal.font, color: pal.text, progress: ease('easeOutCubic', (t - 0.25) / 0.5) });
  wipeText(scene, { text: str(p.eventName, ''), x: w * 0.05, y: h * 0.22, size: h * 0.08, weight: '700', font: pal.font, color: pal.text, progress: ease('easeOutCubic', (t - 0.4) / 0.6) });

  const leftFirst = str(p.order, 'leftFirst') === 'leftFirst';
  const tl = leftFirst ? 0.8 : 1.8;
  const tr = leftFirst ? 1.8 : 0.8;
  const corner = (num(p.cornerPct, 6) / 100) * h * 0.57;

  const card = (
    side: 'l' | 'r',
    x: number,
    y: number,
    cw: number,
    chh: number,
    tilt: number,
    enterAt: number,
    swapAt: number,
  ) => {
    const e = ease('easeOutCubic', (t - enterAt) / 0.5);
    if (e <= 0.001) return;
    const cx = x + cw / 2;
    const cy = y + chh / 2;
    const host = scene.box();
    host.pivot.set(cx, cy);
    const slide = side === 'l' ? { x: 0, y: (1 - e) * h * 0.3 } : { x: (1 - e) * w * 0.2, y: 0 };
    host.position.set(cx + slide.x, cy + slide.y);
    host.rotation = (tilt * Math.PI) / 180;
    host.alpha = clamp(e * 1.6, 0, 1);
    scene.gfx(host).roundRect(x, y + 12 * s, cw, chh, corner).fill({ color: pal.shadow, alpha: 0.3 });
    const box = { x, y, w: cw, h: chh };
    const slotA = side === 'l' ? 'l1' : 'r1';
    const slotB = side === 'l' ? 'l2' : 'r2';
    const swap = ease('easeInOutCubic', (t - swapAt) / 0.5);
    env.media(slotA, box, { radius: corner, parent: host, zoom: 1 + 0.03 * env.progress });
    if (swap > 0.001 && env.hasMedia(slotB)) {
      env.media(slotB, box, { radius: corner, parent: host, alpha: swap, zoom: 1 + 0.03 * env.progress });
    }
  };
  card('l', w * 0.03, h * 0.35, w * 0.45, h * 0.57, num(p.tiltLeft, -4), tl, num(p.swapLeftAt, 3.8));
  card('r', w * 0.52, h * 0.33, w * 0.45, h * 0.57, num(p.tiltRight, 3.5), tr, num(p.swapRightAt, 5.8));
}

function drawGallery(scene: ImmediateScene, env: SceneEnv, pal: Palette): void {
  const { p, w, h, t, dur, s } = env;
  // Nút gạt trượt chậm phía sau khung ảnh
  drawToggle(scene, w * (0.02 + 0.02 * Math.sin(t * 0.6)), h * 0.06, w * 0.22, h * 0.1, knobCycle(t, 1.4), pal.accent, pal, s);
  drawToggle(scene, w * 0.74, h * (0.88 + 0.01 * Math.cos(t * 0.5)), w * 0.2, h * 0.09, knobCycle(t, 1.8, 0.4), pal.accent, pal, s);
  scene.gfx().circle(w * 0.02, h * 0.62, h * 0.12).fill(pal.accent);

  wipeText(scene, { text: str(p.header, ''), x: w * 0.05, y: h * 0.09, size: h * 0.04, weight: '600', font: pal.font, color: pal.text, progress: ease('easeOutCubic', (t - 0.2) / 0.5) });

  const slots = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'];
  const filled = slots.map((id, i) => ({ id, i })).filter((x) => env.hasMedia(x.id));
  const list = filled.length > 0 ? filled : [{ id: 'p1', i: 0 }];
  const n = list.length;
  const frame = { x: w * 0.14, y: h * 0.19, w: w * 0.72, h: h * 0.7 };
  const corner = (num(p.cornerPct, 4) / 100) * frame.h;

  const lead = 0.6;
  const tail = 0.7;
  const slice = Math.max(0.4, (dur - lead - tail) / n);
  const fade = 0.35;
  const frameAlpha = ease('easeOutSine', (t - 0.3) / 0.5) * (1 - ease('easeInOutSine', (t - (dur - tail)) / 0.6));

  const host = scene.box();
  host.alpha = frameAlpha;
  scene.gfx(host).roundRect(frame.x, frame.y + 12 * s, frame.w, frame.h, corner).fill({ color: pal.shadow, alpha: 0.3 });

  const cur = clamp(Math.floor((t - lead) / slice), 0, n - 1);
  const into = (t - lead) - cur * slice;
  const prevA = cur > 0 ? 1 - ease('linear', into / fade) : 0;
  if (cur > 0 && prevA > 0.001) {
    env.media(list[cur - 1]!.id, frame, { radius: corner, parent: host, zoom: 1.02 });
  }
  env.media(list[cur]!.id, frame, {
    radius: corner,
    parent: host,
    zoom: 1 + 0.02 * clamp(into / slice, 0, 1),
    alpha: cur > 0 ? ease('linear', into / fade) : 1,
  });

  const caption = str(p[`c${list[cur]!.i + 1}`], '');
  scene.text({ text: caption, x: w / 2, y: h * 0.945, size: h * 0.032, weight: '400', font: pal.font, color: pal.text, alpha: frameAlpha * ease('easeOutCubic', into / 0.4) });
}

function drawContact(scene: ImmediateScene, env: SceneEnv, pal: Palette): void {
  const { p, w, h, t, s } = env;
  const pop = (delay: number) => ease('easeOutBack', (t - delay) / 0.6);

  scene.gfx().circle(w * 0.06, h * 0.11, h * 0.2 * pop(0)).fill(pal.accent);
  scene.gfx().circle(w * 0.16, h * 0.9, h * 0.26 * pop(0.1)).fill(pal.accent);
  const tg: [number, number, number, number, number][] = [
    [w * 0.7, h * 0.07, w * 0.22, h * 0.11, 0.2],
    [w * 0.78, h * 0.3, w * 0.2, h * 0.1, 0.35],
    [w * 0.04, h * 0.6, w * 0.17, h * 0.09, 0.3],
    [w * 0.76, h * 0.72, w * 0.2, h * 0.09, 0.45],
  ];
  tg.forEach(([x, y, tw, th, dl], i) => {
    const k = pop(dl);
    if (k <= 0.01) return;
    drawToggle(scene, x, y, tw * k, th * k, knobCycle(t, 1.6 + i * 0.2, dl), i % 2 ? pal.circle : pal.accent, pal, s);
  });

  const lines = str(p.thanks, '').split('\n');
  lines.forEach((line, i) => {
    wipeText(scene, {
      text: line,
      x: w / 2,
      y: h * (0.38 + i * 0.15),
      size: h * 0.09,
      weight: '700',
      font: pal.font,
      color: pal.text,
      progress: ease('easeOutCubic', (t - 0.3 - i * 0.2) / 0.9),
      anchorX: 0.5,
    });
  });

  const fa = ease('easeOutCubic', (t - 1.4) / 0.6);
  scene.text({ text: str(p.lead, ''), x: w / 2, y: h * 0.68, size: h * 0.028, weight: '400', font: pal.font, color: pal.text, alpha: fa });

  const rowY = h * 0.76;
  const iconR = h * 0.026;
  const fbText = str(p.facebook, '');
  const emText = str(p.email, '');
  const fbW = measureTextWidth(fbText, pal.font, '400', h * 0.026) + iconR * 3;
  const emW = measureTextWidth(emText, pal.font, '400', h * 0.026) + iconR * 3;
  const gap = h * 0.05;
  let x = w / 2 - (fbW + gap + emW) / 2;
  const ig = scene.gfx();
  ig.alpha = fa;
  ig.circle(x + iconR, rowY, iconR).fill(0x0052cc);
  scene.text({ text: 'f', x: x + iconR, y: rowY, size: iconR * 1.5, weight: '700', font: pal.font, color: '#FFFFFF', alpha: fa });
  scene.text({ text: fbText, x: x + iconR * 3, y: rowY, size: h * 0.026, weight: '400', font: pal.font, color: pal.text, anchorX: 0, alpha: fa });
  x += fbW + gap;
  const ig2 = scene.gfx();
  ig2.alpha = fa;
  ig2.circle(x + iconR, rowY, iconR).fill(0xffffff);
  scene.text({ text: '@', x: x + iconR, y: rowY, size: iconR * 1.4, weight: '700', font: pal.font, color: '#' + pal.bg.toString(16).padStart(6, '0'), alpha: fa });
  scene.text({ text: emText, x: x + iconR * 3, y: rowY, size: h * 0.026, weight: '400', font: pal.font, color: pal.text, anchorX: 0, alpha: fa });

  const web = str(p.website, '');
  const barW = w * 0.34;
  const barH = h * 0.06;
  const by = h * 0.85;
  const bar = scene.gfx();
  bar.alpha = fa;
  bar.roundRect(w / 2 - barW / 2, by - barH / 2, barW, barH, barH / 2).fill({ color: 0xffffff, alpha: 0.28 });
  bar.circle(w / 2 + barW / 2 - barH * 0.7, by, barH * 0.2).stroke({ color: 0xffffff, width: 2 * s });
  bar.moveTo(w / 2 + barW / 2 - barH * 0.56, by + barH * 0.14).lineTo(w / 2 + barW / 2 - barH * 0.44, by + barH * 0.26).stroke({ color: 0xffffff, width: 2 * s });
  scene.text({ text: web, x: w / 2 - barW / 2 + barH * 0.6, y: by, size: h * 0.026, weight: '400', font: pal.font, color: pal.text, anchorX: 0, alpha: fa });
}
