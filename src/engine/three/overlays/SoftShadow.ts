import * as THREE from 'three';
import { clamp } from '@/lib/math';
import { getSharedUnitPlaneGeometry } from '../cards/PhotoCard';

const SHADOW_INSTANCED_VERT = /* glsl */ `
attribute vec4 aShadowParams; // x = cornerRadiusFrac, y = blurFrac, z = opacity, w = aspect
varying vec2 vUv;
varying vec4 vParams;

void main() {
  vUv = uv;
  vParams = aShadowParams;
  vec4 worldPos = instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const SHADOW_INSTANCED_FRAG = /* glsl */ `
precision highp float;

varying vec2 vUv;
varying vec4 vParams;

uniform vec3 uShadowColor;

float sdRoundedBox(vec2 p, vec2 halfSize, float radius) {
  vec2 q = abs(p) - halfSize + vec2(radius);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
}

void main() {
  float cornerR = vParams.x;
  float blurFrac = max(0.01, vParams.y);
  float opacity = vParams.z;
  float aspect = max(0.1, vParams.w);

  if (opacity <= 0.001) discard;

  // Pad inner box inward so soft falloff fits inside the unit quad cleanly
  float pad = blurFrac * 1.15;
  vec2 halfSize = max(vec2(aspect * 0.5, 0.5) - vec2(pad), vec2(0.05));
  vec2 p = (vUv - 0.5) * vec2(aspect, 1.0);
  float r = clamp(cornerR, 0.0, min(halfSize.x, halfSize.y));

  float d = sdRoundedBox(p, halfSize, r);
  float falloff = 1.0 - smoothstep(-blurFrac * 0.25, blurFrac * 1.15, d);
  float alpha = falloff * falloff * opacity;
  if (alpha <= 0.001) discard;

  gl_FragColor = vec4(uShadowColor, alpha);
}
`;

export interface ShadowInstanceUpdate {
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  heightAboveWall: number;
  cornerRadiusFrac?: number;
  opacity?: number;
}

/**
 * Renders up to maxInstances SDF blurred rounded-rect shadows in 1 draw call.
 * Offset and blur shrink smoothly as heightAboveWall approaches 0.
 */
export class InstancedSoftShadowBatch {
  readonly mesh: THREE.InstancedMesh;
  private readonly material: THREE.ShaderMaterial;
  private readonly paramArray: Float32Array;
  private readonly paramAttr: THREE.InstancedBufferAttribute;
  private readonly maxInstances: number;
  private readonly dummy = new THREE.Object3D();

  constructor(maxInstances = 128, shadowColor = '#000000') {
    this.maxInstances = maxInstances;
    this.paramArray = new Float32Array(maxInstances * 4);
    this.paramAttr = new THREE.InstancedBufferAttribute(this.paramArray, 4);
    this.paramAttr.setUsage(THREE.DynamicDrawUsage);

    const geom = getSharedUnitPlaneGeometry().clone();
    geom.setAttribute('aShadowParams', this.paramAttr);

    this.material = new THREE.ShaderMaterial({
      vertexShader: SHADOW_INSTANCED_VERT,
      fragmentShader: SHADOW_INSTANCED_FRAG,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uShadowColor: { value: new THREE.Color(shadowColor) },
      },
    });

    this.mesh = new THREE.InstancedMesh(geom, this.material, maxInstances);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
  }

  update(items: ShadowInstanceUpdate[]): void {
    const count = Math.min(items.length, this.maxInstances);
    this.mesh.count = count;

    for (let i = 0; i < count; i += 1) {
      const item = items[i]!;
      const hNorm = clamp(item.heightAboveWall, 0, 1);
      // Blur radius shrinks from ~40px equivalent (0.28) to ~4px (0.04) as card lands
      const blurFrac = 0.04 + hNorm * 0.24;
      const offsetX = (0.02 + hNorm * 0.16) * item.width;
      const offsetY = -(0.025 + hNorm * 0.18) * item.height;
      const padScale = 1 + blurFrac * 2.1;

      this.dummy.position.set(item.x + offsetX, item.y + offsetY, item.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(item.width * padScale, item.height * padScale, 1);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);

      const base = i * 4;
      this.paramArray[base] = item.cornerRadiusFrac ?? 0.02;
      this.paramArray[base + 1] = blurFrac;
      this.paramArray[base + 2] = (item.opacity ?? 0.36) * (1 - hNorm * 0.45);
      this.paramArray[base + 3] = Math.max(0.1, item.width / Math.max(0.001, item.height));
    }

    this.mesh.instanceMatrix.needsUpdate = true;
    this.paramAttr.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
