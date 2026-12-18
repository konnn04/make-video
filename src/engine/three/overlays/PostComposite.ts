import * as THREE from 'three';
import { getSharedUnitPlaneGeometry } from '../cards/PhotoCard';

const COMPOSITE_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy * 2.0, 0.0, 1.0);
}
`;

/**
 * Single optional final composite pass:
 * - Subtle bloom-lite glow around bright highlights (4 diagonal taps)
 * - Global vignette
 * - White flash additive overlay (used e.g. on mosaic-wall outro transition)
 */
const COMPOSITE_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;

uniform sampler2D uSceneTex;
uniform vec2 uTexelSize;
uniform float uBloomIntensity;
uniform float uVignetteStrength;
uniform vec3 uVignetteColor;
uniform float uFlashAlpha;
uniform float uFadeToBlack;

void main() {
  vec4 base = texture2D(uSceneTex, vUv);
  vec3 col = base.rgb;

  if (uBloomIntensity > 0.001) {
    vec2 d = uTexelSize * 3.5;
    vec3 b0 = texture2D(uSceneTex, clamp(vUv + vec2(d.x, d.y), 0.0, 1.0)).rgb;
    vec3 b1 = texture2D(uSceneTex, clamp(vUv + vec2(-d.x, d.y), 0.0, 1.0)).rgb;
    vec3 b2 = texture2D(uSceneTex, clamp(vUv + vec2(d.x, -d.y), 0.0, 1.0)).rgb;
    vec3 b3 = texture2D(uSceneTex, clamp(vUv + vec2(-d.x, -d.y), 0.0, 1.0)).rgb;
    vec3 avg = (b0 + b1 + b2 + b3) * 0.25;
    float lum = dot(avg, vec3(0.2126, 0.7152, 0.0722));
    vec3 bloom = max(avg - 0.72, 0.0) * smoothstep(0.65, 1.0, lum);
    col += bloom * uBloomIntensity;
  }

  if (uVignetteStrength > 0.001) {
    float dist = length((vUv - 0.5) * vec2(1.18, 1.0));
    float vig = smoothstep(0.38, 0.94, dist) * clamp(uVignetteStrength, 0.0, 1.0);
    col = mix(col, uVignetteColor, vig);
  }

  col = mix(col, vec3(1.0), clamp(uFlashAlpha, 0.0, 1.0));
  col *= (1.0 - clamp(uFadeToBlack, 0.0, 1.0));

  gl_FragColor = vec4(col, 1.0);
}
`;

export class PostCompositePass {
  private target: THREE.WebGLRenderTarget;
  private readonly postScene: THREE.Scene;
  private readonly postCamera: THREE.OrthographicCamera;
  private readonly material: THREE.ShaderMaterial;
  private readonly quad: THREE.Mesh;

  constructor(width: number, height: number) {
    this.target = new THREE.WebGLRenderTarget(Math.max(2, width), Math.max(2, height), {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      type: THREE.UnsignedByteType,
      colorSpace: THREE.SRGBColorSpace,
    });

    this.material = new THREE.ShaderMaterial({
      vertexShader: COMPOSITE_VERT,
      fragmentShader: COMPOSITE_FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uSceneTex: { value: this.target.texture },
        uTexelSize: { value: new THREE.Vector2(1 / Math.max(2, width), 1 / Math.max(2, height)) },
        uBloomIntensity: { value: 0.2 },
        uVignetteStrength: { value: 0.0 },
        uVignetteColor: { value: new THREE.Color('#0B0C0E') },
        uFlashAlpha: { value: 0.0 },
        uFadeToBlack: { value: 0.0 },
      },
    });

    this.postScene = new THREE.Scene();
    this.postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(getSharedUnitPlaneGeometry(), this.material);
    this.quad.frustumCulled = false;
    this.postScene.add(this.quad);
  }

  resize(width: number, height: number): void {
    const w = Math.max(2, Math.round(width));
    const h = Math.max(2, Math.round(height));
    this.target.setSize(w, h);
    (this.material.uniforms.uTexelSize!.value as THREE.Vector2).set(1 / w, 1 / h);
  }

  render(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    params: {
      bloomIntensity?: number;
      vignetteStrength?: number;
      vignetteColor?: string;
      flashAlpha?: number;
      fadeToBlack?: number;
    } = {},
  ): void {
    const u = this.material.uniforms;
    if (params.bloomIntensity !== undefined) u.uBloomIntensity!.value = params.bloomIntensity;
    if (params.vignetteStrength !== undefined) u.uVignetteStrength!.value = params.vignetteStrength;
    if (params.vignetteColor !== undefined) {
      (u.uVignetteColor!.value as THREE.Color).set(params.vignetteColor);
    }
    if (params.flashAlpha !== undefined) u.uFlashAlpha!.value = params.flashAlpha;
    if (params.fadeToBlack !== undefined) u.uFadeToBlack!.value = params.fadeToBlack;

    const prevTarget = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(prevTarget);
    renderer.render(this.postScene, this.postCamera);
  }

  dispose(): void {
    this.target.dispose();
    this.material.dispose();
  }
}
