import type { Container } from 'pixi.js';
import type { FxLayerSpec } from '@/engine/fx';
import { fitFontSize, measureTextWidth, toHex, type ImmediateScene } from '@/engine/renderer/immediateScene';
import { createSceneRenderer, type SceneEnv } from '@/engine/renderer/sceneRenderer';
import type { RendererContext, TemplateRenderer } from '@/engine/types';
import { applyEasing, type EasingName } from '@/lib/easing';
import { clamp, lerp, mulberry32 } from '@/lib/math';

const ease = (name: EasingName, v: number) => applyEasing(clamp(v, 0, 1), name);
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const str = (v: unknown, d: string) => (typeof v === 'string' && v.length > 0 ? v : d);

/** Bảng màu chuẩn SMPTE: 7 sọc trên, dải đảo màu, dải đáy. */
function drawSmpte(scene: ImmediateScene, parent: Container, x: number, y: number, w: number, h: number): void {
  const g = scene.gfx(parent);
  const top = [0xc0c0c0, 0xc0c000, 0x00c0c0, 0x00c000, 0xc000c0, 0xc00000, 0x0000c0];
  const bw = w / top.length;
  top.forEach((c, i) => g.rect(x + i * bw, y, bw + 0.5, h * 0.72).fill(c));
  const mid = [0x0000c0, 0x131313, 0xc000c0, 0x131313, 0x00c0c0, 0x131313, 0xc0c0c0];
  mid.forEach((c, i) => g.rect(x + i * bw, y + h * 0.72, bw + 0.5, h * 0.08).fill(c));
  [0x00214c, 0xffffff, 0x32006a, 0x131313].forEach((c, i) =>
    g.rect(x + i * w * 0.25, y + h * 0.8, w * 0.25 + 0.5, h * 0.2).fill(c),
  );
}

function drawEdgeBloom(scene: ImmediateScene, w: number, h: number, amount: number): void {
  if (amount <= 0.01) return;
  const g = scene.gfx();
  g.blendMode = 'screen';
  const steps = 10;
  for (let i = 0; i < steps; i += 1) {
    const inset = (i / steps) * Math.min(w, h) * 0.22;
    const a = amount * 0.2 * (1 - i / steps) ** 2;
    g.rect(inset, inset, w - inset * 2, h - inset * 2).stroke({ color: 0xffffff, width: Math.min(w, h) * 0.022, alpha: a });
  }
}

function mix(a: number, b: number, t: number): number {
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  return (Math.round(lerp(ar, br, t)) << 16) | (Math.round(lerp(ag, bg, t)) << 8) | Math.round(lerp(ab, bb, t));
}

export function createStompOpenerRenderer(ctx: RendererContext): TemplateRenderer {
  return createSceneRenderer(
    ctx,
    (scene, env) => {
      const { g, p, w, h, t, dur, progress } = env;
      const fx: FxLayerSpec[] = [];
      const font = str(g.displayFont, 'Montserrat');
      const color = str(g.textColor, '#FFFFFF');
      const blur = num(g.blurStrength, 1);
      const kb = num(g.kenBurns, 0.06);

      scene.gfx().rect(0, 0, w, h).fill(0x0b0d12);

      switch (env.section.typeId) {
        case 'wide_card':
          drawWideCard(scene, env, fx, { font, color, blur, kb });
          break;
        case 'grid_3x3':
          drawGrid(scene, env, fx, { font, color, blur });
          break;
        case 'impact_word':
          drawImpact(scene, env, fx, { font, color, blur, kb });
          break;
        case 'whip_pan':
          drawWhip(scene, env, fx, blur);
          break;
        case 'quad_2x2':
          drawQuad(scene, env);
          break;
        case 'outline_flicker':
          drawFlicker(scene, env, { font, color });
          break;
        case 'logo_outro':
          drawLogoOutro(scene, env, { font });
          break;
        default:
          break;
      }
      void p;
      void dur;
      void progress;
      return fx;
    },
    {
      baseFx: (env) =>
        env.section.typeId === 'logo_outro'
          ? []
          : [{ kind: 'vignetteGrain', params: { vignette: num(env.g.vignette, 0.18), grain: 0 } }],
    },
  );
}

