import type { Container } from 'pixi.js';
import { measureTextWidth, toHex, type ImmediateScene } from '@/engine/renderer/immediateScene';
import { createSceneRenderer, type SceneEnv } from '@/engine/renderer/sceneRenderer';
import { computeTimeline } from '@/engine/timeline/timeline';
import type { FxLayerSpec } from '@/engine/fx';
import type { Project, RendererContext, TemplateRenderer } from '@/engine/types';
import { applyEasing, type EasingName } from '@/lib/easing';
import { clamp, hashString, lerp } from '@/lib/math';

const ease = (n: EasingName, v: number) => applyEasing(clamp(v, 0, 1), n);
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const str = (v: unknown, d: string) => (typeof v === 'string' ? v : d);
const rand = (seed: string, i: number) => ((hashString(`${seed}:${i}`) >>> 0) % 10007) / 10007;

interface Pal {
  accent: string;
  text: string;
  bg: number;
  font: string;
  serif: string;
}
const palette = (g: Record<string, unknown>): Pal => ({
  accent: str(g.accentColor, '#E86F12'),
  text: str(g.textColor, '#FFFFFF'),
  bg: toHex(str(g.bgColor, '#07090D')),
  font: str(g.fontFamily, 'Montserrat'),
  serif: str(g.serifFont, 'Playfair Display'),
});

/** Giờ bắt đầu của section trên timeline toàn cục (cache theo mảng section) để khói trôi liên tục giữa các thẻ. */
const startCache = new WeakMap<Project['sections'], Map<string, number>>();
function globalStart(project: Project, sectionId: string): number {
  let m = startCache.get(project.sections);
  if (!m) {
    m = new Map(computeTimeline(project.sections).entries.map((e) => [e.section.id, e.startTime]));
    startCache.set(project.sections, m);
  }
  return m.get(sectionId) ?? 0;
}

type Weight = '400' | '600' | '700' | '900';

/** Một dòng chữ lộ ra từ dưới lên sau mặt nạ (kiểu "mask slide up"). */
function maskLine(
  scene: ImmediateScene,
  o: { text: string; x: number; y: number; size: number; weight: Weight; font: string; color: string; p: number; anchorX?: number; shadow?: boolean; parent?: Container },
): void {
  if (!o.text || o.p <= 0.001) return;
  const width = measureTextWidth(o.text, o.font, o.weight, o.size);
  const ax = o.anchorX ?? 0;
  const holder = scene.box(o.parent);
  const left = o.x - width * ax;
  scene.maskRect(holder, left - o.size * 0.4, o.y - o.size * 0.75, width + o.size * 0.8, o.size * 1.5, 0, o.parent);
  scene.text({
    text: o.text,
    x: o.x,
    y: o.y + (1 - o.p) * o.size * 0.9,
    size: o.size,
    weight: o.weight,
    font: o.font,
    color: o.color,
    anchorX: ax,
    anchorY: 0.5,
    shadow: o.shadow,
    alpha: clamp(o.p * 1.5, 0, 1),
    parent: holder,
  });
}

/** Chữ từng ký tự với độ mờ riêng (random fade) — dùng cho đổi chữ CTA & outro. */
function charText(
  scene: ImmediateScene,
  o: { text: string; cx: number; y: number; size: number; weight: Weight; font: string; color: string; tracking?: number; alphaOf: (i: number) => number; shadow?: boolean },
): void {
  const chars = Array.from(o.text.normalize('NFC'));
  const tr = o.tracking ?? 0;
  const widths = chars.map((c) => measureTextWidth(c, o.font, o.weight, o.size) + tr);
  const total = widths.reduce((a, b) => a + b, 0) - tr;
  let x = o.cx - total / 2;
  chars.forEach((c, i) => {
    const a = o.alphaOf(i);
    if (a > 0.003 && c.trim()) {
      scene.text({ text: c, x, y: o.y, size: o.size, weight: o.weight, font: o.font, color: o.color, anchorX: 0, anchorY: 0.5, alpha: a, shadow: o.shadow });
    }
    x += widths[i]!;
  });
}


