import { Container, Graphics, type Renderer, RenderTexture, Sprite, Texture } from 'pixi.js';
import type { FxLayerSpec, FxStack } from '@/engine/fx';
import type { TransitionIn } from '@/engine/types';
import { evaluateTransitionStateAt } from './transitionSchemas';
import { TwoSceneTransitionFilter } from './TwoSceneTransitionFilter';

export interface SceneRenderSpec {
  container: Container;
  fxSpecs?: FxLayerSpec[];
  fxSeed?: number;
  localTime: number;
}

export interface ComposeTransitionOptions {
  renderer: Renderer;
  outputSprite: Sprite;
  sceneA: SceneRenderSpec;
  sceneB?: SceneRenderSpec;
  transition?: TransitionIn;
  rawProgress?: number;
  timeSec: number;
  seed: number;
  width: number;
  height: number;
  flashColorHex?: string;
  quality: 'preview' | 'export';
  degraded?: boolean;
  fxStack: FxStack;
}

/**
 * Composites either a single section or an A -> B transition while strictly keeping
 * AT MOST 3 full-frame RenderTextures alive (`rtSceneA`, `rtSceneB`, `rtScratch`) and
 * releasing transition buffers immediately once a transition finishes.
 */
export class TransitionComposer {
  private rtSceneA: RenderTexture | null = null;
  private rtSceneB: RenderTexture | null = null;
  private rtScratch: RenderTexture | null = null;

  private passStage = new Container();
  private passSprite = new Sprite(Texture.EMPTY);
  private transitionFilter = new TwoSceneTransitionFilter();
  private lastSectionSignature = '';

  constructor() {
    this.passStage.addChild(this.passSprite);
  }

  renderFrame(opts: ComposeTransitionOptions): void {
    const { renderer, outputSprite, width, height, quality } = opts;
    const degradedHalf = quality === 'preview' && Boolean(opts.degraded);
    const bufScale = degradedHalf ? 0.5 : 1;
    const bufW = Math.max(2, Math.round(width * bufScale));
    const bufH = Math.max(2, Math.round(height * bufScale));

    const isTransition = Boolean(
      opts.sceneB &&
        opts.transition &&
        opts.transition.type !== 'none' &&
        opts.transition.type !== 'cut',
    );

    // Release secondary transition textures whenever we settle into a single active section
    const sig = isTransition ? 'trans' : `single:${opts.seed}`;
    if (!isTransition && this.rtSceneB) {
      this.releaseTransitionTextures();
    }
    if (!isTransition && sig !== this.lastSectionSignature && this.lastSectionSignature !== '') {
      this.releaseScratchTexture();
    }
    this.lastSectionSignature = sig;

    const texA = this.renderSceneIntoTarget(
      renderer,
      opts.sceneA,
      'A',
      bufW,
      bufH,
      bufScale,
      opts.fxStack,
      quality,
      degradedHalf,
    );

    if (!isTransition || !opts.sceneB || !opts.transition) {
      outputSprite.texture = texA;
      outputSprite.width = width;
      outputSprite.height = height;
      outputSprite.filters = null;
      this.releaseScratchTexture();
      return;
    }

    const texB = this.renderSceneIntoTarget(
      renderer,
      opts.sceneB,
      'B',
      bufW,
      bufH,
      bufScale,
      opts.fxStack,
      quality,
      degradedHalf,
    );

    // Free scratch ping-pong buffer right after FX passes so peak live count never exceeds 3
    this.releaseScratchTexture();

    const state = evaluateTransitionStateAt({
      transition: opts.transition,
      rawProgress: opts.rawProgress ?? 0,
      timeSec: opts.timeSec,
      seed: opts.seed,
      flashColorHex: opts.flashColorHex,
      quality,
      degraded: degradedHalf,
    });

    this.transitionFilter.setParams(texB, state, bufW, bufH);
    outputSprite.texture = texA;
    outputSprite.width = width;
    outputSprite.height = height;
    outputSprite.filters = [this.transitionFilter];
  }

