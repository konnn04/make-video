import { Filter, GlProgram, UniformGroup } from 'pixi.js';
import { DEFAULT_FILTER_VERTEX } from './defaultVertex';

const GLITCH_FRAGMENT = `in vec2 vTextureCoord;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform float uIntensity;
uniform float uSeed;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  if (uIntensity <= 0.001) {
    finalColor = texture(uTexture, vTextureCoord);
    return;
  }

  float band = floor(vTextureCoord.y * 28.0);
  float bandNoise = hash12(vec2(band, floor(uSeed * 120.0)));
  float shift = (bandNoise - 0.5) * 0.06 * uIntensity;
  float split = 0.018 * uIntensity;

  vec2 uvR = clamp(vec2(vTextureCoord.x + shift + split, vTextureCoord.y), 0.0, 1.0);
  vec2 uvG = clamp(vec2(vTextureCoord.x + shift, vTextureCoord.y), 0.0, 1.0);
  vec2 uvB = clamp(vec2(vTextureCoord.x + shift - split, vTextureCoord.y), 0.0, 1.0);

  float r = texture(uTexture, uvR).r;
  vec4 gSample = texture(uTexture, uvG);
  float b = texture(uTexture, uvB).b;

  finalColor = vec4(r, gSample.g, b, gSample.a);
}`;

export class GlitchRgbSplitFilter extends Filter {
  constructor() {
    const glProgram = GlProgram.from({
      vertex: DEFAULT_FILTER_VERTEX,
      fragment: GLITCH_FRAGMENT,
      name: 'glitch-rgb-split-filter',
      preferredVertexPrecision: 'highp',
      preferredFragmentPrecision: 'highp',
    });

    super({
      glProgram,
      resources: {
        glitchUniforms: new UniformGroup({
          uIntensity: { value: 0, type: 'f32' },
          uSeed: { value: 0, type: 'f32' },
        }),
      },
    });
  }

  setParams(intensity: number, seed: number): void {
    const uniforms = this.resources.glitchUniforms.uniforms as {
      uIntensity: number;
      uSeed: number;
    };
    uniforms.uIntensity = intensity;
    uniforms.uSeed = seed;
  }
}
