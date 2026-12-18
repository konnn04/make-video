import * as THREE from 'three';
import { createSeededRng } from '@/lib/math';

const DUST_VERT = /* glsl */ `
attribute vec3 aDrift;
attribute float aSize;
attribute float aPhase;

uniform float uTime;
uniform float uPixelRatioHeight;

varying float vAlpha;

void main() {
  vec3 pos = position;
  pos.x += sin(uTime * aDrift.x + aPhase) * 0.45;
  pos.y += cos(uTime * aDrift.y + aPhase * 1.3) * 0.35;
  pos.z += sin(uTime * aDrift.z + aPhase * 0.7) * 0.55;

  vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mvPos;

  float dist = max(1.0, -mvPos.z);
  gl_PointSize = clamp((aSize * uPixelRatioHeight) / dist, 2.0, 26.0);
  vAlpha = 0.25 + 0.55 * (0.5 + 0.5 * sin(uTime * 1.1 + aPhase * 2.1));
}
`;

const DUST_FRAG = /* glsl */ `
precision highp float;

uniform vec3 uColor;
uniform float uOpacity;
varying float vAlpha;

void main() {
  vec2 c = gl_PointCoord - 0.5;
  float r = length(c);
  if (r > 0.5) discard;
  float soft = smoothstep(0.5, 0.08, r);
  gl_FragColor = vec4(uColor, soft * vAlpha * uOpacity);
}
`;

export class DustOverlay {
  readonly points: THREE.Points;
  readonly material: THREE.ShaderMaterial;
  readonly geometry: THREE.BufferGeometry;

  constructor(options: {
    count?: number;
    seed?: number;
    bounds?: [number, number, number];
    zCenter?: number;
    color?: string;
    opacity?: number;
  } = {}) {
    const count = Math.max(20, Math.min(60, options.count ?? 42));
    const seed = options.seed ?? 707;
    const bounds = options.bounds ?? [14, 8, 16];
    const zCenter = options.zCenter ?? 0;

    const rng = createSeededRng(seed);
    const positions = new Float32Array(count * 3);
    const drift = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);

    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = (rng() - 0.5) * bounds[0];
      positions[i * 3 + 1] = (rng() - 0.5) * bounds[1];
      positions[i * 3 + 2] = zCenter + (rng() - 0.5) * bounds[2];

      drift[i * 3] = 0.25 + rng() * 0.55;
      drift[i * 3 + 1] = 0.2 + rng() * 0.45;
      drift[i * 3 + 2] = 0.15 + rng() * 0.4;

      sizes[i] = 0.04 + rng() * 0.11;
      phases[i] = rng() * Math.PI * 2;
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.geometry.setAttribute('aDrift', new THREE.BufferAttribute(drift, 3));
    this.geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    this.geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    this.material = new THREE.ShaderMaterial({
      vertexShader: DUST_VERT,
      fragmentShader: DUST_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatioHeight: { value: 540 },
        uColor: { value: new THREE.Color(options.color ?? '#FDE6B8') },
        uOpacity: { value: options.opacity ?? 0.55 },
      },
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
  }

  update(timeSec: number, frameHeightPx: number, opacity?: number): void {
    this.material.uniforms.uTime!.value = timeSec;
    this.material.uniforms.uPixelRatioHeight!.value = frameHeightPx;
    if (opacity !== undefined) {
      this.material.uniforms.uOpacity!.value = opacity;
    }
    this.points.visible = (this.material.uniforms.uOpacity!.value as number) > 0.002;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
