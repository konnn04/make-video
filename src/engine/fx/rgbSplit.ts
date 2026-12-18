import { Filter, GlProgram, UniformGroup } from 'pixi.js';
import { clamp } from '@/lib/math';
import {
  evaluateEnvelopeAt,
  FX_FILTER_VERTEX,
  scalePxByHeight,
  type FxEnvelope,
} from './fxCommon';

export type RgbSplitTintMode = 'rgb' | 'green-yellow' | 'crimson-cyan';

export interface RgbSplitParams {
  /** Pixel offset at 1080p reference height; automatically scaled by frameHeight. */
  amountPx: number;
  angleDeg?: number;
  envelope?: FxEnvelope;
  tintMode?: RgbSplitTintMode;
  frameHeight?: number;
}

export interface RgbSplitUniforms {
  offsetPx: [number, number];
  effectiveAmountPx: number;
  tintCode: number; // 0 classic RGB, 1 green-yellow, 2 crimson-cyan
  active: boolean;
}

const RGB_SPLIT_FRAG = /* glsl */ `
in vec2 vTextureCoord;
in vec2 vFrameUv;
in vec2 vMaxUv;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform vec4 uInputSize;
uniform vec2 uOffsetPx;
uniform float uTintCode;

vec4 sampleClampedToFrame(vec2 texUv) {
  // Clamp to valid active texture region so container & full-frame filters never bleed outside
  vec2 safeUv = clamp(texUv, vec2(0.0), max(vec2(0.0001), vMaxUv - uInputSize.zw * 0.5));
  return texture(uTexture, safeUv);
}

void main(void) {
  vec2 deltaUv = uOffsetPx * uInputSize.zw;
  if (length(deltaUv) <= 0.00005) {
    finalColor = texture(uTexture, vTextureCoord);
    return;
  }

  vec4 sPos = sampleClampedToFrame(vTextureCoord + deltaUv);
  vec4 sMid = texture(uTexture, vTextureCoord);
  vec4 sNeg = sampleClampedToFrame(vTextureCoord - deltaUv);

  float outA = max(sMid.a, max(sPos.a * 0.85, sNeg.a * 0.85));
  vec3 outRgb;

  if (uTintCode < 0.5) {
    // Classic R / G / B split (works on opaque frames and transparent text containers)
    outRgb = vec3(sPos.r, sMid.g, sNeg.b);
  } else if (uTintCode < 1.5) {
    // Street yellow / green chromatic split for kinetic tracking scatter
    vec3 posTint = vec3(sPos.r * 0.95, sPos.g * 0.92, sMid.b * 0.25);
    vec3 negTint = vec3(sMid.r * 0.2, sNeg.g * 0.95, sNeg.b * 0.45);
    outRgb = clamp(sMid.rgb * 0.45 + posTint * 0.45 + negTint * 0.45, 0.0, 1.0);
  } else {
    // Hip-hop crimson / electric cyan split (#D90B31 / #00E5FF)
    outRgb = vec3(sPos.r, mix(sMid.g, sNeg.g, 0.45), sNeg.b);
  }

  finalColor = vec4(outRgb, outA);
}
`;

export function applyRgbSplitAt(
  t: number,
  params: RgbSplitParams,
  _seed = 0,
): RgbSplitUniforms {
  const frameHeight = params.frameHeight ?? 1080;
  const env = evaluateEnvelopeAt(t, params.envelope);
  const scaledPx = scalePxByHeight(Math.max(0, params.amountPx), frameHeight) * env;
  const rad = ((params.angleDeg ?? 0) * Math.PI) / 180;
  const dx = Math.cos(rad) * scaledPx;
  const dy = Math.sin(rad) * scaledPx;
  const tintMode = params.tintMode ?? 'rgb';

  return {
    offsetPx: [dx, dy],
    effectiveAmountPx: scaledPx,
    tintCode: tintMode === 'green-yellow' ? 1 : tintMode === 'crimson-cyan' ? 2 : 0,
    active: scaledPx > 0.15,
  };
}

export class RgbSplitFilter extends Filter {
  constructor() {
    const glProgram = GlProgram.from({
      vertex: FX_FILTER_VERTEX,
      fragment: RGB_SPLIT_FRAG,
      name: 'fx-rgb-split',
      preferredVertexPrecision: 'highp',
      preferredFragmentPrecision: 'highp',
    });

    super({
      glProgram,
      padding: 4,
      resources: {
        rgbUniforms: new UniformGroup({
          uOffsetPx: { value: new Float32Array([0, 0]), type: 'vec2<f32>' },
          uTintCode: { value: 0, type: 'f32' },
        }),
      },
    });
  }

  setUniforms(u: RgbSplitUniforms, expandContainerPadding = false): void {
    const group = this.resources.rgbUniforms.uniforms as {
      uOffsetPx: Float32Array;
      uTintCode: number;
    };
    group.uOffsetPx[0] = u.offsetPx[0];
    group.uOffsetPx[1] = u.offsetPx[1];
    group.uTintCode = u.tintCode;

    // When attached directly to a Text container, pad bounds so shifted glyphs never clip
    this.padding = expandContainerPadding
      ? Math.ceil(clamp(u.effectiveAmountPx, 0, 96)) + 4
      : 0;
  }
}
