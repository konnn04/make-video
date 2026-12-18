import { Filter, GlProgram, UniformGroup } from 'pixi.js';
import { clamp, lerp, mulberry32 } from '@/lib/math';
import {
  computeSteppedIndex,
  evaluateEnvelopeAt,
  FIXED_FX_CLOCK_HZ,
  FX_FILTER_VERTEX,
  GLSL_MIRROR_SAMPLE_HELPERS,
  scalePxByHeight,
  type FxEnvelope,
} from './fxCommon';

export interface GlitchBlockSpec {
  rect: [number, number, number, number]; // [x, y, w (0.15..0.40), h (0.03..0.12)]
  shiftUvX: number;
  flashKind: -1 | 0 | 1; // -1 black flash, 0 displaced texture, +1 white flash
}

export interface BlockGlitchParams {
  intensity?: number; // 0..1.5
  blockCount?: number; // 1..6
  flashChance?: number; // 0..0.5
  allowBlackFlash?: boolean;
  rgbSplitPx?: number; // micro RGB split inside/around glitch bursts (default 5 px at 1080p)
  /** Burst step rate in Hz; 15 Hz = 2-frame bursts on the fixed 30 Hz clock. */
  stepHz?: number;
  frameWidth?: number;
  frameHeight?: number;
  envelope?: FxEnvelope;
}

export interface BlockGlitchUniforms {
  blocks: GlitchBlockSpec[];
  packedRects: Float32Array; // 6 * vec4 (24 floats)
  packedMeta: Float32Array; // 6 * vec4 [shiftUvX, flashKind, splitUvX, active]
  globalSplitUvX: number;
  stepIndex: number;
  active: boolean;
}

const BLOCK_GLITCH_FRAG = /* glsl */ `
in vec2 vTextureCoord;
in vec2 vFrameUv;
in vec2 vMaxUv;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform vec4 uRect0;
uniform vec4 uRect1;
uniform vec4 uRect2;
uniform vec4 uRect3;
uniform vec4 uRect4;
uniform vec4 uRect5;
uniform vec4 uMeta0;
uniform vec4 uMeta1;
uniform vec4 uMeta2;
uniform vec4 uMeta3;
uniform vec4 uMeta4;
uniform vec4 uMeta5;
uniform float uGlobalSplitUv;

${GLSL_MIRROR_SAMPLE_HELPERS}

void checkBlock(vec4 rect, vec4 meta, vec2 uv, inout float shiftX, inout float flashMode, inout float localSplit) {
  if (meta.w < 0.5) return;
  bool hit = uv.x >= rect.x && uv.x <= (rect.x + rect.z) &&
             uv.y >= rect.y && uv.y <= (rect.y + rect.w);
  if (hit) {
    shiftX += meta.x;
    flashMode = meta.y;
    localSplit = max(localSplit, meta.z);
  }
}

void main(void) {
  float shiftX = 0.0;
  float flashMode = 0.0;
  float splitUv = uGlobalSplitUv;

  checkBlock(uRect0, uMeta0, vFrameUv, shiftX, flashMode, splitUv);
  checkBlock(uRect1, uMeta1, vFrameUv, shiftX, flashMode, splitUv);
  checkBlock(uRect2, uMeta2, vFrameUv, shiftX, flashMode, splitUv);
  checkBlock(uRect3, uMeta3, vFrameUv, shiftX, flashMode, splitUv);
  checkBlock(uRect4, uMeta4, vFrameUv, shiftX, flashMode, splitUv);
  checkBlock(uRect5, uMeta5, vFrameUv, shiftX, flashMode, splitUv);

  if (flashMode > 0.5) {
    finalColor = vec4(0.97, 0.98, 1.0, 1.0);
    return;
  }
  if (flashMode < -0.5) {
    finalColor = vec4(0.03, 0.03, 0.04, 1.0);
    return;
  }

  vec2 baseUv = vec2(vFrameUv.x + shiftX, vFrameUv.y);
  if (splitUv <= 0.0001 && abs(shiftX) <= 0.0001) {
    finalColor = texture(uTexture, vTextureCoord);
    return;
  }

  float r = sampleMirrored(uTexture, baseUv + vec2(splitUv, 0.0), vMaxUv).r;
  vec4 gSample = sampleMirrored(uTexture, baseUv, vMaxUv);
  float b = sampleMirrored(uTexture, baseUv - vec2(splitUv, 0.0), vMaxUv).b;
  finalColor = vec4(r, gSample.g, b, gSample.a);
}
`;

