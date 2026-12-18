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

export interface RadialZoomBlurParams {
  /** Radial blur reach in pixels at 1080p reference height. */
  strengthPx: number;
  center?: [number, number]; // normalized [0..1, 0..1], default [0.5, 0.5]
  envelope?: FxEnvelope;
  frameHeight?: number;
  quality?: FxQuality;
  degraded?: boolean;
}

export interface RadialZoomBlurUniforms {
  strengthUv: number;
  center: [number, number];
  tapCount: number; // 12 preview (8 degraded), 32 export
  active: boolean;
}

const RADIAL_ZOOM_BLUR_FRAG = /* glsl */ `
in vec2 vTextureCoord;
in vec2 vFrameUv;
in vec2 vMaxUv;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform float uStrengthUv;
uniform vec2 uCenter;
uniform float uTapCount;

${GLSL_MIRROR_SAMPLE_HELPERS}

void main(void) {
  if (uStrengthUv <= 0.0002) {
    finalColor = texture(uTexture, vTextureCoord);
    return;
  }

  vec2 toCenter = uCenter - vFrameUv;
  int taps = int(clamp(uTapCount, 6.0, 32.0));
  vec4 acc = vec4(0.0);
  float weightSum = 0.0;

  for (int i = 0; i < 32; i++) {
    if (i >= taps) break;
    float frac = float(i) / max(1.0, float(taps - 1));
    // Triangular weight emphasizes center while keeping smooth radial streak
    float w = 1.0 - frac * 0.55;
    vec2 sampleUv = vFrameUv + toCenter * (frac * uStrengthUv);
    acc += sampleMirrored(uTexture, sampleUv, vMaxUv) * w;
    weightSum += w;
  }

  finalColor = acc / max(0.0001, weightSum);
}
`;

export function applyRadialZoomBlurAt(
  t: number,
  params: RadialZoomBlurParams,
  _seed = 0,
): RadialZoomBlurUniforms {
  const frameHeight = Math.max(1, params.frameHeight ?? 1080);
  const env = evaluateEnvelopeAt(t, params.envelope);
  const scaledPx = scalePxByHeight(Math.max(0, params.strengthPx), frameHeight) * env;
  // Convert pixel reach into normalized UV pull factor (capped to keep rays clean)
  const strengthUv = clamp((scaledPx / frameHeight) * 2.2, 0, 0.65);

  const quality = params.quality ?? 'preview';
  const tapCount = quality === 'export' ? 32 : params.degraded ? 8 : 12;

  return {
    strengthUv,
    center: [
      clamp(params.center?.[0] ?? 0.5, 0, 1),
      clamp(params.center?.[1] ?? 0.5, 0, 1),
    ],
    tapCount,
    active: strengthUv > 0.0003,
  };
}

export class RadialZoomBlurFilter extends Filter {
  constructor() {
    const glProgram = GlProgram.from({
      vertex: FX_FILTER_VERTEX,
      fragment: RADIAL_ZOOM_BLUR_FRAG,
      name: 'fx-radial-zoom-blur',
      preferredVertexPrecision: 'highp',
      preferredFragmentPrecision: 'highp',
    });

    super({
      glProgram,
      resources: {
        radialUniforms: new UniformGroup({
          uStrengthUv: { value: 0, type: 'f32' },
          uCenter: { value: new Float32Array([0.5, 0.5]), type: 'vec2<f32>' },
          uTapCount: { value: 12, type: 'f32' },
        }),
      },
    });
  }

  setUniforms(u: RadialZoomBlurUniforms): void {
    const group = this.resources.radialUniforms.uniforms as {
      uStrengthUv: number;
      uCenter: Float32Array;
      uTapCount: number;
    };
    group.uStrengthUv = u.strengthUv;
    group.uCenter[0] = u.center[0];
    group.uCenter[1] = u.center[1];
    group.uTapCount = u.tapCount;
  }
}
