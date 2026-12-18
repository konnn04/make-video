import { Filter, GlProgram, Texture, UniformGroup } from 'pixi.js';
import { FX_FILTER_VERTEX, GLSL_MIRROR_SAMPLE_HELPERS } from '@/engine/fx/fxCommon';
import type { EvaluatedTransitionState } from './transitionSchemas';

const TWO_SCENE_TRANSITION_FRAG = /* glsl */ `
in vec2 vTextureCoord;
in vec2 vFrameUv;
in vec2 vMaxUv;
out vec4 finalColor;

uniform sampler2D uTexture; // Outgoing Scene A (filter input)
uniform sampler2D uSceneB;  // Incoming Scene B (exact-size RenderTexture)
uniform float uMode;
uniform float uProgress;
uniform float uRawProgress;
uniform float uDirSign;
uniform float uIntensity;
uniform float uStepSeed;
uniform float uAspect;
uniform float uTapCount;
uniform float uBlur40Uv;
uniform vec3 uFlashRgb;

${GLSL_MIRROR_SAMPLE_HELPERS}

vec4 sampleA(vec2 uv) {
  return texture(uTexture, mirrorUv01(uv) * vMaxUv);
}

vec4 sampleB(vec2 uv) {
  return texture(uSceneB, mirrorUv01(uv));
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec2 transformCentered(vec2 uv, float scaleVal, float angleRad) {
  vec2 p = uv - 0.5;
  p.x *= uAspect;
  float c = cos(angleRad);
  float s = sin(angleRad);
  p = mat2(c, -s, s, c) * (p / max(0.08, scaleVal));
  p.x /= uAspect;
  return p + 0.5;
}

vec4 radialSampleScene(bool isB, vec2 uv, float scaleVal, float angleRad, float radialBlur) {
  int taps = int(clamp(uTapCount, 6.0, 32.0));
  vec4 acc = vec4(0.0);
  float wSum = 0.0;
  for (int i = 0; i < 32; i++) {
    if (i >= taps) break;
    float f = float(i) / max(1.0, float(taps - 1));
    float curScale = scaleVal * (1.0 + (f - 0.5) * radialBlur);
    vec2 tuv = transformCentered(uv, curScale, angleRad);
    float w = 1.0 - abs(f - 0.5);
    acc += (isB ? sampleB(tuv) : sampleA(tuv)) * w;
    wSum += w;
  }
  return acc / max(0.0001, wSum);
}

vec4 rotationalSampleScene(bool isB, vec2 uv, float scaleVal, float baseAngleRad, float blurArcRad) {
  int taps = int(clamp(uTapCount, 6.0, 32.0));
  vec4 acc = vec4(0.0);
  float wSum = 0.0;
  for (int i = 0; i < 32; i++) {
    if (i >= taps) break;
    float f = (float(i) / max(1.0, float(taps - 1))) - 0.5;
    float ang = baseAngleRad + f * blurArcRad;
    float sc = scaleVal * (1.0 + abs(f) * 0.08);
    vec2 tuv = transformCentered(uv, sc, ang);
    float w = 1.0 - abs(f) * 0.8;
    acc += (isB ? sampleB(tuv) : sampleA(tuv)) * w;
    wSum += w;
  }
  return acc / max(0.0001, wSum);
}

vec4 directionalMirrorSample(bool isB, vec2 uv, vec2 dirOffset, vec2 blurSpan) {
  int taps = int(clamp(uTapCount, 6.0, 32.0));
  vec4 acc = vec4(0.0);
  float wSum = 0.0;
  for (int i = 0; i < 32; i++) {
    if (i >= taps) break;
    float f = (float(i) / max(1.0, float(taps - 1))) - 0.5;
    vec2 tuv = uv + dirOffset + blurSpan * f;
    float w = 1.0 - abs(f) * 0.8;
    acc += (isB ? sampleB(tuv) : sampleA(tuv)) * w;
    wSum += w;
  }
  return acc / max(0.0001, wSum);
}

void main(void) {
  float p = clamp(uProgress, 0.0, 1.0);
  int mode = int(uMode + 0.5);

  // 0: Hard Cut
  if (mode == 0) {
    finalColor = uRawProgress >= 0.5 ? sampleB(vFrameUv) : sampleA(vFrameUv);
    return;
  }

  // 1: zoomPunch (A scales 1.0 -> 1.35 with radial blur; B settles 1.1 -> 1.0)
  if (mode == 1) {
    float env = sin(p * 3.14159265) * uIntensity;
    float scaleA = mix(1.0, 1.35, p);
    float scaleB = mix(1.1, 1.0, p);
    float blurAmt = 0.22 * env;
    vec4 colA = radialSampleScene(false, vFrameUv, scaleA, 0.0, blurAmt);
    vec4 colB = radialSampleScene(true, vFrameUv, scaleB, 0.0, blurAmt * 0.75);
    finalColor = mix(colA, colB, smoothstep(0.2, 0.8, p));
    return;
  }

  // 2: sliceCutVertical & 3: sliceCutHorizontal (stepped 30 Hz slice displacement)
  if (mode == 2 || mode == 3) {
    bool isVert = (mode == 2);
    float count = 8.0;
    float idx = floor((isVert ? vFrameUv.x : vFrameUv.y) * count);
    float rnd = hash12(vec2(idx, uStepSeed * 0.017));
    float disp = (rnd - 0.5) * 0.34 * sin(uRawProgress * 3.14159265) * uIntensity * uDirSign;
    vec2 uvShift = isVert ? vec2(0.0, disp) : vec2(disp, 0.0);
    // Staggered per-slice cut threshold so slices snap cleanly from A to B with zero wrong-frame flicker
    float sliceThreshold = clamp(0.15 + hash12(vec2(idx * 3.1, 7.7)) * 0.7, 0.1, 0.9);
    bool showB = uRawProgress >= sliceThreshold;
    finalColor = showB ? sampleB(vFrameUv + uvShift) : sampleA(vFrameUv + uvShift);
    return;
  }

  // 4: blockGlitchCut (stepped 30 Hz rectangular blocks + RGB split)
  if (mode == 4) {
    vec2 grid = floor(vFrameUv * vec2(6.0, 11.0));
    float n = hash12(grid + vec2(uStepSeed * 0.019, uStepSeed * 0.031));
    float env = sin(uRawProgress * 3.14159265) * uIntensity;
    float shift = (n - 0.5) * 0.14 * env * step(0.32, n);
    float split = 0.012 * env;
    float blockThreshold = clamp(0.12 + hash12(grid * 1.7) * 0.76, 0.05, 0.95);
    bool useB = uRawProgress >= blockThreshold;

    vec2 baseUv = vec2(vFrameUv.x + shift, vFrameUv.y);
    float r = useB ? sampleB(baseUv + vec2(split, 0.0)).r : sampleA(baseUv + vec2(split, 0.0)).r;
    vec4 g = useB ? sampleB(baseUv) : sampleA(baseUv);
    float b = useB ? sampleB(baseUv - vec2(split, 0.0)).b : sampleA(baseUv - vec2(split, 0.0)).b;
    vec3 rgb = vec3(r, g.g, b);

    // Occasional crisp flash block at midpoint burst
    if (env > 0.72 && n > 0.92) {
      rgb = mix(rgb, uFlashRgb, 0.85);
    }
    finalColor = vec4(rgb, g.a);
    return;
  }

  // 5: blockWipeUp (staggered multi-column block wipe)
  if (mode == 5) {
    float cols = 8.0;
    float colIdx = floor(vFrameUv.x * cols);
    float stagger = hash12(vec2(colIdx, 19.3)) * 0.34;
    float colP = clamp((p * (1.0 + 0.34) - stagger), 0.0, 1.0);
    colP = colP * colP * (3.0 - 2.0 * colP);

    // uDirSign < 0 wipes upward (bottom -> top), > 0 wipes downward
    bool revealB = uDirSign < 0.0 ? (vFrameUv.y >= (1.0 - colP)) : (vFrameUv.y <= colP);
    vec2 slideB = vec2(0.0, (1.0 - colP) * 0.08 * (uDirSign < 0.0 ? 1.0 : -1.0));
    finalColor = revealB ? sampleB(vFrameUv + slideB) : sampleA(vFrameUv);
    return;
  }

  // 6: spinZoomWhip (A rotates 0 -> -45 deg & scales 1 -> 1.4 with rotational blur; B arrives from +45 -> 0)
  if (mode == 6) {
    float maxRad = 0.78539816 * uDirSign; // 45 deg * cw/ccw
    float env = sin(p * 3.14159265) * uIntensity;
    float blurArc = 0.34 * env;

    float angA = mix(0.0, -maxRad, p);
    float scaleA = mix(1.0, 1.4, p);
    float angB = mix(maxRad, 0.0, p);
    float scaleB = mix(1.32, 1.0, p);

    vec4 colA = rotationalSampleScene(false, vFrameUv, scaleA, angA, blurArc);
    vec4 colB = rotationalSampleScene(true, vFrameUv, scaleB, angB, blurArc);
    finalColor = mix(colA, colB, smoothstep(0.32, 0.68, p));
    return;
  }

  // 7: mirrorWhipVertical & 8: mirrorWhipDiagonal (mirrorTile + 40px directionalBlur)
  if (mode == 7 || mode == 8) {
    vec2 whipAxis = (mode == 7) ? vec2(0.0, 1.0) : normalize(vec2(1.0, 0.72));
    whipAxis *= uDirSign;
    float env = sin(p * 3.14159265) * uIntensity;
    vec2 blurVec = whipAxis * (uBlur40Uv * env * 2.2);

    vec2 offA = whipAxis * (p * 1.15);
    vec2 offB = -whipAxis * ((1.0 - p) * 1.15);
    vec4 colA = directionalMirrorSample(false, vFrameUv, offA, blurVec);
    vec4 colB = directionalMirrorSample(true, vFrameUv, offB, blurVec);
    finalColor = mix(colA, colB, smoothstep(0.30, 0.70, p));
    return;
  }

  // 9: radialTileSpin (A shrinks to 33% 3x3 mirrored grid + rotates 45 deg with radial blur; B settles from zoom)
  if (mode == 9) {
    float env = sin(p * 3.14159265) * uIntensity;
    // First 58%: outgoing frame shrinks to 1/3 (3x3 mirror grid) and spins 45 deg
    float outT = clamp(p / 0.62, 0.0, 1.0);
    float scaleTileA = mix(1.0, 0.3333, outT); // 0.3333 scale in mirrorUv01 creates a 3x3 mirrored grid!
    float rotA = mix(0.0, 0.78539816 * uDirSign, outT);
    vec4 colA = radialSampleScene(false, vFrameUv, scaleTileA, rotA, 0.24 * env);

    // Incoming B settles from zoomed-in 1.42 -> 1.0 state
    float inT = clamp((p - 0.32) / 0.68, 0.0, 1.0);
    float scaleB = mix(1.42, 1.0, inT);
    float rotB = mix(-0.32 * uDirSign, 0.0, inT);
    vec4 colB = radialSampleScene(true, vFrameUv, scaleB, rotB, 0.22 * (1.0 - inT) * uIntensity);

    finalColor = mix(colA, colB, smoothstep(0.38, 0.68, p));
    return;
  }

  // 10: flashCut (white or accent-color flash over 3-4 frames)
  if (mode == 10) {
    vec4 base = uRawProgress < 0.5 ? sampleA(vFrameUv) : sampleB(vFrameUv);
    float flash = pow(sin(clamp(uRawProgress, 0.0, 1.0) * 3.14159265), 1.35) * clamp(uIntensity, 0.2, 1.5);
    vec3 mixed = mix(base.rgb, uFlashRgb, clamp(flash, 0.0, 1.0));
    // Hot white core at apex
    mixed = mix(mixed, vec3(1.0), clamp((flash - 0.65) * 2.2, 0.0, 0.85));
    finalColor = vec4(clamp(mixed, 0.0, 1.0), 1.0);
    return;
  }

  // 12: slideLeft, 13: slideUp, 14: wipe, 15: blurDissolve, 16: center shutterWipe, 11: crossfade
  if (mode == 12) {
    vec2 uvA = vFrameUv + vec2(p * uDirSign, 0.0);
    vec2 uvB = vFrameUv - vec2((1.0 - p) * uDirSign, 0.0);
    finalColor = (vFrameUv.x >= 1.0 - p) ? sampleB(uvB) : sampleA(uvA);
    return;
  }
  if (mode == 13) {
    finalColor = (vFrameUv.y >= 1.0 - p) ? sampleB(vFrameUv + vec2(0.0, 1.0 - p)) : sampleA(vFrameUv - vec2(0.0, p));
    return;
  }
  if (mode == 14) {
    finalColor = (vFrameUv.x <= p) ? sampleB(vFrameUv) : sampleA(vFrameUv);
    return;
  }
  if (mode == 15) {
    float bAmt = sin(p * 3.14159265) * 0.16;
    vec4 colA = radialSampleScene(false, vFrameUv, 1.0, 0.0, bAmt);
    vec4 colB = radialSampleScene(true, vFrameUv, 1.0, 0.0, bAmt);
    finalColor = mix(colA, colB, p);
    return;
  }
  if (mode == 16) {
    float distCenter = abs(vFrameUv.y - 0.5) * 2.0;
    finalColor = (distCenter <= p) ? sampleB(vFrameUv) : sampleA(vFrameUv);
    return;
  }

  // Default 11: crossfade
  finalColor = mix(sampleA(vFrameUv), sampleB(vFrameUv), p);
}
`;