function drawSmoke(scene: ImmediateScene, env: SceneEnv, pal: Pal, tint: number, strength: number): void {
  const { w, h } = env;
  const T = globalStart(env.project, env.section.id) + env.t;
  scene.gfx().rect(0, 0, w, h).fill(pal.bg);
  const g = scene.gfx();
  for (let i = 0; i < 7; i += 1) {
    const cx = w * (0.5 + 0.38 * Math.sin(T * 0.17 + i * 1.7));
    const cy = h * (0.5 + 0.28 * Math.cos(T * 0.12 + i * 2.3));
    const r = h * (0.42 + 0.14 * Math.sin(T * 0.21 + i));
    for (let k = 0; k < 4; k += 1) g.circle(cx, cy, r * (1 - k * 0.2)).fill({ color: tint, alpha: (strength * 0.09) / (1 + k * 0.2) });
  }
  // quầng sáng trắng-xanh sau chữ
  const glow = scene.gfx();
  for (let k = 0; k < 5; k += 1) glow.circle(w / 2, h * 0.53, h * (0.34 - k * 0.055)).fill({ color: 0xaee3f2, alpha: 0.018 * strength * 3 });
}

export function createMpcTeaserRenderer(ctx: RendererContext): TemplateRenderer {
  return createSceneRenderer(ctx, (scene, env) => {
    const pal = palette(env.g);
    let fx: FxLayerSpec[] = [];
    switch (env.section.typeId) {
      case 'mpc_flash':
        drawFlash(scene, env, pal);
        break;
      case 'mpc_smoke':
        drawSmokeCard(scene, env, pal);
        break;
      case 'mpc_hold':
        env.media('media', undefined, { zoom: 1 + (num(env.p.zoomPct, 4) / 100) * env.progress });
        break;
      case 'mpc_glide':
        fx = drawGlide(scene, env);
        break;
      case 'mpc_twotone':
        drawTwoTone(scene, env, pal);
        break;
      case 'mpc_columns':
        drawColumns(scene, env, pal);
        break;
      case 'mpc_split3':
        drawSplit3(scene, env, pal);
        break;
      case 'mpc_cta':
        drawCta(scene, env, pal);
        break;
      case 'mpc_outro':
        drawOutro(scene, env, pal);
        break;
      default:
        break;
    }
    return fx;
  });
}

function drawFlash(scene: ImmediateScene, env: SceneEnv, pal: Pal): void {
  const { w, h, t, s } = env;
  scene.gfx().rect(0, 0, w, h).fill(0x0c0f16);
  env.media('bg', undefined, { zoom: 1 + 0.03 * env.progress });
  scene.gfx().rect(0, 0, w, h).fill({ color: 0x000000, alpha: lerp(0.55, 0.35, env.progress) });
  const k = ease('easeOutCubic', (t - 0.1) / 0.3);
  const lw = w * 0.1 * lerp(1.25, 1, k);
  const lh = h * 0.18 * lerp(1.25, 1, k);
  const cx = w / 2;
  const cy = h * 0.46;
  if (env.hasMedia('logo')) {
    env.media('logo', { x: cx - lw / 2, y: cy - lh / 2, w: lw, h: lh }, { contain: true, alpha: k, clip: false });
  } else {
    scene.text({ text: 'MP', x: cx, y: cy, size: lh * 0.7, weight: '900', font: pal.font, color: pal.accent, scale: lerp(1.25, 1, k), alpha: k, shadow: true });
  }
  const name = str(env.p.clubName, '');
  charText(scene, {
    text: name,
    cx: w / 2,
    y: h * 0.62,
    size: h * 0.028,
    weight: '700',
    font: pal.font,
    color: pal.text,
    tracking: 3 * s,
    alphaOf: (i) => clamp((t - 0.2 - rand(env.section.id, i) * 0.2) / 0.1, 0, 1) * (1 - ease('easeInCubic', (t - (env.dur - 0.15)) / 0.15)),
  });
  const fl = num(env.p.flashSec, 0.3);
  const a = 1 - ease('easeOutCubic', t / fl);
  if (a > 0.003) scene.gfx().rect(0, 0, w, h).fill({ color: 0xe6e6e6, alpha: a });
}