export function applyBlockGlitchAt(
  t: number,
  params: BlockGlitchParams,
  seed: number,
): BlockGlitchUniforms {
  const frameHeight = Math.max(1, params.frameHeight ?? 1080);
  const frameWidth = Math.max(1, params.frameWidth ?? Math.round((frameHeight * 16) / 9));
  const env = evaluateEnvelopeAt(t, params.envelope);
  const intensity = clamp((params.intensity ?? 1) * env, 0, 1.5);

  // Default 15 Hz produces crisp 2-frame bursts on the fixed 30 Hz internal FX clock
  const stepHz = params.stepHz ?? FIXED_FX_CLOCK_HZ / 2;
  const stepIndex = computeSteppedIndex(t, stepHz);

  const packedRects = new Float32Array(24);
  const packedMeta = new Float32Array(24);
  const blocks: GlitchBlockSpec[] = [];

  if (intensity <= 0.001) {
    return {
      blocks,
      packedRects,
      packedMeta,
      globalSplitUvX: 0,
      stepIndex,
      active: false,
    };
  }

  const mixedSeed = ((seed >>> 0) ^ Math.imul(stepIndex + 1, 2246822519)) >>> 0;
  const rng = mulberry32(mixedSeed);

  const count = Math.round(clamp((params.blockCount ?? 5) * Math.min(1.2, intensity + 0.25), 1, 6));
  const flashChance = clamp((params.flashChance ?? 0.2) * intensity, 0, 0.65);
  const allowBlack = params.allowBlackFlash ?? true;
  const splitPx = scalePxByHeight(params.rgbSplitPx ?? 5, frameHeight) * intensity;
  const splitUvX = clamp(splitPx / frameWidth, 0, 0.05);

  for (let i = 0; i < count; i += 1) {
    // Spec bounds: height 3-12% of frame, width 15-40% of frame
    const w = lerp(0.15, 0.4, rng());
    const h = lerp(0.03, 0.12, rng());
    const x = rng() * (1 - w);
    const y = rng() * (1 - h);

    // Spec bounds: horizontal shift 20-60 px at 1080p scale
    const shiftMagPx = scalePxByHeight(lerp(20, 60, rng()), frameHeight) * intensity;
    const sign = rng() < 0.5 ? -1 : 1;
    const shiftUvX = (sign * shiftMagPx) / frameWidth;

    const flashRoll = rng();
    let flashKind: -1 | 0 | 1 = 0;
    if (flashRoll < flashChance) {
      flashKind = allowBlack && rng() < 0.35 ? -1 : 1;
    }

    const spec: GlitchBlockSpec = {
      rect: [x, y, w, h],
      shiftUvX,
      flashKind,
    };
    blocks.push(spec);

    const base = i * 4;
    packedRects[base] = x;
    packedRects[base + 1] = y;
    packedRects[base + 2] = w;
    packedRects[base + 3] = h;

    packedMeta[base] = shiftUvX;
    packedMeta[base + 1] = flashKind;
    packedMeta[base + 2] = splitUvX * 1.4;
    packedMeta[base + 3] = 1;
  }

  return {
    blocks,
    packedRects,
    packedMeta,
    globalSplitUvX: splitUvX * 0.6,
    stepIndex,
    active: blocks.length > 0,
  };
}

export class BlockGlitchFilter extends Filter {
  constructor() {
    const glProgram = GlProgram.from({
      vertex: FX_FILTER_VERTEX,
      fragment: BLOCK_GLITCH_FRAG,
      name: 'fx-block-glitch',
      preferredVertexPrecision: 'highp',
      preferredFragmentPrecision: 'highp',
    });

    super({
      glProgram,
      resources: {
        blockUniforms: new UniformGroup({
          uRect0: { value: new Float32Array(4), type: 'vec4<f32>' },
          uRect1: { value: new Float32Array(4), type: 'vec4<f32>' },
          uRect2: { value: new Float32Array(4), type: 'vec4<f32>' },
          uRect3: { value: new Float32Array(4), type: 'vec4<f32>' },
          uRect4: { value: new Float32Array(4), type: 'vec4<f32>' },
          uRect5: { value: new Float32Array(4), type: 'vec4<f32>' },
          uMeta0: { value: new Float32Array(4), type: 'vec4<f32>' },
          uMeta1: { value: new Float32Array(4), type: 'vec4<f32>' },
          uMeta2: { value: new Float32Array(4), type: 'vec4<f32>' },
          uMeta3: { value: new Float32Array(4), type: 'vec4<f32>' },
          uMeta4: { value: new Float32Array(4), type: 'vec4<f32>' },
          uMeta5: { value: new Float32Array(4), type: 'vec4<f32>' },
          uGlobalSplitUv: { value: 0, type: 'f32' },
        }),
      },
    });
  }

  setUniforms(u: BlockGlitchUniforms): void {
    const group = this.resources.blockUniforms.uniforms as Record<string, Float32Array | number>;
    for (let i = 0; i < 6; i += 1) {
      const base = i * 4;
      (group[`uRect${i}`] as Float32Array).set(u.packedRects.subarray(base, base + 4));
      (group[`uMeta${i}`] as Float32Array).set(u.packedMeta.subarray(base, base + 4));
    }
    group.uGlobalSplitUv = u.globalSplitUvX;
  }
}
