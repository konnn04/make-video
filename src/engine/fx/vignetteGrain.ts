import { Filter, GlProgram, UniformGroup } from 'pixi.js';
import { clamp } from '@/lib/math';
import {
  computeSteppedIndex,
  deriveSteppedSeed,
  evaluateEnvelopeAt,
  FIXED_FX_CLOCK_HZ,
  FX_FILTER_VERTEX,
  type FxEnvelope,
} from './fxCommon';

export interface VignetteGrainParams {
  vignette?: number; // 0..1
  grain?: number; // 0..1
  stepHz?: number; // defaults to fixed 30 Hz clock
  envelope?: FxEnvelope;
}

export interface VignetteGrainUniforms {
  vignette: number;
  grain: number;
  stepSeed: number;
  stepIndex: number;
  active: boolean;
}

const VIGNETTE_GRAIN_FX_FRAG = /* glsl */ `
in vec2 vTextureCoord;
in vec2 vFrameUv;
in vec2 vMaxUv;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform float uVignette;
uniform float uGrain;
uniform float uStepSeed;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main(void) {
  vec4 tex = texture(uTexture, vTextureCoord);
  if (uVignette <= 0.001 && uGrain <= 0.001) {
    finalColor = tex;
    return;
  }

  vec3 c = tex.a > 0.0 ? tex.rgb / tex.a : tex.rgb;

  if (uVignette > 0.001) {
    float dist = length(vFrameUv - 0.5);
    float vig = smoothstep(0.30, 0.88, dist) * uVignette;
    c *= max(0.0, 1.0 - vig);
  }

  if (uGrain > 0.001) {
    // Resolution-independent procedural grain seeded by 30 Hz stepIndex
    vec2 grainCoord = floor(vFrameUv * vec2(640.0, 360.0)) + vec2(uStepSeed * 0.017, uStepSeed * 0.031);
    float n = hash12(grainCoord);
    c += (n - 0.5) * uGrain * 0.22;
  }

  c = clamp(c, 0.0, 1.0) * tex.a;
  finalColor = vec4(c, tex.a);
}
`;

export function applyVignetteGrainAt(
  t: number,
  params: VignetteGrainParams,
  seed = 101,
): VignetteGrainUniforms {
  const env = evaluateEnvelopeAt(t, params.envelope);
  const vignette = clamp((params.vignette ?? 0) * env, 0, 1);
  const grain = clamp((params.grain ?? 0) * env, 0, 1);
  const stepIndex = computeSteppedIndex(t, params.stepHz ?? FIXED_FX_CLOCK_HZ);
  const stepSeed = deriveSteppedSeed(seed, stepIndex, 77);

  return {
    vignette,
    grain,
    stepSeed: (stepSeed % 65536) + 1,
    stepIndex,
    active: vignette > 0.001 || grain > 0.001,
  };
}

export class FxVignetteGrainFilter extends Filter {
  constructor() {
    const glProgram = GlProgram.from({
      vertex: FX_FILTER_VERTEX,
      fragment: VIGNETTE_GRAIN_FX_FRAG,
      name: 'fx-vignette-grain',
      preferredVertexPrecision: 'highp',
      preferredFragmentPrecision: 'highp',
    });

    super({
      glProgram,
      resources: {
        vigGrainUniforms: new UniformGroup({
          uVignette: { value: 0, type: 'f32' },
          uGrain: { value: 0, type: 'f32' },
          uStepSeed: { value: 1, type: 'f32' },
        }),
      },
    });
  }

  setUniforms(u: VignetteGrainUniforms): void {
    const group = this.resources.vigGrainUniforms.uniforms as {
      uVignette: number;
      uGrain: number;
      uStepSeed: number;
    };
    group.uVignette = u.vignette;
    group.uGrain = u.grain;
    group.uStepSeed = u.stepSeed;
  }
}