function drawSmokeCard(scene: ImmediateScene, env: SceneEnv, pal: Pal): void {
  const { w, h, t, p, dur } = env;
  drawSmoke(scene, env, pal, toHex(str(p.tint, "#1E3A4C")), num(p.smoke, 0.35) * 2.2);
  const size = h * (num(p.sizePct, 7) / 100);
  const text = str(p.phrase, '');
  const k = ease('easeOutCubic', t / 0.2);
  const drift = lerp(0.98, 1.04, env.progress);
  if (str(p.reveal, 'pop') === 'ltr') {
    const width = measureTextWidth(text, pal.font, '600', size);
    const holder = scene.box();
    scene.maskRect(holder, w / 2 - width / 2 - size, h * 0.53 - size, (width + size * 2) * ease('easeOutCubic', t / 0.35), size * 2);
    scene.text({ text, x: w / 2, y: h * 0.53, size, weight: '600', font: pal.font, color: pal.text, scale: drift, shadow: true, parent: holder });
  } else {
    scene.text({ text, x: w / 2, y: h * 0.53, size, weight: '600', font: pal.font, color: pal.text, scale: lerp(0.96, 1, k) * drift, alpha: k, shadow: true });
  }
  void dur;
}

/** Tường 3×3: camera lùi ra → lia sang ô đích → lao vào 300%. */
function drawGlide(scene: ImmediateScene, env: SceneEnv): FxLayerSpec[] {
  const { w, h, p, progress, dur } = env;
  const cell = (n: number) => {
    const i = clamp(Math.round(n) - 1, 0, 8);
    return { cx: ((i % 3) + 0.5) * (w / 3), cy: (Math.floor(i / 3) + 0.5) * (h / 3) };
  };
  const a = cell(num(p.fromCell, 5));
  const b = cell(num(p.toCell, 5));
  const out = ease('easeInOutCubic', progress / 0.35);
  const inn = ease('easeInOutExpo', (progress - 0.62) / 0.38);
  const sc = progress < 0.5 ? lerp(3, 1, out) : lerp(1, 3, inn);
  const pan = ease('easeInOutCubic', (progress - 0.2) / 0.6);
  const cx = lerp(a.cx, b.cx, pan);
  const cy = lerp(a.cy, b.cy, pan);

  const world = scene.box();
  world.scale.set(sc);
  world.position.set(w / 2 - cx * sc, h / 2 - cy * sc);
  for (let i = 0; i < 9; i += 1) {
    const box = { x: (i % 3) * (w / 3), y: Math.floor(i / 3) * (h / 3), w: w / 3, h: h / 3 };
    env.media(`g${i + 1}`, box, { parent: world, clip: true });
  }

  const blur = num(p.blurPx, 20);
  if (blur <= 0) return [];
  const ang = (Math.atan2(b.cy - a.cy, b.cx - a.cx) * 180) / Math.PI;
  const moving = Math.abs(b.cx - a.cx) + Math.abs(b.cy - a.cy) > 1;
  const specs: FxLayerSpec[] = [
    { kind: 'radialZoomBlur', params: { strengthPx: blur * 1.2, envelope: { startSec: 0, attackSec: dur * 0.08, holdSec: dur * 0.1, releaseSec: dur * 0.2 } } },
    { kind: 'radialZoomBlur', params: { strengthPx: blur * 1.4, envelope: { startSec: dur * 0.66, attackSec: dur * 0.1, holdSec: dur * 0.1, releaseSec: dur * 0.14 } } },
  ];
  if (moving) specs.push({ kind: 'directionalBlur', params: { strengthPx: blur, angleDeg: ang, envelope: { startSec: dur * 0.25, attackSec: dur * 0.12, holdSec: dur * 0.12, releaseSec: dur * 0.2 } } });
  return specs;
}