export class TwoSceneTransitionFilter extends Filter {
  constructor() {
    const glProgram = GlProgram.from({
      vertex: FX_FILTER_VERTEX,
      fragment: TWO_SCENE_TRANSITION_FRAG,
      name: 'two-scene-transition-filter',
      preferredVertexPrecision: 'highp',
      preferredFragmentPrecision: 'highp',
    });

    super({
      glProgram,
      resources: {
        transitionUniforms: new UniformGroup({
          uMode: { value: 11, type: 'f32' },
          uProgress: { value: 0, type: 'f32' },
          uRawProgress: { value: 0, type: 'f32' },
          uDirSign: { value: 1, type: 'f32' },
          uIntensity: { value: 1, type: 'f32' },
          uStepSeed: { value: 1, type: 'f32' },
          uAspect: { value: 16 / 9, type: 'f32' },
          uTapCount: { value: 12, type: 'f32' },
          uBlur40Uv: { value: 40 / 1080, type: 'f32' },
          uFlashRgb: { value: new Float32Array([1, 1, 1]), type: 'vec3<f32>' },
        }),
        uSceneB: Texture.WHITE.source,
      },
    });
  }

  setParams(
    sceneB: Texture,
    state: EvaluatedTransitionState,
    width: number,
    height: number,
  ): void {
    this.resources.uSceneB = sceneB.source;
    const u = this.resources.transitionUniforms.uniforms as {
      uMode: number;
      uProgress: number;
      uRawProgress: number;
      uDirSign: number;
      uIntensity: number;
      uStepSeed: number;
      uAspect: number;
      uTapCount: number;
      uBlur40Uv: number;
      uFlashRgb: Float32Array;
    };
    u.uMode = state.modeCode;
    u.uProgress = state.easedProgress;
    u.uRawProgress = state.rawProgress;
    u.uDirSign = state.directionSign;
    u.uIntensity = state.intensity;
    u.uStepSeed = state.stepSeed;
    u.uAspect = Math.max(0.25, width / Math.max(1, height));
    u.uTapCount = state.tapCount;
    // 40 px directional whip blur scaled proportionally to output height
    u.uBlur40Uv = 40 / 1080;
    u.uFlashRgb.set(state.flashRgb);
  }
}