interface Style {
  font: string;
  color: string;
  blur: number;
  kb: number;
}

function drawWideCard(
  scene: ImmediateScene,
  env: SceneEnv,
  fx: FxLayerSpec[],
  st: Pick<Style, 'font' | 'color' | 'blur' | 'kb'>,
): void {
  const { p, w, h, t, dur, progress } = env;
  const switchAt = num(p.switchAt, 0);
  const hasSecond = switchAt > 0 && env.hasMedia('media2');
  const second = hasSecond && t >= switchAt;
  const localT = second ? t - switchAt : t;

  let zoom = 1 + st.kb * progress;
  let offY = 0;
  const entry = str(p.entry, 'zoom');
  if (entry === 'zoom') zoom *= lerp(1.12, 1, ease('easeOutCubic', localT / 0.35));
  if (entry === 'scrollUp') {
    const e = ease('easeOutCubic', localT / 0.5);
    offY = lerp(h * 0.12, 0, e);
    zoom *= lerp(1.08, 1, e);
  }
  if (hasSecond) {
    fx.push({
      kind: 'directionalBlur',
      params: {
        strengthPx: 40 * st.blur,
        angleDeg: 90,
        envelope: { startSec: switchAt - 0.1, attackSec: 0.1, holdSec: 0.05, releaseSec: 0.3 },
      },
    });
  }
  env.media(second ? 'media2' : 'media', undefined, { zoom, offsetY: offY });

  const darken = num(p.darken, 0.2);
  if (darken > 0) scene.gfx().rect(0, 0, w, h).fill({ color: 0x000000, alpha: darken });

  const title = str(p.title, '').toUpperCase();
  const subtitle = str(p.subtitle, '').toUpperCase();
  const posY = h * num(p.posY, 0.49);
  const trackEm = lerp(num(p.trackStartEm, 1.5), num(p.trackEndEm, 1), ease('easeOutCubic', t / 0.8));
  const size = fitFontSize(title, st.font, '500', h * (num(p.sizePct, 4.8) / 100), trackEm, w * 0.92);
  const tracking = size * trackEm;
  const fadeOut = p.textFadeOut !== false ? 1 - ease('easeInOutCubic', (t - (dur - 0.35)) / 0.3) : 1;
  const pop = lerp(1.12, 1, ease('easeOutCubic', t / 0.5));

  scene.text({ text: title, x: w / 2 + tracking / 2, y: posY, size, tracking, weight: '500', font: st.font, color: st.color, alpha: fadeOut, scale: pop, shadow: true });
  if (subtitle) {
    const subSize = size * 0.46;
    const subTrack = subSize * 0.9;
    const a = ease('easeOutCubic', (t - 0.35) / 0.4) * fadeOut;
    scene.text({ text: subtitle, x: w / 2 + subTrack / 2, y: posY + size * 1.7, size: subSize, tracking: subTrack, weight: '500', font: st.font, color: st.color, alpha: a, shadow: true });
  }
}