function drawTwoTone(scene: ImmediateScene, env: SceneEnv, pal: Pal): void {
  const { w, h, t, p, s } = env;
  env.media('media', undefined, { zoom: 1 + (num(p.zoomPct, 4) / 100) * env.progress });
  const dk = num(p.darken, 0.22);
  if (dk > 0) scene.gfx().rect(0, 0, w, h).fill({ color: 0x000000, alpha: dk });

  const align = str(p.align, 'bottomLeft');
  const topSize = h * (num(p.topPct, 7.2) / 100);
  const accSize = h * (num(p.accentPct, 9.5) / 100);
  const indent = w * (num(p.indentPct, 16) / 100);
  const top = str(p.topLine, '');
  const acc = str(p.accentLine, '');
  const p1 = ease('easeOutCubic', (t - 0.1) / 0.35);
  const p2 = ease('easeOutCubic', (t - 0.28) / 0.35);
  if (align === 'center') {
    maskLine(scene, { text: top, x: w / 2, y: h * 0.43, size: topSize, weight: '600', font: pal.font, color: pal.text, p: p1, anchorX: 0.5, shadow: true });
    maskLine(scene, { text: acc, x: w / 2, y: h * 0.56, size: accSize, weight: '900', font: pal.font, color: pal.accent, p: p2, anchorX: 0.5, shadow: true });
  } else {
    const x = align === 'midLeft' ? w * 0.28 : w * 0.06;
    const y1 = align === 'midLeft' ? h * 0.44 : h * 0.71;
    const y2 = align === 'midLeft' ? h * 0.58 : h * 0.85;
    maskLine(scene, { text: top, x, y: y1, size: topSize, weight: '600', font: pal.font, color: pal.text, p: p1, shadow: true });
    maskLine(scene, { text: acc, x: align === 'midLeft' ? x : x + indent, y: y2, size: accSize, weight: '900', font: pal.font, color: pal.accent, p: p2, shadow: true });
  }

  if (p.showNameplate === true) {
    const k = ease('easeOutCubic', (t - 0.45) / 0.3);
    if (k > 0.01) {
      const bx = w * 0.61;
      const by = h * 0.58;
      const bw = w * 0.27;
      const bh = h * 0.08;
      const g = scene.gfx();
      g.rect(bx, by, bw * k, bh).fill({ color: 0x000000, alpha: 0.45 });
      g.rect(bx, by, bw * k, bh).stroke({ color: toHex(pal.accent), width: 3 * s });
      scene.text({ text: str(p.nameplate, ''), x: bx + bw / 2, y: by + bh / 2, size: bh * 0.34, weight: '600', font: pal.font, color: pal.text, alpha: clamp((k - 0.6) / 0.4, 0, 1) });
    }
  }
}

function drawColumns(scene: ImmediateScene, env: SceneEnv, pal: Pal): void {
  const { w, h, t, p } = env;
  scene.gfx().rect(0, 0, w, h).fill(0x10131a);
  const cw = w / 6;
  const imgH = h * 0.62;
  const speed = num(p.speed, 0.1);
  const filled = Array.from({ length: 12 }, (_, i) => `c${i + 1}`).filter((id) => env.hasMedia(id));
  for (let col = 0; col < 6; col += 1) {
    const dir = col % 2 === 0 ? -1 : 1;
    const strip = imgH * 2;
    const off = (((dir * speed * h * t) % strip) + strip) % strip;
    for (let n = -1; n < Math.ceil(h / imgH) + 1; n += 1) {
      const y = n * imgH + off - imgH;
      const idx = ((n % 2) + 2) % 2;
      const slotId = filled.length > 0 ? filled[(col * 2 + idx) % filled.length]! : `c${col * 2 + idx + 1}`;
      env.media(slotId, { x: col * cw, y, w: cw, h: imgH }, { clip: true, placeholder: ((col + n) & 1 ? 0x232a3a : 0x1a2030) });
    }
  }
  scene.gfx().rect(0, 0, w, h).fill({ color: 0x000000, alpha: 0.18 });
  const k = ease('easeOutCubic', (t - 0.1) / 0.5);
  const sc = lerp(0.82, 1.08, ease('easeOutQuad', t / env.dur));
  const box = scene.box();
  box.position.set(w / 2, h * 0.52);
  box.scale.set(sc);
  box.alpha = k;
  scene.text({ text: str(p.line1, ''), x: 0, y: -h * 0.07, size: h * 0.09, weight: '700', font: pal.font, color: pal.text, shadow: true, parent: box });
  scene.text({ text: str(p.line2, ''), x: 0, y: h * 0.06, size: h * 0.135, weight: '900', font: pal.font, color: pal.accent, shadow: true, parent: box });
}

