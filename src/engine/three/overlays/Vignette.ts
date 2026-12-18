import * as THREE from 'three';
import { getSharedUnitPlaneGeometry } from '../cards/PhotoCard';

const VIGNETTE_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy * 2.0, 0.0, 1.0);
}
`;

const VIGNETTE_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;

uniform vec3 uColor;
uniform float uInnerRadius;
uniform float uOuterRadius;
uniform float uStrength;

void main() {
  if (uStrength <= 0.001) discard;
  vec2 centered = (vUv - 0.5) * vec2(1.18, 1.0);
  float dist = length(centered);
  float vig = smoothstep(uInnerRadius, uOuterRadius, dist) * clamp(uStrength, 0.0, 1.0);
  gl_FragColor = vec4(uColor, vig);
}
`;

export class VignetteOverlay {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.ShaderMaterial;

  constructor(color = '#0B0C0E', strength = 0.65, innerRadius = 0.36, outerRadius = 0.92) {
    this.material = new THREE.ShaderMaterial({
      vertexShader: VIGNETTE_VERT,
      fragmentShader: VIGNETTE_FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uColor: { value: new THREE.Color(color) },
        uInnerRadius: { value: innerRadius },
        uOuterRadius: { value: outerRadius },
        uStrength: { value: strength },
      },
    });
    this.mesh = new THREE.Mesh(getSharedUnitPlaneGeometry(), this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 950;
  }

  update(params: {
    color?: string;
    strength?: number;
    innerRadius?: number;
    outerRadius?: number;
  }): void {
    const u = this.material.uniforms;
    if (params.color !== undefined) (u.uColor!.value as THREE.Color).set(params.color);
    if (params.strength !== undefined) u.uStrength!.value = params.strength;
    if (params.innerRadius !== undefined) u.uInnerRadius!.value = params.innerRadius;
    if (params.outerRadius !== undefined) u.uOuterRadius!.value = params.outerRadius;
    this.mesh.visible = (u.uStrength!.value as number) > 0.002;
  }

  dispose(): void {
    this.material.dispose();
  }
}
