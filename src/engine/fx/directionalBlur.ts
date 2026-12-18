import { Filter, GlProgram, UniformGroup } from 'pixi.js';
import { clamp } from '@/lib/math';
import {
  evaluateEnvelopeAt,
  FX_FILTER_VERTEX,
  GLSL_MIRROR_SAMPLE_HELPERS,
  scalePxByHeight,
  type FxEnvelope,
  type FxQuality,
} from './fxCommon';

export interface DirectionalBlurParams {
  /** Total blur span in pixels at 1080p reference height. */
  strengthPx: number;
  /** Direction angle in degrees (0 = horizontal, 90 = vertical, 45 = diagonal). */
  angleDeg?: number;
  envelope?: FxEnvelope;
  frameWidth?: number;
  frameHeight?: number;
  quality?: FxQuality;
  degraded?: boolean;
}

export interface DirectionalBlurUniforms {
  dirUv: [number, number];
  tapCount: number;
  active: boolean;
}

const DIRECTIONAL_BLUR_FRAG = /* glsl */ `
in vec2 vTextureCoord;
in vec2 vFrameUv;
in vec2 vMaxUv;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform vec2 uDirUv;
uniform float uTapCount;

${GLSL_MIRROR_SAMPLE_HELPERS}

void main(void) {
  if (length(uDirUv) <= 0.0002) {
    finalColor = texture(uTexture, vTextureCoord);
    return;
  }

  int taps = int(clamp(uTapCount, 6.0, 32.0));
  vec4 acc = vec4(0.0);
  float weightSum = 0.0;

  for (int i = 0; i < 32; i++) {
    if (i >= taps) break;
    float frac = (float(i) / max(1.0, float(taps - 1))) - 0.5;
    float w = 1.0 - abs(frac) * 0.85;
    vec2 sampleUv = vFrameUv + uDirUv * frac;
    acc += sampleMirrored(uTexture, sampleUv, vMaxUv) * w;
    weightSum += w;
  }

  finalColor = acc / max(0.0001, weightSum);
}
`;

export function applyDirectionalBlurAt(
  t: number,
  params: DirectionalBlurParams,
  _seed = 0,
): DirectionalBlurUniforms {
  const frameHeight = Math.max(1, params.frameHeight ?? 1080);
  const frameWidth = Math.max(1, params.frameWidth ?? Math.round((frameHeight * 16) / 9));
  const env = evaluateEnvelopeAt(t, params.envelope);
  const scaledPx = scalePxByHeight(Math.max(0, params.strengthPx), frameHeight) * env;
  const rad = ((params.angleDeg ?? 0) * Math.PI) / 180;

  const dxUv = clamp((Math.cos(rad) * scaledPx) / frameWidth, -0.5, 0.5);
  const dyUv = clamp((Math.sin(rad) * scaledPx) / frameHeight, -0.5, 0.5);

  const quality = params.quality ?? 'preview';
  const tapCount = quality === 'export' ? 32 : params.degraded ? 8 : 12;

  return {
    dirUv: [dxUv, dyUv],
    tapCount,
    active: Math.hypot(dxUv, dyUv) > 0.0003,
  };
}

export class DirectionalBlurFilter extends Filter {
  constructor() {
    const glProgram = GlProgram.from({
      vertex: FX_FILTER_VERTEX,
      fragment: DIRECTIONAL_BLUR_FRAG,
      name: 'fx-directional-blur',
      preferredVertexPrecision: 'highp',
      preferredFragmentPrecision: 'highp',
    });

    super({
      glProgram,
      resources: {
        dirBlurUniforms: new UniformGroup({
          uDirUv: { value: new Float32Array([0, 0]), type: 'vec2<f32>' },
          uTapCount: { value: 12, type: 'f32' },
        }),
      },
    });
  }

  setUniforms(u: DirectionalBlurUniforms): void {
    const group = this.resources.dirBlurUniforms.uniforms as {
      uDirUv: Float32Array;
      uTapCount: number;
    };
    group.uDirUv[0] = u.dirUv[0];
    group.uDirUv[1] = u.dirUv[1];
    group.uTapCount = u.tapCount;
  }
}