function drawSplit3(scene: ImmediateScene, env: SceneEnv, pal: Pal): void {
  const { w, h, t, p } = env;
  scene.gfx().rect(0, 0, w, h).fill(pal.bg);
  const labels = [str(p.label1, ''), str(p.label2, ''), str(p.label3, '')];
  for (let i = 0; i < 3; i += 1) {
    const delay = i === 1 ? 0.15 : 0;
    const e = ease('easeOutExpo', (t - delay) / 0.5);
    const y = (i === 1 ? 1 : -1) * (1 - e) * h;
    const cx = (i + 0.5) * (w / 3);
    env.media(`r${i + 1}`, { x: i * (w / 3), y, w: w / 3, h }, { clip: true, zoom: 1 + 0.04 * env.progress });
    const shade = scene.gfx();
    shade.rect(i * (w / 3), y + h * 0.55, w / 3, h * 0.45).fill({ color: 0x000000, alpha: 0.35 });
    maskLine(scene, { text: str(p.prefix, ''), x: cx, y: h * 0.7, size: h * 0.048, weight: '600', font: pal.font, color: pal.text, p: ease('easeOutCubic', (t - 0.25) / 0.25), anchorX: 0.5, shadow: true });
    maskLine(scene, { text: labels[i]!, x: cx, y: h * 0.78, size: Math.min(h * 0.068, (w / 3) * 0.78 / Math.max(5, labels[i]!.length * 0.66)), weight: '900', font: pal.font, color: pal.accent, p: ease('easeOutCubic', (t - 0.4 - i * 0.05) / 0.3), anchorX: 0.5, shadow: true });
  }
}

function drawCta(scene: ImmediateScene, env: SceneEnv, pal: Pal): void {
  const { w, h, t, p, section } = env;
  env.media('media', undefined, { zoom: lerp(1, num(p.zoomTo, 1.09), env.progress) });
  scene.gfx().rect(0, 0, w, h).fill({ color: 0x000000, alpha: 0.22 });
  const m = num(p.morphAt, 0.6);
  const win = 0.3;
  const stage = (top: string, main: string, alphaOf: (key: string, i: number) => number, tag: string) => {
    charText(scene, { text: top, cx: w / 2, y: h * 0.44, size: h * 0.065, weight: '600', font: pal.font, color: pal.accent, shadow: true, alphaOf: (i) => alphaOf(`${tag}t`, i) });
    charText(scene, { text: main, cx: w / 2, y: h * 0.57, size: h * 0.11, weight: '900', font: pal.font, color: pal.text, shadow: true, alphaOf: (i) => alphaOf(`${tag}m`, i) });
  };
  const intro = (key: string, i: number) => clamp((t - 0.05 - rand(section.id + key, i) * 0.2) / 0.1, 0, 1);
  stage(str(p.top1, ''), str(p.main1, ''), (key, i) => intro(key, i) * (1 - clamp((t - m - rand(section.id + key, i + 50) * win) / 0.1, 0, 1)), 'a');
  stage(str(p.top2, ''), str(p.main2, ''), (key, i) => clamp((t - m - 0.08 - rand(section.id + key, i + 99) * win) / 0.1, 0, 1), 'b');
}