  private renderSceneIntoTarget(
    renderer: Renderer,
    scene: SceneRenderSpec,
    slot: 'A' | 'B',
    bufW: number,
    bufH: number,
    bufScale: number,
    fxStack: FxStack,
    quality: 'preview' | 'export',
    degraded: boolean,
  ): RenderTexture {
    const baseTarget = slot === 'A' ? this.ensureRtA(bufW, bufH) : this.ensureRtB(bufW, bufH);

    const prevScaleX = scene.container.scale.x;
    const prevScaleY = scene.container.scale.y;
    if (bufScale !== 1) {
      scene.container.scale.set(prevScaleX * bufScale, prevScaleY * bufScale);
    }

    renderer.render({ container: scene.container, target: baseTarget, clear: true });

    if (bufScale !== 1) {
      scene.container.scale.set(prevScaleX, prevScaleY);
    }

    const activeFilters = fxStack.evaluateActiveFilters(scene.fxSpecs ?? [], {
      timeSec: scene.localTime,
      seed: scene.fxSeed ?? 101,
      width: bufW,
      height: bufH,
      quality,
      degraded,
    });

    if (activeFilters.length === 0) {
      return baseTarget;
    }

    const scratch = this.ensureRtScratch(bufW, bufH);
    let readRt = baseTarget;
    let writeRt = scratch;

    for (const filter of activeFilters) {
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

    // Ensure final output of scene A or B resides in its dedicated slot texture (`rtSceneA` / `rtSceneB`)
    // so `rtScratch` can be reused immediately for the other scene without allocating a 4th texture!
    if (readRt !== baseTarget) {
      this.passSprite.texture = readRt;
      this.passSprite.width = bufW;
      this.passSprite.height = bufH;
      this.passStage.filters = null;
      renderer.render({ container: this.passStage, target: baseTarget, clear: true });
    }

    return baseTarget;
  }

  private ensureRtA(w: number, h: number): RenderTexture {
    if (!this.rtSceneA) {
      this.rtSceneA = RenderTexture.create({ width: w, height: h, dynamic: true, resolution: 1 });
    } else if (this.rtSceneA.width !== w || this.rtSceneA.height !== h) {
      this.rtSceneA.resize(w, h, 1);
    }
    return this.rtSceneA;
  }

  private ensureRtB(w: number, h: number): RenderTexture {
    if (!this.rtSceneB) {
      this.rtSceneB = RenderTexture.create({ width: w, height: h, dynamic: true, resolution: 1 });
    } else if (this.rtSceneB.width !== w || this.rtSceneB.height !== h) {
      this.rtSceneB.resize(w, h, 1);
    }
    return this.rtSceneB;
  }

  private ensureRtScratch(w: number, h: number): RenderTexture {
    if (!this.rtScratch) {
      this.rtScratch = RenderTexture.create({ width: w, height: h, dynamic: true, resolution: 1 });
    } else if (this.rtScratch.width !== w || this.rtScratch.height !== h) {
      this.rtScratch.resize(w, h, 1);
    }
    return this.rtScratch;
  }

  getLiveTextureCount(): number {
    return (this.rtSceneA ? 1 : 0) + (this.rtSceneB ? 1 : 0) + (this.rtScratch ? 1 : 0);
  }

  releaseScratchTexture(): void {
    this.passSprite.texture = Texture.EMPTY;
    this.rtScratch?.destroy(true);
    this.rtScratch = null;
  }

  releaseTransitionTextures(): void {
    this.transitionFilter.resources.uSceneB = Texture.WHITE.source;
    this.rtSceneB?.destroy(true);
    this.rtSceneB = null;
    this.releaseScratchTexture();
  }

  dispose(): void {
    this.releaseTransitionTextures();
    this.rtSceneA?.destroy(true);
    this.rtSceneA = null;
    this.passStage.destroy({ children: true });
    this.transitionFilter.destroy();
  }
}

export interface TransitionBenchmarkResult {
  width: number;
  height: number;
  frames: number;
  avgMsPerFrame: number;
  peakLiveTextures: number;
}

/**
 * Benchmarks the "worst section" GPU workload (`spinZoomWhip` with 32-tap export blur + active FX)
 * at a given output resolution (e.g. 1920x1080 and 2560x1440) and verifies live RenderTextures <= 3.
 */
export function benchmarkWorstTransition(
  renderer: Renderer,
  fxStack: FxStack,
  width: number,
  height: number,
  frames = 24,
): TransitionBenchmarkResult {
  const composer = new TransitionComposer();
  const stageRoot = new Container();
  const outSprite = new Sprite(Texture.EMPTY);
  stageRoot.addChild(outSprite);

  const sceneA = new Container();
  const gfxA = new Graphics();
  gfxA.rect(0, 0, width, height).fill(0x1b2432);
  gfxA.rect(width * 0.15, height * 0.2, width * 0.7, height * 0.6).fill(0xf7e800);
  sceneA.addChild(gfxA);

  const sceneB = new Container();
  const gfxB = new Graphics();
  gfxB.rect(0, 0, width, height).fill(0x14181e);
  gfxB.circle(width * 0.5, height * 0.5, height * 0.32).fill(0xd90b31);
  sceneB.addChild(gfxB);

  let peakLiveTextures = 0;
  const t0 = performance.now();

  for (let i = 0; i < frames; i += 1) {
    const p = (i + 0.5) / frames;
    composer.renderFrame({
      renderer,
      outputSprite: outSprite,
      sceneA: {
        container: sceneA,
        localTime: p * 0.4,
        fxSeed: 101,
        fxSpecs: [{ kind: 'rgbSplit', params: { amountPx: 8 } }],
      },
      sceneB: {
        container: sceneB,
        localTime: p * 0.4,
        fxSeed: 202,
        fxSpecs: [{ kind: 'vignetteGrain', params: { vignette: 0.35, grain: 0.12 } }],
      },
      transition: {
        type: 'spinZoomWhip',
        duration: 0.38,
        easing: 'easeInOutExpo',
        direction: 'cw',
        intensity: 1.0,
      },
      rawProgress: p,
      timeSec: i / 60,
      seed: 909,
      width,
      height,
      quality: 'export',
      fxStack,
    });
    peakLiveTextures = Math.max(peakLiveTextures, composer.getLiveTextureCount());
    renderer.render(stageRoot);
  }

  const elapsed = performance.now() - t0;
  composer.dispose();
  sceneA.destroy({ children: true });
  sceneB.destroy({ children: true });
  stageRoot.destroy({ children: true });

  return {
    width,
    height,
    frames,
    avgMsPerFrame: Number((elapsed / Math.max(1, frames)).toFixed(2)),
    peakLiveTextures,
  };
}
