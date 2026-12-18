import * as THREE from 'three';
import { getSharedUnitPlaneGeometry } from '../cards/PhotoCard';

const SMOKE_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy * 2.0, 0.9999, 1.0);
}
`;

const SMOKE_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;

uniform vec3 uInnerColor;
uniform vec3 uOuterColor;
uniform float uTime;
uniform float uSeed;
uniform float uHazeStrength;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 4; i++) {
    v += amp * noise(p);
    p *= 2.02;
    amp *= 0.5;
  }
  return v;
}

void main() {
  float radial = smoothstep(0.05, 0.95, length((vUv - 0.5) * vec2(1.3, 1.0)));
  vec3 base = mix(uInnerColor, uOuterColor, radial);

  vec2 q = vUv * vec2(3.2, 2.2) + vec2(uTime * 0.04, -uTime * 0.025) + vec2(uSeed * 0.71);
  float haze = fbm(q) * 0.65 + fbm(q * 1.7 - vec2(uTime * 0.03)) * 0.35;
  vec3 smokeTint = mix(uOuterColor, uInnerColor * 1.35, 0.55);
  vec3 col = mix(base, smokeTint, clamp(haze * uHazeStrength, 0.0, 0.55));

  gl_FragColor = vec4(col, 1.0);
}
`;

export class SmokeBackdrop {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.ShaderMaterial;

  constructor(innerColor = '#252A32', outerColor = '#0B0C0E', hazeStrength = 0.38) {
    this.material = new THREE.ShaderMaterial({
      vertexShader: SMOKE_VERT,
      fragmentShader: SMOKE_FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uInnerColor: { value: new THREE.Color(innerColor) },
        uOuterColor: { value: new THREE.Color(outerColor) },
        uTime: { value: 0 },
        uSeed: { value: 1 },
        uHazeStrength: { value: hazeStrength },
      },
    });
    this.mesh = new THREE.Mesh(getSharedUnitPlaneGeometry(), this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1000;
  }

  update(params: {
    innerColor?: string;
    outerColor?: string;
    timeSec?: number;
    seed?: number;
    hazeStrength?: number;
  }): void {
    const u = this.material.uniforms;
    if (params.innerColor !== undefined) (u.uInnerColor!.value as THREE.Color).set(params.innerColor);
    if (params.outerColor !== undefined) (u.uOuterColor!.value as THREE.Color).set(params.outerColor);
    if (params.timeSec !== undefined) u.uTime!.value = params.timeSec;
    if (params.seed !== undefined) u.uSeed!.value = params.seed;
    if (params.hazeStrength !== undefined) u.uHazeStrength!.value = params.hazeStrength;
  }

  dispose(): void {
    this.material.dispose();
  }
}
