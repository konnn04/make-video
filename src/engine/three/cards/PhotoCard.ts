import * as THREE from 'three';
import { clamp } from '@/lib/math';

let sharedUnitPlane: THREE.PlaneGeometry | null = null;

/**
 * Single shared 1x1 PlaneGeometry reused across all PhotoCard instances.
 * Borders and rounded corners are drawn procedurally inside the fragment shader.
 */
export function getSharedUnitPlaneGeometry(): THREE.PlaneGeometry {
  if (!sharedUnitPlane) {
    sharedUnitPlane = new THREE.PlaneGeometry(1, 1);
  }
  return sharedUnitPlane;
}

/**
 * Deterministic distance-based depth-of-field blur helper.
 * Monotonically non-decreasing with |z - focusZ|, bounded to [0, maxBlur].
 */
export function blurFor(
  z: number,
  focusZ: number,
  range: number,
  maxBlur = 1,
): number {
  const safeMax = Math.max(0, maxBlur);
  const d = Math.abs(z - focusZ);
  if (range <= 1e-6) {
    return d > 1e-6 ? safeMax : 0;
  }
  const u = clamp(d / range, 0, 1);
  const smooth = u * u * (3 - 2 * u);
  return smooth * safeMax;
}

const PHOTO_CARD_VERT = /* glsl */ `
out vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

/**
 * Single-pass PhotoCard fragment shader (GLSL3):
 * - Why mipmap textureLod + 9-tap ring is used instead of per-card blur FBOs:
 *   Generating hardware mipmaps once on upload lets every card sample blurred
 *   mip levels directly in 1 pass with zero extra render targets or VRAM churn.
 *   The 9-tap ring around textureLod smooths bilinear blockiness at high LODs.
 */
const PHOTO_CARD_FRAG = /* glsl */ `
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTex;
uniform float uHasTex;
uniform vec2 uTexSize;
uniform float uMaxLod;
uniform float uAspect;
uniform float uCornerRadiusFrac;
uniform float uBorderWidthFrac;
uniform vec3 uBorderColor;
uniform float uAlpha;
uniform float uDesat;
uniform float uBlur;
uniform float uBrightness;
uniform vec3 uTint;
uniform float uTintStrength;
uniform float uSoftEdge;
uniform vec2 uCropScale;
uniform vec2 uCropOffset;
uniform float uDebugDof;

float sdRoundedBox(vec2 p, vec2 halfSize, float radius) {
  vec2 q = abs(p) - halfSize + vec2(radius);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
}

vec4 sampleMipBlurred(vec2 uv, float blurNorm) {
  float lod = clamp(blurNorm, 0.0, 1.0) * uMaxLod;
  vec4 center = textureLod(uTex, uv, lod);
  if (blurNorm <= 0.015) {
    return center;
  }

  float mipScale = exp2(lod);
  vec2 stepUv = (mipScale / max(uTexSize, vec2(64.0))) * (0.65 + blurNorm * 1.45);
  vec4 acc = center * 0.24;
  float wEdge = 0.095;
  acc += textureLod(uTex, clamp(uv + vec2(stepUv.x, 0.0), 0.0, 1.0), lod) * wEdge;
  acc += textureLod(uTex, clamp(uv - vec2(stepUv.x, 0.0), 0.0, 1.0), lod) * wEdge;
  acc += textureLod(uTex, clamp(uv + vec2(0.0, stepUv.y), 0.0, 1.0), lod) * wEdge;
  acc += textureLod(uTex, clamp(uv - vec2(0.0, stepUv.y), 0.0, 1.0), lod) * wEdge;

  vec2 diag = stepUv * 0.7071;
  acc += textureLod(uTex, clamp(uv + vec2(diag.x, diag.y), 0.0, 1.0), lod) * wEdge;
  acc += textureLod(uTex, clamp(uv + vec2(-diag.x, diag.y), 0.0, 1.0), lod) * wEdge;
  acc += textureLod(uTex, clamp(uv + vec2(diag.x, -diag.y), 0.0, 1.0), lod) * wEdge;
  acc += textureLod(uTex, clamp(uv + vec2(-diag.x, -diag.y), 0.0, 1.0), lod) * wEdge;
  return acc;
}

