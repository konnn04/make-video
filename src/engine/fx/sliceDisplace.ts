import { Filter, GlProgram, UniformGroup } from 'pixi.js';
import { clamp, mulberry32 } from '@/lib/math';
import {
  computeSteppedIndex,
  evaluateEnvelopeAt,
  FX_FILTER_VERTEX,
  GLSL_MIRROR_SAMPLE_HELPERS,
  type FxEnvelope,
} from './fxCommon';

export type SliceOrientation = 'vertical' | 'horizontal' | 'block';
export type SliceRegionMask = 'full' | 'bottom-third' | 'custom';

export interface SliceDisplaceParams {
  orientation?: SliceOrientation;
  count?: number; // 3..12
  maxOffsetPct?: number; // 0..0.35 of frame dimension
  stepHz?: number; // default 15 Hz (sub-multiple of 30 Hz master clock)
  envelope?: FxEnvelope;
  regionMask?: SliceRegionMask;
  customRect?: [number, number, number, number]; // [x, y, w, h] in 0..1
  intensity?: number;
}

export interface SliceDisplaceUniforms {
  orientationCode: number; // 0 vertical, 1 horizontal, 2 block
  count: number;
  maxOffset: number;
  stepSeed: number;
  stepIndex: number;
  regionRect: [number, number, number, number];
  offsets: Float32Array; // 12 deterministic slice offsets in [-1, 1]
  active: boolean;
}

const SLICE_DISPLACE_FRAG = /* glsl */ `
in vec2 vTextureCoord;
in vec2 vFrameUv;
in vec2 vMaxUv;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform float uOrientation;
uniform float uCount;
uniform float uMaxOffset;
uniform float uStepSeed;
uniform vec4 uRegionRect;
uniform vec4 uOffsetsA;
uniform vec4 uOffsetsB;
uniform vec4 uOffsetsC;

${GLSL_MIRROR_SAMPLE_HELPERS}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float lookupOffset(int idx) {
  if (idx < 4) {
    if (idx == 0) return uOffsetsA.x;
    if (idx == 1) return uOffsetsA.y;
    if (idx == 2) return uOffsetsA.z;
    return uOffsetsA.w;
  }
  if (idx < 8) {
    if (idx == 4) return uOffsetsB.x;
    if (idx == 5) return uOffsetsB.y;
    if (idx == 6) return uOffsetsB.z;
    return uOffsetsB.w;
  }
  if (idx == 8) return uOffsetsC.x;
  if (idx == 9) return uOffsetsC.y;
  if (idx == 10) return uOffsetsC.z;
  return uOffsetsC.w;
}

void main(void) {
  if (uMaxOffset <= 0.0002) {
    finalColor = texture(uTexture, vTextureCoord);
    return;
  }

  // Region mask gate (full frame, bottom third, or custom normalized rectangle)
  bool insideX = vFrameUv.x >= uRegionRect.x && vFrameUv.x <= (uRegionRect.x + uRegionRect.z);
  bool insideY = vFrameUv.y >= uRegionRect.y && vFrameUv.y <= (uRegionRect.y + uRegionRect.w);
  if (!insideX || !insideY) {
    finalColor = texture(uTexture, vTextureCoord);
    return;
  }

  vec2 uv = vFrameUv;
  float slices = clamp(uCount, 3.0, 12.0);

  if (uOrientation < 0.5) {
    // Vertical columns shifting vertically & slightly horizontally
    int col = int(clamp(floor(uv.x * slices), 0.0, 11.0));
    float off = lookupOffset(col) * uMaxOffset;
    uv.y += off;
    uv.x += off * 0.18;
  } else if (uOrientation < 1.5) {
    // Horizontal rows shifting horizontally
    int row = int(clamp(floor(uv.y * slices), 0.0, 11.0));
    float off = lookupOffset(row) * uMaxOffset;
    uv.x += off;
  } else {
    // 2D rectangular block displacement
    vec2 cell = floor(uv * vec2(slices, max(3.0, floor(slices * 0.75))));
    float rnd = hash12(cell + vec2(uStepSeed * 0.013, uStepSeed * 0.029));
    float gate = step(0.38, rnd);
    float dir = (hash12(cell.yx + vec2(uStepSeed * 0.041)) - 0.5) * 2.0;
    uv.x += gate * dir * uMaxOffset;
  }

  finalColor = sampleMirrored(uTexture, uv, vMaxUv);
}
`;