function drawOutro(scene: ImmediateScene, env: SceneEnv, pal: Pal): void {
  const { w, h, t, p, section, s } = env;
  const edge = toHex(str(env.g.spaceEdge, '#08121B'));
  const deep = toHex(str(env.g.spaceDeep, '#16364D'));
  const glow = toHex(str(env.g.glow, '#4CE0F5'));
  const cx = w / 2;
  const cy = h * 0.45;

  // nền không gian: rìa tối -> tâm xanh sâu
  const bg = scene.gfx();
  bg.rect(0, 0, w, h).fill(edge);
  const steps = 9;
  for (let i = 0; i < steps; i += 1) {
    const k = i / (steps - 1);
    const r = Math.hypot(w, h) * 0.55 * (1 - k * 0.9);
    const c = lerpColor(edge, deep, ease('easeOutQuad', k));
    bg.circle(cx, cy, r).fill(c);
  }

  // sao bay (warp starfield): vệt kéo dài từ tâm ra rìa
  const count = Math.round(num(p.starCount, 220));
  const speed = num(p.starSpeed, 0.35);
  const stars = scene.gfx();
  const fade = clamp(t / 0.6, 0, 1);
  for (let i = 0; i < count; i += 1) {
    const ang = rand(section.id, i) * Math.PI * 2;
    const phase = rand(section.id, i + 1000);
    const z = 1 - ((phase + t * speed) % 1);
    const zp = Math.min(1, z + 0.035 + speed * 0.02);
    const r = Math.min(3, 0.03 / Math.max(0.02, z)) * h;
    const rp = Math.min(3, 0.03 / Math.max(0.02, zp)) * h;
    if (r < h * 0.04) continue;
    const dx = Math.cos(ang);
    const dy = Math.sin(ang);
    const a = clamp((1 - z) * 1.3, 0, 1) * fade;
    stars
      .moveTo(cx + dx * rp, cy + dy * rp)
      .lineTo(cx + dx * r, cy + dy * r)
      .stroke({ color: i % 4 === 0 ? glow : 0xffffff, width: (0.6 + (1 - z) * 1.8) * s, alpha: a * 0.9 });
  }

  // quầng sáng cyan thở nhẹ phía sau logo (cộng sáng)
  const gl = scene.gfx();
  gl.blendMode = 'add';
  const breathe = 1 + 0.06 * Math.sin(t * 1.6);
  for (let i = 0; i < 7; i += 1) gl.ellipse(cx, cy, w * (0.2 - i * 0.022) * breathe, h * (0.2 - i * 0.022) * breathe).fill({ color: glow, alpha: 0.035 * fade });

  // logo
  const k = ease('easeOutCubic', t / 0.4);
  const lw = w * 0.36 * lerp(0.92, 1, k);
  const lh = h * 0.25 * lerp(0.92, 1, k);
  if (env.hasMedia('logo')) {
    env.media('logo', { x: cx - lw / 2, y: cy - lh / 2, w: lw, h: lh }, { contain: true, alpha: k, clip: false });
  } else {
    str(p.fallbackLogo, '').split('\n').forEach((ln, i, arr) => {
      scene.text({ text: ln, x: cx, y: cy + (i - (arr.length - 1) / 2) * h * 0.1, size: h * 0.09, weight: '900', font: pal.font, color: toHexString(glow), alpha: k, shadow: true });
    });
  }

  // chữ hiện ngẫu nhiên từng ký tự
  const reveal = (start: number) => (key: string) => (i: number) => clamp((t - start - rand(section.id + key, i) * 0.3) / 0.12, 0, 1);
  charText(scene, { text: str(p.subtitle, ''), cx, y: h * 0.25, size: h * 0.036, weight: '400', font: pal.font, color: '#E6F4F9', tracking: h * 0.036 * 0.3, alphaOf: reveal(0.2)('sub') });

  // ngày: số lớn + tháng nhỏ nâng lên
  const big = h * 0.065;
  const small = h * 0.025;
  const parts: { text: string; size: number; up: boolean }[] = [
    { text: str(p.dayFrom, ''), size: big, up: false },
    { text: str(p.monthFrom, ''), size: small, up: true },
    { text: ' – ', size: big * 0.8, up: false },
    { text: str(p.dayTo, ''), size: big, up: false },
    { text: str(p.monthTo, ''), size: small, up: true },
  ];
  const widths = parts.map((q) => measureTextWidth(q.text, pal.serif, '400', q.size) + (q.up ? small * 0.3 : big * 0.08));
  let x = cx - widths.reduce((a, b) => a + b, 0) / 2;
  const dateY = h * 0.66;
  parts.forEach((q, i) => {
    Array.from(q.text).forEach((chTxt, ci) => {
      const cw = measureTextWidth(chTxt, pal.serif, '400', q.size);
      const a = reveal(0.6)(`d${i}`)(ci);
      if (a > 0.003 && chTxt.trim()) scene.text({ text: chTxt, x, y: q.up ? dateY - big * 0.32 : dateY, size: q.size, weight: '400', font: pal.serif, color: '#FFFFFF', anchorX: 0, alpha: a });
      x += cw;
    });
    x += widths[i]! - measureTextWidth(q.text, pal.serif, '400', q.size);
  });

  const fa = ease('easeOutCubic', (t - 0.9) / 0.3);
  const rise = (1 - fa) * h * 0.02;
  scene.text({ text: str(p.website, ''), x: cx, y: h * 0.765 + rise, size: h * 0.021, weight: '400', font: pal.font, color: '#CFE6F0', alpha: fa });
  scene.text({ text: str(p.fanpage, ''), x: cx, y: h * 0.81 + rise, size: h * 0.021, weight: '400', font: pal.font, color: '#CFE6F0', alpha: fa });
}

function lerpColor(a: number, b: number, k: number): number {
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  return (Math.round(lerp(ar, br, k)) << 16) | (Math.round(lerp(ag, bg, k)) << 8) | Math.round(lerp(ab, bb, k));
}
function toHexString(n: number): string {
  return `#${n.toString(16).padStart(6, '0')}`;
}