void main() {
  vec2 halfSize = vec2(max(0.1, uAspect) * 0.5, 0.5);
  vec2 p = (vUv - 0.5) * vec2(max(0.1, uAspect), 1.0);
  float maxRadius = min(halfSize.x, halfSize.y);
  float radius = clamp(uCornerRadiusFrac, 0.0, maxRadius);

  float dOuter = sdRoundedBox(p, halfSize, radius);
  float aa = max(fwidth(dOuter), 0.002);
  float outerMask = 1.0 - smoothstep(-aa - uSoftEdge, aa, dOuter);
  if (outerMask <= 0.001 || uAlpha <= 0.001) {
    discard;
  }

  float borderW = clamp(uBorderWidthFrac, 0.0, 0.25) * max(0.1, uAspect);
  float photoMask = 1.0;
  if (borderW > 0.0001) {
    vec2 innerHalf = max(halfSize - vec2(borderW), vec2(0.005));
    float innerRadius = max(radius - borderW, 0.0);
    float dInner = sdRoundedBox(p, innerHalf, innerRadius);
    photoMask = 1.0 - smoothstep(-aa, aa, dInner);
  }

  vec2 cropUv = (vUv - 0.5) * uCropScale + 0.5 + uCropOffset;
  cropUv = clamp(cropUv, 0.0, 1.0);

  vec3 photoRgb = vec3(0.16, 0.19, 0.25);
  if (uHasTex > 0.5) {
    photoRgb = sampleMipBlurred(cropUv, uBlur).rgb;
  }

  float luma = dot(photoRgb, vec3(0.2126, 0.7152, 0.0722));
  photoRgb = mix(photoRgb, vec3(luma), clamp(uDesat, 0.0, 1.0));
  photoRgb *= uBrightness;
  photoRgb = mix(photoRgb, photoRgb * uTint, clamp(uTintStrength, 0.0, 1.0));

  vec3 finalRgb = mix(uBorderColor, photoRgb, photoMask);

  if (uDebugDof > 0.5) {
    vec3 sharpCol = vec3(0.13, 0.77, 0.37);
    vec3 midCol = vec3(0.96, 0.62, 0.04);
    vec3 farCol = vec3(0.93, 0.28, 0.60);
    float b = clamp(uBlur, 0.0, 1.0);
    vec3 heat = b < 0.5
      ? mix(sharpCol, midCol, b * 2.0)
      : mix(midCol, farCol, (b - 0.5) * 2.0);
    finalRgb = mix(finalRgb, heat, 0.72);
  }

  fragColor = vec4(finalRgb, outerMask * clamp(uAlpha, 0.0, 1.0));
}
`;

export interface PhotoCardStyleOptions {
  cornerRadiusFrac?: number;
  borderWidthFrac?: number;
  borderColor?: string;
  alpha?: number;
  desat?: number;
  blur?: number;
  brightness?: number;
  tint?: string;
  tintStrength?: number;
  softEdge?: number;
  cropScale?: [number, number];
  cropOffset?: [number, number];
  debugDof?: boolean;
}

export class PhotoCard {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  readonly material: THREE.ShaderMaterial;

  constructor(aspectRatio = 1.5) {
    this.material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: PHOTO_CARD_VERT,
      fragmentShader: PHOTO_CARD_FRAG,
      transparent: true,
      depthWrite: true,
      side: THREE.DoubleSide,
      uniforms: {
        uTex: { value: null },
        uHasTex: { value: 0 },
        uTexSize: { value: new THREE.Vector2(512, 512) },
        uMaxLod: { value: 5.0 },
        uAspect: { value: aspectRatio },
        uCornerRadiusFrac: { value: 0 },
        uBorderWidthFrac: { value: 0 },
        uBorderColor: { value: new THREE.Color('#FFFFFF') },
        uAlpha: { value: 1 },
        uDesat: { value: 0 },
        uBlur: { value: 0 },
        uBrightness: { value: 1 },
        uTint: { value: new THREE.Color('#FFFFFF') },
        uTintStrength: { value: 0 },
        uSoftEdge: { value: 0 },
        uCropScale: { value: new THREE.Vector2(1, 1) },
        uCropOffset: { value: new THREE.Vector2(0, 0) },
        uDebugDof: { value: 0 },
      },
    });

    this.mesh = new THREE.Mesh(getSharedUnitPlaneGeometry(), this.material);
    this.mesh.frustumCulled = true;
  }

  setDimensions(width: number, height: number): void {
    const safeH = Math.max(0.001, height);
    const safeW = Math.max(0.001, width);
    this.mesh.scale.set(safeW, safeH, 1);
    this.material.uniforms.uAspect!.value = safeW / safeH;
  }

  setTexture(texture: THREE.Texture | null, texWidth = 512, texHeight = 512): void {
    this.material.uniforms.uTex!.value = texture;
    this.material.uniforms.uHasTex!.value = texture ? 1 : 0;
    this.material.uniforms.uTexSize!.value.set(texWidth, texHeight);
    const maxDim = Math.max(64, texWidth, texHeight);
    this.material.uniforms.uMaxLod!.value = Math.min(6.5, Math.max(1, Math.log2(maxDim) - 3));
  }

  setStyle(style: PhotoCardStyleOptions): void {
    const u = this.material.uniforms;
    if (style.cornerRadiusFrac !== undefined) u.uCornerRadiusFrac!.value = style.cornerRadiusFrac;
    if (style.borderWidthFrac !== undefined) u.uBorderWidthFrac!.value = style.borderWidthFrac;
    if (style.borderColor !== undefined) (u.uBorderColor!.value as THREE.Color).set(style.borderColor);
    if (style.alpha !== undefined) u.uAlpha!.value = style.alpha;
    if (style.desat !== undefined) u.uDesat!.value = style.desat;
    if (style.blur !== undefined) u.uBlur!.value = style.blur;
    if (style.brightness !== undefined) u.uBrightness!.value = style.brightness;
    if (style.tint !== undefined) (u.uTint!.value as THREE.Color).set(style.tint);
    if (style.tintStrength !== undefined) u.uTintStrength!.value = style.tintStrength;
    if (style.softEdge !== undefined) u.uSoftEdge!.value = style.softEdge;
    if (style.cropScale !== undefined) {
      (u.uCropScale!.value as THREE.Vector2).set(style.cropScale[0], style.cropScale[1]);
    }
    if (style.cropOffset !== undefined) {
      (u.uCropOffset!.value as THREE.Vector2).set(style.cropOffset[0], style.cropOffset[1]);
    }
    if (style.debugDof !== undefined) u.uDebugDof!.value = style.debugDof ? 1 : 0;
  }

  dispose(): void {
    this.material.dispose();
  }
}