export function applySliceDisplaceAt(
  t: number,
  params: SliceDisplaceParams,
  seed: number,
): SliceDisplaceUniforms {
  const orientation = params.orientation ?? 'horizontal';
  const count = Math.round(clamp(params.count ?? 7, 3, 12));
  const stepHz = clamp(params.stepHz ?? 15, 1, 60);
  const stepIndex = computeSteppedIndex(t, stepHz);
  const env = evaluateEnvelopeAt(t, params.envelope);
  const intensity = clamp(params.intensity ?? 1, 0, 2);
  const maxOffset = clamp(params.maxOffsetPct ?? 0.08, 0, 0.45) * env * intensity;

  const regionMask = params.regionMask ?? 'full';
  let regionRect: [number, number, number, number] = [0, 0, 1, 1];
  if (regionMask === 'bottom-third') {
    regionRect = [0, 0.68, 1, 0.32];
  } else if (regionMask === 'custom' && params.customRect) {
    regionRect = params.customRect;
  }

  const mixedSeed = ((seed >>> 0) ^ Math.imul(stepIndex + 1, 2654435761)) >>> 0;
  const rng = mulberry32(mixedSeed);
  const offsets = new Float32Array(12);
  for (let i = 0; i < 12; i += 1) {
    // Occasional stronger hero slice offset mixed with calmer neighbors
    const raw = (rng() - 0.5) * 2;
    const gate = rng() > 0.25 ? 1 : 0.2;
    offsets[i] = raw * gate;
  }

  return {
    orientationCode: orientation === 'vertical' ? 0 : orientation === 'horizontal' ? 1 : 2,
    count,
    maxOffset,
    stepSeed: (mixedSeed % 65536) + 1,
    stepIndex,
    regionRect,
    offsets,
    active: maxOffset > 0.0002,
  };
}

export class SliceDisplaceFilter extends Filter {
  constructor() {
    const glProgram = GlProgram.from({
      vertex: FX_FILTER_VERTEX,
      fragment: SLICE_DISPLACE_FRAG,
      name: 'fx-slice-displace',
      preferredVertexPrecision: 'highp',
      preferredFragmentPrecision: 'highp',
    });

    super({
      glProgram,
      resources: {
        sliceUniforms: new UniformGroup({
          uOrientation: { value: 1, type: 'f32' },
          uCount: { value: 7, type: 'f32' },
          uMaxOffset: { value: 0, type: 'f32' },
          uStepSeed: { value: 1, type: 'f32' },
          uRegionRect: { value: new Float32Array([0, 0, 1, 1]), type: 'vec4<f32>' },
          uOffsetsA: { value: new Float32Array(4), type: 'vec4<f32>' },
          uOffsetsB: { value: new Float32Array(4), type: 'vec4<f32>' },
          uOffsetsC: { value: new Float32Array(4), type: 'vec4<f32>' },
        }),
      },
    });
  }

  setUniforms(u: SliceDisplaceUniforms): void {
    const group = this.resources.sliceUniforms.uniforms as {
      uOrientation: number;
      uCount: number;
      uMaxOffset: number;
      uStepSeed: number;
      uRegionRect: Float32Array;
      uOffsetsA: Float32Array;
      uOffsetsB: Float32Array;
      uOffsetsC: Float32Array;
    };
    group.uOrientation = u.orientationCode;
    group.uCount = u.count;
    group.uMaxOffset = u.maxOffset;
    group.uStepSeed = u.stepSeed;
    group.uRegionRect.set(u.regionRect);
    group.uOffsetsA.set(u.offsets.subarray(0, 4));
    group.uOffsetsB.set(u.offsets.subarray(4, 8));
    group.uOffsetsC.set(u.offsets.subarray(8, 12));
  }
}
