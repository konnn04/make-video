import * as THREE from 'three';
import { getSharedUnitPlaneGeometry } from '../cards/PhotoCard';

const LEAK_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy * 2.0, 0.0, 1.0);
}
`;

const LEAK_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;

uniform vec3 uColor;
uniform vec3 uSecondaryColor;
uniform float uIntensity;
uniform float uTime;
uniform float uSeed;
uniform float uEdgeBias;

float blob(vec2 uv, vec2 center, vec2 radii, float angle) {
  vec2 d = uv - center;
  float c = cos(angle);
  float s = sin(angle);
  vec2 rot = vec2(c * d.x - s * d.y, s * d.x + c * d.y) / max(radii, vec2(0.05));
  return exp(-dot(rot, rot) * 2.2);
}

void main() {
  if (uIntensity <= 0.001) discard;

  float t = uTime * 0.45 + uSeed * 3.17;
  vec2 c1 = vec2(0.12 + sin(t * 0.8) * 0.14 + uEdgeBias * 0.65, 0.25 + cos(t * 0.6) * 0.18);
  vec2 c2 = vec2(0.86 + cos(t * 0.7) * 0.12 - uEdgeBias * 0.55, 0.74 + sin(t * 0.5) * 0.22);
  vec2 c3 = vec2(0.48 + sin(t * 0.55) * 0.28, 0.12 + cos(t * 0.9) * 0.15);

  float b1 = blob(vUv, c1, vec2(0.42, 0.55), 0.35 + sin(t * 0.3) * 0.25);
  float b2 = blob(vUv, c2, vec2(0.38, 0.48), -0.45 + cos(t * 0.4) * 0.2);
  float b3 = blob(vUv, c3, vec2(0.50, 0.28), 0.15);

  vec3 col = uColor * (b1 * 0.85 + b3 * 0.45) + uSecondaryColor * (b2 * 0.8);
  float strength = clamp(uIntensity, 0.0, 2.0);
  gl_FragColor = vec4(col * strength, clamp((b1 + b2 + b3) * 0.45 * strength, 0.0, 1.0));
}
`;

export class LightLeakOverlay {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.ShaderMaterial;

  constructor(color = '#F29938', secondaryColor = '#FFD180', intensity = 0.35) {
    this.material = new THREE.ShaderMaterial({
      vertexShader: LEAK_VERT,
      fragmentShader: LEAK_FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uColor: { value: new THREE.Color(color) },
        uSecondaryColor: { value: new THREE.Color(secondaryColor) },
        uIntensity: { value: intensity },
        uTime: { value: 0 },
        uSeed: { value: 1 },
        uEdgeBias: { value: 0 },
      },
    });
    this.mesh = new THREE.Mesh(getSharedUnitPlaneGeometry(), this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 930;
  }

  update(params: {
    color?: string;
    secondaryColor?: string;
    intensity?: number;
    timeSec?: number;
    seed?: number;
    edgeBias?: number;
  }): void {
    const u = this.material.uniforms;
    if (params.color !== undefined) (u.uColor!.value as THREE.Color).set(params.color);
    if (params.secondaryColor !== undefined) {
      (u.uSecondaryColor!.value as THREE.Color).set(params.secondaryColor);
    }
    if (params.intensity !== undefined) u.uIntensity!.value = params.intensity;
    if (params.timeSec !== undefined) u.uTime!.value = params.timeSec;
    if (params.seed !== undefined) u.uSeed!.value = params.seed;
    if (params.edgeBias !== undefined) u.uEdgeBias!.value = params.edgeBias;
    this.mesh.visible = (u.uIntensity!.value as number) > 0.002;
  }

  dispose(): void {
    this.material.dispose();
  }
}
