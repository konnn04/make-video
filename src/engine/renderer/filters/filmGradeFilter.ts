import { Filter, GlProgram, UniformGroup } from 'pixi.js';

const FILM_GRADE_VERTEX = `in vec2 aPosition;
out vec2 vTextureCoord;
out vec2 vFrameUv;

uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;

vec4 filterVertexPosition(void) {
  vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
  position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
  position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
  return vec4(position, 0.0, 1.0);
}

vec2 filterTextureCoord(void) {
  return aPosition * (uOutputFrame.zw * uInputSize.zw);
}

void main(void) {
  gl_Position = filterVertexPosition();
  vTextureCoord = filterTextureCoord();
  vFrameUv = aPosition;
}`;

const FILM_GRADE_FRAGMENT = `in vec2 vTextureCoord;
in vec2 vFrameUv;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform float uLiftBlacks;
uniform float uWarmth;
uniform float uSaturation;
uniform float uContrast;
uniform float uVignette;
uniform float uGrain;
uniform float uSeed;

float rand(vec2 co) {
  return fract(sin(dot(co.xy, vec2(12.9898, 78.233))) * 43758.5453);
}

void main() {
  vec4 tex = texture(uTexture, vTextureCoord);
  if (tex.a > 0.0) {
    tex.rgb /= tex.a;
  }

  vec3 c = tex.rgb;

  // Contrast around 0.5 midpoint
  c = (c - 0.5) * uContrast + 0.5;

  // Saturation via perceptual luma
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(luma), c, uSaturation);

  // Warmth shift (+ warm amber, - cool slate)
  c.r += uWarmth * 0.08;
  c.g += uWarmth * 0.02;
  c.b -= uWarmth * 0.09;

  // Lifted blacks for analog film shadow floor
  c = clamp(c, 0.0, 1.0);
  c = mix(vec3(uLiftBlacks, uLiftBlacks * 0.94, uLiftBlacks * 0.98), vec3(1.0), c);

  // Soft edge vignette
  if (uVignette > 0.001) {
    float dist = length(vFrameUv - 0.5);
    float vig = smoothstep(0.34, 0.88, dist) * uVignette;
    c *= max(0.0, 1.0 - vig);
  }

  // Deterministic per-frame procedural grain
  if (uGrain > 0.001) {
    float n = rand(gl_FragCoord.xy * 0.17 + vec2(uSeed * 19.7, uSeed * 37.3));
    c += (n - 0.5) * uGrain * 0.18;
  }

  c = clamp(c, 0.0, 1.0) * tex.a;
  finalColor = vec4(c, tex.a);
}`;

export interface FilmGradeParams {
  liftBlacks: number;
  warmth: number;
  saturation: number;
  contrast: number;
  vignette: number;
  grain: number;
  seed: number;
}

export class FilmGradeFilter extends Filter {
  constructor() {
    const glProgram = GlProgram.from({
      vertex: FILM_GRADE_VERTEX,
      fragment: FILM_GRADE_FRAGMENT,
      name: 'film-grade-filter',
      preferredVertexPrecision: 'highp',
      preferredFragmentPrecision: 'highp',
    });

    super({
      glProgram,
      resources: {
        gradeUniforms: new UniformGroup({
          uLiftBlacks: { value: 0.04, type: 'f32' },
          uWarmth: { value: 0.2, type: 'f32' },
          uSaturation: { value: 0.95, type: 'f32' },
          uContrast: { value: 1.04, type: 'f32' },
          uVignette: { value: 0.25, type: 'f32' },
          uGrain: { value: 0, type: 'f32' },
          uSeed: { value: 1, type: 'f32' },
        }),
      },
    });
  }

  setParams(params: FilmGradeParams): void {
    const u = this.resources.gradeUniforms.uniforms as {
      uLiftBlacks: number;
      uWarmth: number;
      uSaturation: number;
      uContrast: number;
      uVignette: number;
      uGrain: number;
      uSeed: number;
    };
    u.uLiftBlacks = params.liftBlacks;
    u.uWarmth = params.warmth;
    u.uSaturation = params.saturation;
    u.uContrast = params.contrast;
    u.uVignette = params.vignette;
    u.uGrain = params.grain;
    u.uSeed = params.seed;
  }
}
