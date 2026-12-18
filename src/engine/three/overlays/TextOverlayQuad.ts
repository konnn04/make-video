import * as THREE from 'three';
import { fitText, type FitTextStyle } from '@/engine/renderer/fitText';
import { resolveFontFamily } from '@/lib/fonts';
import { getSharedUnitPlaneGeometry } from '../cards/PhotoCard';

const SCREEN_QUAD_VERT = /* glsl */ `
varying vec2 vUv;
uniform vec4 uRect; // xCenterNdc, yCenterNdc, widthNdc, heightNdc

void main() {
  vUv = uv;
  vec2 posNdc = uRect.xy + position.xy * uRect.zw;
  gl_Position = vec4(posNdc, 0.0, 1.0);
}
`;

const SCREEN_QUAD_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;

uniform sampler2D uTex;
uniform float uAlpha;

void main() {
  vec4 tex = texture2D(uTex, vUv);
  float a = tex.a * uAlpha;
  if (a <= 0.002) discard;
  gl_FragColor = vec4(tex.rgb, a);
}
`;

export interface TextOverlayDrawOptions {
  text: string;
  fontFamily?: string;
  fontWeight?: FitTextStyle['fontWeight'];
  color?: string;
  letterSpacingEm?: number;
  uppercase?: boolean;
  maxLines?: number;
  align?: 'center' | 'left' | 'right';
  shadowColor?: string;
  shadowBlur?: number;
}

/**
 * Renders crisp typography onto an offscreen canvas texture and draws it as a
 * screen-aligned NDC quad so Preview and Export typography match pixel-for-pixel.
 */
export class ScreenTextOverlay {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.ShaderMaterial;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly texture: THREE.CanvasTexture;
  private lastKey = '';

  constructor(widthPx = 1024, heightPx = 256, renderOrder = 960) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = widthPx;
    this.canvas.height = heightPx;
    this.ctx = this.canvas.getContext('2d');

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.generateMipmaps = false;

    this.material = new THREE.ShaderMaterial({
      vertexShader: SCREEN_QUAD_VERT,
      fragmentShader: SCREEN_QUAD_FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uTex: { value: this.texture },
        uAlpha: { value: 1 },
        uRect: { value: new THREE.Vector4(0, 0, 1.5, 0.35) },
      },
    });

    this.mesh = new THREE.Mesh(getSharedUnitPlaneGeometry(), this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = renderOrder;
  }

  setRect(xPct: number, yPct: number, wPct: number, hPct: number): void {
    const xCenterNdc = (xPct + wPct * 0.5) * 2 - 1;
    const yCenterNdc = 1 - (yPct + hPct * 0.5) * 2;
    (this.material.uniforms.uRect!.value as THREE.Vector4).set(
      xCenterNdc,
      yCenterNdc,
      wPct * 2,
      hPct * 2,
    );
  }

  setAlpha(alpha: number): void {
    this.material.uniforms.uAlpha!.value = alpha;
    this.mesh.visible = alpha > 0.002;
  }

  updateText(opts: TextOverlayDrawOptions): void {
    const key = JSON.stringify(opts);
    if (key === this.lastKey) return;
    this.lastKey = key;

    const ctx = this.ctx;
    if (!ctx) return;

    const w = this.canvas.width;
    const h = this.canvas.height;
    ctx.clearRect(0, 0, w, h);

    const content = (opts.uppercase ? opts.text.toUpperCase() : opts.text).trim();
    if (!content) {
      this.texture.needsUpdate = true;
      return;
    }

    const fontName = opts.fontFamily ?? 'Barlow Condensed';
    const family = resolveFontFamily(fontName);
    const weight = opts.fontWeight ?? '600';
    const lineHeightRatio = 1.1;
    const fit = fitText(
      content,
      { width: w * 0.9, height: h * 0.82 },
      {
        fontName,
        fontWeight: weight,
        minFontSize: Math.max(12, Math.round(h * 0.14)),
        maxFontSize: Math.round(h * 0.68),
        lineHeightRatio,
        wordWrap: (opts.maxLines ?? 2) > 1,
        letterSpacing: (opts.letterSpacingEm ?? 0.18) * (h * 0.35),
      },
    );

    ctx.save();
    ctx.fillStyle = opts.color ?? '#FFFFFF';
    ctx.font = `${weight} ${fit.fontSize}px ${family}`;
    ctx.textBaseline = 'middle';
    const align = opts.align ?? 'center';
    ctx.textAlign = align;
    if (opts.shadowColor) {
      ctx.shadowColor = opts.shadowColor;
      ctx.shadowBlur = opts.shadowBlur ?? Math.round(h * 0.06);
    }

    const spacing = (opts.letterSpacingEm ?? 0.18) * fit.fontSize;
    if ('letterSpacing' in ctx) {
      (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${spacing}px`;
    }

    const x = align === 'left' ? w * 0.05 : align === 'right' ? w * 0.95 : w * 0.5;
    const lineHeight = fit.fontSize * lineHeightRatio;
    const totalH = fit.lines.length * lineHeight;
    const startY = (h - totalH) * 0.5 + lineHeight * 0.5;
    fit.lines.forEach((line, idx) => {
      ctx.fillText(line, x, startY + idx * lineHeight);
    });
    ctx.restore();
    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.texture.dispose();
    this.material.dispose();
  }
}

/**
 * Draws the procedural white circular logo ring + opposing thin arc segments onto a CanvasTexture.
 */
export function createLogoRingCanvasTexture(sizePx = 512, arcSweepRad = Math.PI * 0.55): {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  redraw: (progress: number, ringColor?: string) => void;
} {
  const canvas = document.createElement('canvas');
  canvas.width = sizePx;
  canvas.height = sizePx;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;

  const redraw = (progress: number, ringColor = '#FFFFFF') => {
    if (!ctx) return;
    ctx.clearRect(0, 0, sizePx, sizePx);
    const cx = sizePx * 0.5;
    const cy = sizePx * 0.5;
    const r = sizePx * 0.44;
    const sweep = arcSweepRad * Math.min(1, Math.max(0, progress));
    if (sweep <= 0.005) {
      texture.needsUpdate = true;
      return;
    }

    ctx.save();
    ctx.strokeStyle = ringColor;
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(2, sizePx * 0.014);

    // Subtle inner full hairline ring
    ctx.globalAlpha = 0.25 * Math.min(1, progress * 1.4);
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.93, 0, Math.PI * 2);
    ctx.stroke();

    // Two opposing crisp outer arc segments rotating with progress
    const rot = progress * Math.PI * 0.45 - Math.PI * 0.25;
    ctx.globalAlpha = 0.92;
    ctx.beginPath();
    ctx.arc(cx, cy, r, rot, rot + sweep);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, r, rot + Math.PI, rot + Math.PI + sweep);
    ctx.stroke();
    ctx.restore();

    texture.needsUpdate = true;
  };

  redraw(1);
  return { canvas, texture, redraw };
}