function drawGrid(
  scene: ImmediateScene,
  env: SceneEnv,
  fx: FxLayerSpec[],
  st: Pick<Style, 'font' | 'color' | 'blur'>,
): void {
  const { p, w, h, t, dur } = env;
  const cw = w / 3;
  const ch = h / 3;
  const gridBox = scene.box();
  gridBox.pivot.set(w / 2, h / 2);
  gridBox.position.set(w / 2, h / 2);

  const zoomOn = p.zoomInto !== false;
  const zStart = dur * num(p.zoomAtPct, 0.55);
  const zDur = Math.max(0.2, Math.min(0.55, dur - zStart));
  const zp = zoomOn ? ease('easeInOutExpo', (t - zStart) / zDur) : 0;
  gridBox.scale.set(lerp(1, 3, zp));

  if (p.whipIn === true && t < 0.45) {
    gridBox.position.x += lerp(w * 0.65, 0, ease('easeOutExpo', t / 0.45));
    fx.push({
      kind: 'directionalBlur',
      params: { strengthPx: 34 * st.blur, angleDeg: 0, envelope: { attackSec: 0.05, holdSec: 0.15, releaseSec: 0.3 } },
    });
  }

  const slideTotal = num(p.slideAmount, 0.18) * h * 3 * ease('easeInOutCubic', t / Math.max(0.4, zoomOn ? zStart : dur));
  const smpteIdx = str(p.smpteCell, 'off') === 'off' ? -1 : Number(p.smpteCell) - 1;
  const sign = [1, -1, 1];

  for (let col = 0; col < 3; col += 1) {
    const total = slideTotal * sign[col]! * (zp > 0 ? 1 - zp : 1);
    const wraps = Math.floor(total / ch);
    const dy = total - wraps * ch;
    for (let r = -1; r <= 3; r += 1) {
      const row = (((r - wraps) % 3) + 3) % 3;
      const idx = row * 3 + col;
      const y = r * ch + dy;
      if (y > h + 2 || y + ch < -2) continue;
      const box = { x: col * cw, y, w: cw, h: ch };
      if (idx === smpteIdx) {
        const holder = scene.box(gridBox);
        scene.maskRect(holder, box.x, box.y, box.w, box.h, 0, gridBox);
        drawSmpte(scene, holder, box.x, box.y, box.w, box.h);
      } else {
        env.media(`g${idx + 1}`, box, { zoom: 1.06, parent: gridBox });
      }
    }
  }

  if (zoomOn && zp > 0) {
    fx.push({
      kind: 'radialZoomBlur',
      params: {
        strengthPx: 60 * st.blur,
        envelope: { startSec: zStart, attackSec: zDur * 0.5, holdSec: 0, releaseSec: zDur * 0.5 },
      },
    });
  }

  const bold = str(p.boldTitle, '').toUpperCase();
  const light = str(p.lightTitle, '').toUpperCase();
  if (bold || light) {
    const size = h * (num(p.titleSizePct, 11) / 100);
    const wb = measureTextWidth(bold, st.font, '900', size);
    const wl = measureTextWidth(light, st.font, '400', size);
    const gap = bold && light ? size * 0.28 : 0;
    const total = wb + gap + wl;
    const x0 = w / 2 - total / 2;
    const pop = lerp(0.9, 1, ease('easeOutBack', (t - 0.25) / 0.35));
    const alpha = ease('easeOutCubic', (t - 0.2) / 0.25) * (1 - ease('linear', (t - zStart + 0.1) / 0.3));
    const common = { y: h / 2, size, font: st.font, color: st.color, alpha, shadow: true, anchorX: 0, scale: pop } as const;
    // Co giãn quanh tâm cả cụm bằng cách dịch tương ứng
    const shift = (x: number) => w / 2 + (x - w / 2) * pop;
    if (bold) scene.text({ ...common, text: bold, x: shift(x0), weight: '900' });
    if (light) scene.text({ ...common, text: light, x: shift(x0 + wb + gap), weight: '400' });
  }
}

