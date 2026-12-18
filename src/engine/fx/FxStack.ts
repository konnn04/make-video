import { Container, type Filter, type Renderer, RenderTexture, Sprite, Texture } from 'pixi.js';
import {
  applyBlockGlitchAt,
  BlockGlitchFilter,
  type BlockGlitchParams,
} from './blockGlitch';
import {
  applyDirectionalBlurAt,
  DirectionalBlurFilter,
  type DirectionalBlurParams,
} from './directionalBlur';
import { applyDuotoneAt, DuotoneFilter, type DuotoneParams } from './duotone';
import type { FxQuality } from './fxCommon';
import { applyMirrorTileAt, MirrorTileFilter, type MirrorTileParams } from './mirrorTile';
import {
  applyRadialZoomBlurAt,
  RadialZoomBlurFilter,
  type RadialZoomBlurParams,
} from './radialZoomBlur';
import { applyRgbSplitAt, RgbSplitFilter, type RgbSplitParams } from './rgbSplit';
import {
  applySliceDisplaceAt,
  SliceDisplaceFilter,
  type SliceDisplaceParams,
} from './sliceDisplace';
import {
  applyVignetteGrainAt,
  FxVignetteGrainFilter,
  type VignetteGrainParams,
} from './vignetteGrain';

export type FxLayerSpec =
  | { kind: 'duotone'; params: DuotoneParams }
  | { kind: 'mirrorTile'; params: MirrorTileParams }
  | { kind: 'sliceDisplace'; params: SliceDisplaceParams }
  | { kind: 'blockGlitch'; params: BlockGlitchParams }
  | { kind: 'radialZoomBlur'; params: RadialZoomBlurParams }
  | { kind: 'directionalBlur'; params: DirectionalBlurParams }
  | { kind: 'rgbSplit'; params: RgbSplitParams }
  | { kind: 'vignetteGrain'; params: VignetteGrainParams };

const FX_SORT_ORDER: Record<FxLayerSpec['kind'], number> = {
  duotone: 10,
  mirrorTile: 20,
  sliceDisplace: 30,
  blockGlitch: 40,
  radialZoomBlur: 50,
  directionalBlur: 60,
  rgbSplit: 70,
  vignetteGrain: 80,
};

export function sortFxSpecs(specs: FxLayerSpec[]): FxLayerSpec[] {
  return [...specs].sort((a, b) => FX_SORT_ORDER[a.kind] - FX_SORT_ORDER[b.kind]);
}

export interface FxStackEvaluateOptions {
  timeSec: number;
  seed: number;
  width: number;
  height: number;
  quality: FxQuality;
  /** Only honored when quality === 'preview'; export never degrades. */
  degraded?: boolean;
  expandContainerPadding?: boolean;
}

/**
 * Reusable post-FX stack that sorts active shader passes canonically, skips inactive
 * passes (zero-cost when envelope == 0), and reuses at most two ping-pong RenderTextures.
 */
export class FxStack {
  private duotone = new DuotoneFilter();
  private mirrorTile = new MirrorTileFilter();
  private sliceDisplace = new SliceDisplaceFilter();
  private blockGlitch = new BlockGlitchFilter();
  private radialZoomBlur = new RadialZoomBlurFilter();
  private directionalBlur = new DirectionalBlurFilter();
  private rgbSplit = new RgbSplitFilter();
  private vignetteGrain = new FxVignetteGrainFilter();

  private rtPing: RenderTexture | null = null;
  private rtPong: RenderTexture | null = null;
  private passStage = new Container();
  private passSprite = new Sprite(Texture.EMPTY);

  constructor() {
    this.passStage.addChild(this.passSprite);
  }

  /**
   * Evaluates all specs at `timeSec`, configures filter uniforms, and returns only active filters
   * sorted in canonical execution order.
   */
  evaluateActiveFilters(specs: FxLayerSpec[], opts: FxStackEvaluateOptions): Filter[] {
    if (specs.length === 0) return [];

    const degraded = opts.quality === 'preview' && Boolean(opts.degraded);
    const sorted = sortFxSpecs(specs);
    const active: Filter[] = [];

    for (const spec of sorted) {
      switch (spec.kind) {
        case 'duotone': {
          const u = applyDuotoneAt(opts.timeSec, spec.params, opts.seed);
          if (u.active) {
            this.duotone.setUniforms(u);
            active.push(this.duotone);
          }
          break;
        }
        case 'mirrorTile': {
          const u = applyMirrorTileAt(
            opts.timeSec,
            { ...spec.params, aspectRatio: opts.width / Math.max(1, opts.height) },
            opts.seed,
          );
          if (u.active) {
            this.mirrorTile.setUniforms(u);
            active.push(this.mirrorTile);
          }
          break;
        }
        case 'sliceDisplace': {
          const u = applySliceDisplaceAt(opts.timeSec, spec.params, opts.seed);
          if (u.active) {
            this.sliceDisplace.setUniforms(u);
            active.push(this.sliceDisplace);
          }
          break;
        }
        case 'blockGlitch': {
          const u = applyBlockGlitchAt(
            opts.timeSec,
            { ...spec.params, frameWidth: opts.width, frameHeight: opts.height },
            opts.seed,
          );
          if (u.active) {
            this.blockGlitch.setUniforms(u);
            active.push(this.blockGlitch);
          }
          break;
        }
        case 'radialZoomBlur': {
          const u = applyRadialZoomBlurAt(
            opts.timeSec,
            {
              ...spec.params,
              frameHeight: opts.height,
              quality: opts.quality,
              degraded,
            },
            opts.seed,
          );
          if (u.active) {
            this.radialZoomBlur.setUniforms(u);
            active.push(this.radialZoomBlur);
          }
          break;
        }
        case 'directionalBlur': {
          const u = applyDirectionalBlurAt(
            opts.timeSec,
            {
              ...spec.params,
              frameWidth: opts.width,
              frameHeight: opts.height,
              quality: opts.quality,
              degraded,
            },
            opts.seed,
          );
          if (u.active) {
            this.directionalBlur.setUniforms(u);
            active.push(this.directionalBlur);
          }
          break;
        }
        case 'rgbSplit': {
          const u = applyRgbSplitAt(
            opts.timeSec,
            { ...spec.params, frameHeight: opts.height },
            opts.seed,
          );
          if (u.active) {
            this.rgbSplit.setUniforms(u, Boolean(opts.expandContainerPadding));
            active.push(this.rgbSplit);
          }
          break;
        }
        case 'vignetteGrain': {
          const u = applyVignetteGrainAt(opts.timeSec, spec.params, opts.seed);
          if (u.active) {
            this.vignetteGrain.setUniforms(u);
            active.push(this.vignetteGrain);
          }
          break;
        }
      }
    }

    return active;
  }

