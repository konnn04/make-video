import { clamp, mulberry32 } from '@/lib/math';

export type FxQuality = 'preview' | 'export';

/**
 * Fixed internal clock (30 Hz) for all stepped/glitch effects so 30 fps and 60 fps
 * exports evaluate identical discrete glitch states at every timestamp t.
 */
export const FIXED_FX_CLOCK_HZ = 30;

export interface FxEnvelope {
  startSec?: number;
  attackSec: number;
  holdSec: number;
  releaseSec: number;
  peak?: number;
}

/**
 * Evaluates a deterministic attack-hold-release envelope in [0, peak] at relative time `t` (seconds).
 */
export function evaluateEnvelopeAt(t: number, envelope?: FxEnvelope): number {
  if (!envelope) return 1;
  const start = envelope.startSec ?? 0;
  const peak = clamp(envelope.peak ?? 1, 0, 2);
  const attack = Math.max(0, envelope.attackSec);
  const hold = Math.max(0, envelope.holdSec);
  const release = Math.max(0, envelope.releaseSec);

  const local = t - start;
  if (local < 0) return 0;

  if (local < attack) {
    return attack > 0 ? clamp(local / attack, 0, 1) * peak : peak;
  }
  const afterAttack = local - attack;
  if (afterAttack <= hold) {
    return peak;
  }
  const afterHold = afterAttack - hold;
  if (afterHold < release) {
    return release > 0 ? clamp(1 - afterHold / release, 0, 1) * peak : 0;
  }
  return 0;
}

/**
 * Quantizes continuous time `t` using the 30 Hz master FX clock (or a sub-rate `stepHz`).
 * Using `Math.floor((t + 1e-6) * stepHz)` avoids floating-point drift on exact 1/30 and 1/60 boundaries.
 */
export function computeSteppedIndex(t: number, stepHz = FIXED_FX_CLOCK_HZ): number {
  const safeT = Number.isFinite(t) ? Math.max(0, t) : 0;
  const safeHz = Number.isFinite(stepHz) && stepHz > 0 ? stepHz : FIXED_FX_CLOCK_HZ;
  return Math.floor((safeT + 1e-6) * safeHz);
}

export function deriveSteppedSeed(baseSeed: number, stepIndex: number, salt = 0): number {
  const mixed =
    (Math.imul(baseSeed >>> 0, 2654435761) ^
      Math.imul((stepIndex + 1) >>> 0, 2246822519) ^
      Math.imul((salt + 17) >>> 0, 3266489917)) >>>
    0;
  const rng = mulberry32(mixed);
  return Math.floor(rng() * 1_000_000);
}

export function scalePxByHeight(pxAt1080p: number, frameHeight: number): number {
  return (pxAt1080p * Math.max(1, frameHeight)) / 1080;
}

/**
 * Shared PixiJS v8 filter vertex shader.
 * Exposes `vFrameUv` in [0,1]^2 across the active output frame and `vMaxUv`,
 * which bounds the valid sub-rectangle inside Pixi's power-of-two pooled filter texture.
 */
export const FX_FILTER_VERTEX = /* glsl */ `
in vec2 aPosition;
out vec2 vTextureCoord;
out vec2 vFrameUv;
out vec2 vMaxUv;

uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;

vec4 filterVertexPosition(void) {
  vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
  position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
  position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
  return vec4(position, 0.0, 1.0);
}

void main(void) {
  gl_Position = filterVertexPosition();
  vMaxUv = uOutputFrame.zw * uInputSize.zw;
  vFrameUv = aPosition;
  vTextureCoord = aPosition * vMaxUv;
}
`;

/**
 * GLSL snippet providing mirror-wrapped UV sampling strictly within `vMaxUv`
 * so radial/directional/rotation/displace shaders never sample black padding outside the frame.
 */
export const GLSL_MIRROR_SAMPLE_HELPERS = /* glsl */ `
vec2 mirrorUv01(vec2 uv) {
  vec2 m = mod(uv, 2.0);
  m = mix(m, m + 2.0, step(m, vec2(0.0)));
  return clamp(1.0 - abs(m - 1.0), vec2(0.0005), vec2(0.9995));
}

vec4 sampleMirrored(sampler2D tex, vec2 frameUv, vec2 maxUv) {
  return texture(tex, mirrorUv01(frameUv) * maxUv);
}
`;