function drawImpact(
  scene: ImmediateScene,
  env: SceneEnv,
  fx: FxLayerSpec[],
  st: Style,
): void {
  const { p, w, h, t, dur, progress } = env;
  const punch = ease('easeOutCubic', t / 0.18);
  const zoom = lerp(1 + num(p.punch, 0.12), 1.02, punch) + progress * st.kb * 0.5;
  env.media('media', undefined, { zoom });
  drawEdgeBloom(scene, w, h, num(p.bloom, 0) * Math.sin(clamp(progress, 0, 1) * Math.PI));

  const word = str(p.word, '').toUpperCase();
  if (word) {
    const base = fitFontSize(word, st.font, '900', h * (num(p.sizePct, 11.5) / 100), 0.02, w * 0.88);
    const chars = [...word];
    const n = chars.length;
    const pop = lerp(0.85, 1, ease('easeOutBack', t / 0.16));
    const scatterT = dur * num(p.scatterAtPct, 0.55);

    if (p.scatter === true && n > 1) {
      const widths = chars.map((c) => measureTextWidth(c, st.font, '900', base));
      const total = widths.reduce((a, b) => a + b, 0);
      let cursor = w / 2 - total / 2;
      chars.forEach((ch, i) => {
        const cx = cursor + widths[i]! / 2;
        cursor += widths[i]!;
        const cp = t >= scatterT ? ease('easeInOutExpo', (t - scatterT - i * 0.04) / 0.55) : 0;
        const mid = (n - 1) / 2;
        scene.text({
          text: ch,
          x: w / 2 + (cx - w / 2) * pop + (i - mid) * base * 1.05 * cp,
          y: h / 2 + (i - mid) * base * 1.4 * cp,
          size: base,
          weight: '900',
          font: st.font,
          color: st.color,
          scale: pop * lerp(1, 2.25, cp),
          shadow: true,
        });
      });
      if (t >= scatterT) {
        fx.push({
          kind: 'directionalBlur',
          params: {
            strengthPx: 28 * st.blur,
            angleDeg: 90,
            envelope: { startSec: scatterT + 0.2, attackSec: 0.15, holdSec: 0.1, releaseSec: 0.3 },
          },
        });
      }
    } else {
      scene.text({ text: word, x: w / 2, y: h / 2, size: base, tracking: base * 0.02, weight: '900', font: st.font, color: st.color, scale: pop, shadow: true });
    }
  }

  const caption = str(p.caption, '').toUpperCase();
  if (caption) {
    const size = fitFontSize(caption, st.font, '500', h * 0.035, 0.9, w * 0.9);
    const tracking = size * 0.9;
    const a = ease('easeOutCubic', (t - 0.3) / 0.4);
    scene.text({ text: caption, x: w / 2 + tracking / 2, y: h * 0.5 + h * 0.13, size, tracking, weight: '500', font: st.font, color: st.color, alpha: a, shadow: true });
  }

  if (p.mirrorOut === true) {
    const start = Math.max(0.2, dur - 0.8);
    fx.push({
      kind: 'mirrorTile',
      params: { scale: 0.42, envelope: { startSec: start, attackSec: 0.8, holdSec: 5, releaseSec: 0 } },
    });
    fx.push({
      kind: 'radialZoomBlur',
      params: { strengthPx: 46 * st.blur, envelope: { startSec: start, attackSec: 0.4, holdSec: 0.2, releaseSec: 0.2 } },
    });
  }
}

function drawWhip(scene: ImmediateScene, env: SceneEnv, fx: FxLayerSpec[], blur: number): void {
  const { p, w, h, t, dur } = env;
  const whipAt = dur * num(p.whipAtPct, 0.5);
  const axisX = str(p.axis, 'x') === 'x';
  const dist = (axisX ? w : h) * 0.14;
  const pre = t < whipAt;
  const move = pre
    ? -dist * ease('easeInExpo', (t - (whipAt - 0.25)) / 0.25)
    : dist * (1 - ease('easeOutExpo', (t - whipAt) / 0.55));
  env.media(pre ? 'a' : 'b', undefined, {
    zoom: 1.18,
    offsetX: axisX ? move : 0,
    offsetY: axisX ? 0 : move,
  });
  fx.push({
    kind: 'directionalBlur',
    params: {
      strengthPx: num(p.blurPx, 24) * blur,
      angleDeg: axisX ? 0 : 90,
      envelope: { startSec: whipAt - 0.2, attackSec: 0.2, holdSec: 0.05, releaseSec: 0.4 },
    },
  });
}

function drawQuad(scene: ImmediateScene, env: SceneEnv): void {
  const { p, w, h, progress } = env;
  const gap = num(p.gapPx, 0) * env.s;
  const zoom = 1 + num(p.zoomAmount, 0.09) * progress;
  const bw = (w - gap) / 2;
  const bh = (h - gap) / 2;
  const cells: [string, number, number, number, number][] = [
    ['tl', 0, 0, 1, -1],
    ['tr', bw + gap, 0, -1, -1],
    ['bl', 0, bh + gap, 1, 1],
    ['br', bw + gap, bh + gap, -1, 1],
  ];
  for (const [slot, x, y, dx, dy] of cells) {
    env.media(slot, { x, y, w: bw, h: bh }, { zoom, offsetX: dx * progress * w * 0.01, offsetY: dy * progress * h * 0.01 });
  }
}

