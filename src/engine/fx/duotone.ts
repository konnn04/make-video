import { Filter, GlProgram, UniformGroup } from 'pixi.js';
import { clamp, hexToRgb } from '@/lib/math';
import { evaluateEnvelopeAt, FX_FILTER_VERTEX, type FxEnvelope } from './fxCommon';

export interface DuotoneParams {
  shadowColor: string;
  highlightColor: string;
  strength?: number; // 0..1
  mode?: 'duotone' | 'multiply';
  contrast?: number;
  envelope?: FxEnvelope;
}

export interface DuotoneUniforms {
  shadowRgb: [number, number, number];
  highlightRgb: [number, number, number];
  strength: number;
  contrast: number;
  modeCode: number; // 0 duotone luma map, 1 multiply tint
  active: boolean;
}

const DUOTONE_FRAG = /* glsl */ `
in vec2 vTextureCoord;
in vec2 vFrameUv;
in vec2 vMaxUv;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform vec3 uShadowRgb;
uniform vec3 uHighlightRgb;
uniform float uStrength;
uniform float uContrast;
uniform float uMode;

void main(void) {
  vec4 tex = texture(uTexture, vTextureCoord);
  if (uStrength <= 0.001) {
    finalColor = tex;
    return;
  }

  vec3 base = tex.a > 0.0 ? tex.rgb / tex.a : tex.rgb;
  base = clamp((base - 0.5) * uContrast + 0.5, 0.0, 1.0);

  vec3 mapped;
  if (uMode < 0.5) {
    float luma = clamp(dot(base, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0);
    mapped = mix(uShadowRgb, uHighlightRgb, smoothstep(0.04, 0.96, luma));
  } else {
    // tintMultiply mode blends vibrant color multiply with highlight retention
    float luma = dot(base, vec3(0.2126, 0.7152, 0.0722));
    vec3 mult = base * uHighlightRgb;
    mapped = mix(mult, uHighlightRgb * (0.35 + 0.65 * luma), 0.35);
  }

  vec3 outRgb = clamp(mix(base, mapped, uStrength), 0.0, 1.0) * tex.a;
  finalColor = vec4(outRgb, tex.a);
}
`;

export function applyDuotoneAt(
  t: number,
  params: DuotoneParams,
  _seed = 0,
): DuotoneUniforms {
  const env = evaluateEnvelopeAt(t, params.envelope);
  const strength = clamp((params.strength ?? 1) * env, 0, 1);
  const [sr, sg, sb] = hexToRgb(params.shadowColor);
  const [hr, hg, hb] = hexToRgb(params.highlightColor);

  return {
    shadowRgb: [sr / 255, sg / 255, sb / 255],
    highlightRgb: [hr / 255, hg / 255, hb / 255],
    strength,
    contrast: clamp(params.contrast ?? 1.08, 0.5, 1.8),
    modeCode: params.mode === 'multiply' ? 1 : 0,
    active: strength > 0.001,
  };
}

/**
 * Convenience helper producing a multiply-tint `DuotoneParams` spec for a single accent color.
 */
export function tintMultiply(
  tintHex: string,
  strength = 0.85,
  envelope?: FxEnvelope,
): DuotoneParams {
  return {
    shadowColor: '#0E1015',
    highlightColor: tintHex,
    strength,
    mode: 'multiply',
    contrast: 1.12,
    envelope,
  };
}

export class DuotoneFilter extends Filter {
  constructor() {
    const glProgram = GlProgram.from({
      vertex: FX_FILTER_VERTEX,
      fragment: DUOTONE_FRAG,
      name: 'fx-duotone',
      preferredVertexPrecision: 'highp',
      preferredFragmentPrecision: 'highp',
    });

    super({
      glProgram,
      resources: {
        duotoneUniforms: new UniformGroup({
          uShadowRgb: { value: new Float32Array([0.07, 0.08, 0.1]), type: 'vec3<f32>' },
          uHighlightRgb: { value: new Float32Array([0.96, 0.91, 0.0]), type: 'vec3<f32>' },
          uStrength: { value: 0, type: 'f32' },
          uContrast: { value: 1.08, type: 'f32' },
          uMode: { value: 0, type: 'f32' },
        }),
      },
    });
  }

  setUniforms(u: DuotoneUniforms): void {
    const group = this.resources.duotoneUniforms.uniforms as {
      uShadowRgb: Float32Array;
      uHighlightRgb: Float32Array;
      uStrength: number;
      uContrast: number;
      uMode: number;
    };
    group.uShadowRgb.set(u.shadowRgb);
    group.uHighlightRgb.set(u.highlightRgb);
    group.uStrength = u.strength;
    group.uContrast = u.contrast;
    group.uMode = u.modeCode;
  }
}