  /**
   * Attaches sorted active filters directly onto a Pixi Container (used when no explicit
   * RenderTexture capture is required, or on a text container).
   */
  applyToContainer(
    container: Container,
    specs: FxLayerSpec[],
    opts: FxStackEvaluateOptions,
  ): Filter[] {
    const active = this.evaluateActiveFilters(specs, opts);
    container.filters = active.length > 0 ? active : null;
    return active;
  }

  /**
   * Renders `sourceContainer` through all active FX passes using at most TWO reusable
   * ping-pong RenderTextures (`rtPing`, `rtPong`), returning the final Texture.
   * When `quality === 'preview'` and `degraded === true`, FX buffers run at 0.5x resolution;
   * `export` always runs at full 1.0x output resolution.
   */
  renderToTexture(
    renderer: Renderer,
    sourceContainer: Container,
    specs: FxLayerSpec[],
    opts: FxStackEvaluateOptions,
  ): RenderTexture {
    const degradedHalf = opts.quality === 'preview' && Boolean(opts.degraded);
    const bufScale = degradedHalf ? 0.5 : 1;
    const bufW = Math.max(2, Math.round(opts.width * bufScale));
    const bufH = Math.max(2, Math.round(opts.height * bufScale));

    this.ensureBuffers(bufW, bufH);
    const ping = this.rtPing!;
    const pong = this.rtPong!;

    const active = this.evaluateActiveFilters(specs, {
      ...opts,
      width: bufW,
      height: bufH,
    });

    const prevScaleX = sourceContainer.scale.x;
    const prevScaleY = sourceContainer.scale.y;
    if (bufScale !== 1) {
      sourceContainer.scale.set(prevScaleX * bufScale, prevScaleY * bufScale);
    }

    renderer.render({ container: sourceContainer, target: ping, clear: true });

    if (bufScale !== 1) {
      sourceContainer.scale.set(prevScaleX, prevScaleY);
    }

    if (active.length === 0) {
      return ping;
    }

    let readRt = ping;
    let writeRt = pong;

    for (const filter of active) {
      this.passSprite.texture = readRt;
      this.passSprite.width = bufW;
      this.passSprite.height = bufH;
      this.passStage.filters = [filter];
      renderer.render({ container: this.passStage, target: writeRt, clear: true });
      const tmp = readRt;
      readRt = writeRt;
      writeRt = tmp;
    }

    this.passStage.filters = null;
    return readRt;
  }

  private ensureBuffers(width: number, height: number): void {
    if (!this.rtPing) {
      this.rtPing = RenderTexture.create({ width, height, dynamic: true, resolution: 1 });
    } else if (this.rtPing.width !== width || this.rtPing.height !== height) {
      this.rtPing.resize(width, height, 1);
    }

    if (!this.rtPong) {
      this.rtPong = RenderTexture.create({ width, height, dynamic: true, resolution: 1 });
    } else if (this.rtPong.width !== width || this.rtPong.height !== height) {
      this.rtPong.resize(width, height, 1);
    }
  }

  getAllocatedTextureCount(): number {
    return (this.rtPing ? 1 : 0) + (this.rtPong ? 1 : 0);
  }

  releaseBuffers(): void {
    this.passSprite.texture = Texture.EMPTY;
    this.rtPing?.destroy(true);
    this.rtPing = null;
    this.rtPong?.destroy(true);
    this.rtPong = null;
  }

  dispose(): void {
    this.releaseBuffers();
    this.passStage.destroy({ children: true });
    this.duotone.destroy();
    this.mirrorTile.destroy();
    this.sliceDisplace.destroy();
    this.blockGlitch.destroy();
    this.radialZoomBlur.destroy();
    this.directionalBlur.destroy();
    this.rgbSplit.destroy();
    this.vignetteGrain.destroy();
  }
}
