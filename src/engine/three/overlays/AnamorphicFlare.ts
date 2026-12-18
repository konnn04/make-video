import * as THREE from 'three';
import { getSharedUnitPlaneGeometry } from '../cards/PhotoCard';

const FLARE_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy * 2.0, 0.0, 1.0);
}
`;

const FLARE_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;

uniform vec3 uColor;
uniform float uIntensity;
uniform float uYNorm;
uniform float uXNorm;
uniform float uOpacity;
uniform float uTime;

void main() {
  if (uOpacity <= 0.001 || uIntensity <= 0.001) discard;

  float dy = vUv.y - uYNorm;
  float dx = vUv.x - uXNorm;

  // Tight horizontal anamorphic core + wider secondary halo
  float streakSharp = exp(-(dy * dy) * 3200.0) * exp(-(dx * dx) * 1.9);
  float streakWide = exp(-(dy * dy) * 420.0) * exp(-(dx * dx) * 0.85) * 0.45;

  // Subtle horizontal ghost nodes along the streak axis
  float g1 = exp(-pow(vUv.x - (0.5 - (uXNorm - 0.5) * 0.65), 2.0) * 90.0) * exp(-(dy * dy) * 1400.0) * 0.35;
  float g2 = exp(-pow(vUv.x - (0.5 + (uXNorm - 0.5) * 0.85), 2.0) * 140.0) * exp(-(dy * dy) * 1800.0) * 0.25;
  float pulse = 0.92 + 0.08 * sin(uTime * 1.8);

  float energy = (streakSharp + streakWide + g1 + g2) * uIntensity * uOpacity * pulse;
  vec3 coreWhite = mix(uColor, vec3(1.0), clamp(streakSharp * 0.75, 0.0, 1.0));
  gl_FragColor = vec4(coreWhite * energy, clamp(energy, 0.0, 1.0));
}
`;

export class AnamorphicFlareOverlay {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.ShaderMaterial;

  constructor(color = '#4D7EC7', intensity = 0.85) {
    this.material = new THREE.ShaderMaterial({
      vertexShader: FLARE_VERT,
      fragmentShader: FLARE_FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uColor: { value: new THREE.Color(color) },
        uIntensity: { value: intensity },
        uYNorm: { value: 0.5 },
        uXNorm: { value: 0.5 },
        uOpacity: { value: 1 },
        uTime: { value: 0 },
      },
    });
    this.mesh = new THREE.Mesh(getSharedUnitPlaneGeometry(), this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 920;
  }

  update(params: {
    color?: string;
    intensity?: number;
    yNorm?: number;
    xNorm?: number;
    opacity?: number;
    timeSec?: number;
  }): void {
    const u = this.material.uniforms;
    if (params.color !== undefined) (u.uColor!.value as THREE.Color).set(params.color);
    if (params.intensity !== undefined) u.uIntensity!.value = params.intensity;
    if (params.yNorm !== undefined) u.uYNorm!.value = params.yNorm;
    if (params.xNorm !== undefined) u.uXNorm!.value = params.xNorm;
    if (params.opacity !== undefined) u.uOpacity!.value = params.opacity;
    if (params.timeSec !== undefined) u.uTime!.value = params.timeSec;
    this.mesh.visible = (u.uOpacity!.value as number) > 0.002 && (u.uIntensity!.value as number) > 0.002;
  }

  dispose(): void {
    this.material.dispose();
  }
}
