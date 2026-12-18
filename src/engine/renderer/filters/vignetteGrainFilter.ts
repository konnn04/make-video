import { Filter, GlProgram, UniformGroup } from 'pixi.js';

const VIGNETTE_VERTEX = `in vec2 aPosition;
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

const VIGNETTE_GRAIN_FRAGMENT = `in vec2 vTextureCoord;
in vec2 vFrameUv;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform float uGrain;
uniform float uVignette;
uniform float uSeed;

float rand(vec2 co) {
  return fract(sin(dot(co.xy, vec2(12.9898, 78.233))) * 43758.5453);
}

void main() {
  vec4 color = texture(uTexture, vTextureCoord);
  if (color.a > 0.0) {
    color.rgb /= color.a;
  }

  vec2 centered = vFrameUv - 0.5;
  float dist = length(centered);
  float vig = smoothstep(0.32, 0.85, dist) * uVignette;
  color.rgb *= max(0.0, 1.0 - vig);

  if (uGrain > 0.001) {
    float n = rand(gl_FragCoord.xy * 0.13 + vec2(uSeed * 17.3, uSeed * 43.1));
    color.rgb += (n - 0.5) * uGrain * 0.25;
  }

  color.rgb = clamp(color.rgb, 0.0, 1.0) * color.a;
  finalColor = color;
}`;

export class VignetteGrainFilter extends Filter {
  constructor() {
    const glProgram = GlProgram.from({
      vertex: VIGNETTE_VERTEX,
      fragment: VIGNETTE_GRAIN_FRAGMENT,
      name: 'vignette-grain-filter',
      preferredVertexPrecision: 'highp',
      preferredFragmentPrecision: 'highp',
    });

    super({
      glProgram,
      resources: {
        vignetteUniforms: new UniformGroup({
          uGrain: { value: 0, type: 'f32' },
          uVignette: { value: 0, type: 'f32' },
          uSeed: { value: 1, type: 'f32' },
        }),
      },
    });
  }

  setParams(grain: number, vignette: number, seed: number): void {
    const uniforms = this.resources.vignetteUniforms.uniforms as {
      uGrain: number;
      uVignette: number;
      uSeed: number;
    };
    uniforms.uGrain = grain;
    uniforms.uVignette = vignette;
    uniforms.uSeed = seed;
  }
}
