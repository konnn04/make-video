import { Filter, GlProgram, UniformGroup } from 'pixi.js';
import { clamp, lerp } from '@/lib/math';
import {
  evaluateEnvelopeAt,
  FX_FILTER_VERTEX,
  GLSL_MIRROR_SAMPLE_HELPERS,
  type FxEnvelope,
} from './fxCommon';

export interface MirrorTileParams {
  /** Number of mirrored tiles per axis (e.g. 3 for 3x3 kaleidoscope whip). */
  tiles?: number;
  scale?: number;
  rotationDeg?: number;
  offset?: [number, number];
  aspectRatio?: number;
  envelope?: FxEnvelope;
}

export interface MirrorTileUniforms {
  tiles: number;
  scale: number;
  rotationRad: number;
  offset: [number, number];
  aspect: number;
  active: boolean;
}

const MIRROR_TILE_FRAG = /* glsl */ `
in vec2 vTextureCoord;
in vec2 vFrameUv;
in vec2 vMaxUv;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform float uTiles;
uniform float uScale;
uniform float uRotationRad;
uniform vec2 uOffset;
uniform float uAspect;

${GLSL_MIRROR_SAMPLE_HELPERS}

void main(void) {
  vec2 p = vFrameUv - 0.5;
  p.x *= uAspect;

  float c = cos(uRotationRad);
  float s = sin(uRotationRad);
  p = mat2(c, -s, s, c) * p;
  p /= max(0.08, uScale);
  p.x /= uAspect;

  vec2 uv = (p + 0.5) * max(1.0, uTiles) + uOffset;

  // Classic abs(mod(uv * k, 2.0) - 1.0) mirrored UV tiling with safe positive modulo
  vec2 m = mod(uv, 2.0);
  m = mix(m, m + 2.0, step(m, vec2(0.0)));
  vec2 tiledUv = clamp(abs(m - 1.0), vec2(0.0005), vec2(0.9995));

  // When tiles == 1 and rotation == 0 and offset == 0 and scale == 1, preserve exact orientation
  // Note: abs((uv) - 1.0) mirrors when in [0,1]; 1.0 - abs(m - 1.0) preserves upright center tile!
  vec2 uprightMirrorUv = clamp(1.0 - abs(m - 1.0), vec2(0.0005), vec2(0.9995));
  finalColor = texture(uTexture, mix(tiledUv, uprightMirrorUv, 1.0) * vMaxUv);
}
`;

export function applyMirrorTileAt(
  t: number,
  params: MirrorTileParams,
  _seed = 0,
): MirrorTileUniforms {
  const env = evaluateEnvelopeAt(t, params.envelope);
  const targetTiles = clamp(params.tiles ?? 1, 1, 9);
  const targetScale = clamp(params.scale ?? 1, 0.15, 4);
  const targetRot = params.rotationDeg ?? 0;
  const ox = (params.offset?.[0] ?? 0) * env;
  const oy = (params.offset?.[1] ?? 0) * env;

  const tiles = lerp(1, targetTiles, env);
  const scale = lerp(1, targetScale, env);
  const rotDeg = targetRot * env;
  const rotationRad = (rotDeg * Math.PI) / 180;

  const isIdentity =
    Math.abs(tiles - 1) < 0.001 &&
    Math.abs(scale - 1) < 0.001 &&
    Math.abs(rotationRad) < 0.001 &&
    Math.hypot(ox, oy) < 0.0005;

  return {
    tiles,
    scale,
    rotationRad,
    offset: [ox, oy],
    aspect: clamp(params.aspectRatio ?? 16 / 9, 0.25, 4),
    active: !isIdentity,
  };
}

export class MirrorTileFilter extends Filter {
  constructor() {
    const glProgram = GlProgram.from({
      vertex: FX_FILTER_VERTEX,
      fragment: MIRROR_TILE_FRAG,
      name: 'fx-mirror-tile',
      preferredVertexPrecision: 'highp',
      preferredFragmentPrecision: 'highp',
    });

    super({
      glProgram,
      resources: {
        mirrorUniforms: new UniformGroup({
          uTiles: { value: 1, type: 'f32' },
          uScale: { value: 1, type: 'f32' },
          uRotationRad: { value: 0, type: 'f32' },
          uOffset: { value: new Float32Array([0, 0]), type: 'vec2<f32>' },
          uAspect: { value: 16 / 9, type: 'f32' },
        }),
      },
    });
  }

  setUniforms(u: MirrorTileUniforms): void {
    const group = this.resources.mirrorUniforms.uniforms as {
      uTiles: number;
      uScale: number;
      uRotationRad: number;
      uOffset: Float32Array;
      uAspect: number;
    };
    group.uTiles = u.tiles;
    group.uScale = u.scale;
    group.uRotationRad = u.rotationRad;
    group.uOffset[0] = u.offset[0];
    group.uOffset[1] = u.offset[1];
    group.uAspect = u.aspect;
  }
}