function drawFlicker(scene: ImmediateScene, env: SceneEnv, st: { font: string; color: string }): void {
  const { p, w, h, t, dur } = env;
  const swap = t >= dur * num(p.swapFullAtPct, 0.5);
  const zoom = 1 + 0.06 * env.progress;
  if (swap && env.hasMedia('c')) {
    env.media('c', undefined, { zoom });
  } else {
    env.media('a', { x: 0, y: 0, w, h: h / 2 }, { zoom });
    env.media('b', { x: 0, y: h / 2, w, h: h / 2 }, { zoom });
  }
  scene.gfx().rect(0, 0, w, h).fill({ color: 0x000000, alpha: 0.12 });

  const word = str(p.word, '').toUpperCase();
  if (!word) return;
  const size = fitFontSize(word, st.font, '900', h * (num(p.sizePct, 13) / 100), 0.05, w * 0.9);
  const chars = [...word];
  const widths = chars.map((c) => measureTextWidth(c, st.font, '900', size));
  const gap = size * 0.05;
  const total = widths.reduce((a, b) => a + b, 0) + gap * (chars.length - 1);
  const step = Math.floor((t + 1e-6) * num(p.flickerHz, 6));
  let cursor = w / 2 - total / 2;
  chars.forEach((ch, i) => {
    const cx = cursor + widths[i]! / 2;
    cursor += widths[i]! + gap;
    const rnd = mulberry32((step + 1) * 7919 + i * 104729 + env.seed)();
    const solid = rnd < num(p.solidChance, 0.4);
    scene.text({
      text: ch,
      x: cx,
      y: h / 2,
      size,
      weight: '900',
      font: st.font,
      color: st.color,
      shadow: true,
      outline: solid ? undefined : { color: st.color, width: num(p.strokePx, 2.5) * env.s },
    });
  });
}

function drawLogoOutro(scene: ImmediateScene, env: SceneEnv, st: { font: string }): void {
  const { g, p, w, h, t } = env;
  const center = toHex(str(g.outroCenterColor, '#1A153A'));
  const edge = toHex(str(g.outroEdgeColor, '#0D0B1F'));
  const bg = scene.gfx();
  bg.rect(0, 0, w, h).fill(edge);
  const steps = 36;
  const R = Math.hypot(w, h) * 0.5;
  for (let i = 0; i < steps; i += 1) {
    const k = (i + 1) / steps;
    bg.circle(w / 2, h / 2, R * (1 - i / steps) * 0.82).fill(mix(edge, center, k ** 1.4));
  }

  const entry = ease('easeOutExpo', t / 0.5);
  const drift = lerp(1, 0.94, ease('linear', (t - 0.5) / 3.5));
  const fadeAt = num(p.fadeOutAt, 3.4);
  const alpha = 1 - ease('easeInOutCubic', (t - fadeAt) / 1.4);

  const group = scene.box();
  group.pivot.set(w / 2, h / 2);
  group.position.set(w / 2, h / 2);
  group.scale.set(lerp(1.25, 1, entry) * drift);
  group.alpha = alpha * ease('easeOutCubic', t / 0.25);

  const size = h * (num(p.logoSizePct, 22) / 100);
  const box = { x: w / 2 - size / 2, y: h * 0.44 - size / 2, w: size, h: size };
  if (env.hasMedia('logo')) {
    env.media('logo', box, { contain: true, clip: false, parent: group, placeholder: 0x00000000 });
  } else {
    const mark = scene.gfx(group);
    mark.roundRect(box.x, box.y, box.w, box.h, size * 0.18).fill(toHex(str(g.accentColor, '#F26419')));
    scene.text({ text: 'M/P', x: w / 2, y: h * 0.44, size: size * 0.38, weight: '900', font: st.font, color: '#FFFFFF', parent: group });
  }

  const tagline = str(p.tagline, '').toUpperCase();
  if (tagline) {
    const ts = fitFontSize(tagline, st.font, '500', h * 0.02, 0.4, w * 0.8);
    const tr = ts * 0.4;
    scene.text({ text: tagline, x: w / 2 + tr / 2, y: h * 0.44 + size * 0.7, size: ts, tracking: tr, weight: '500', font: st.font, color: '#E5E7EB', parent: group });
  }
}
