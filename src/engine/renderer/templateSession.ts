import { MediaRuntime } from '@/engine/media/mediaRuntime';
import type { ThreeRuntimeStats } from '@/engine/three/types';
import type {
  FrameContext,
  Project,
  TemplateDefinition,
  TemplateRenderer,
} from '@/engine/types';
import { createStageHost, type StageHost } from './stageHost';

export function resolveRenderBackend(template: TemplateDefinition): 'pixi' | 'three' {
  return template.renderBackend ?? template.backend ?? 'pixi';
}

export interface TemplateRenderSession extends TemplateRenderer {
  readonly renderBackend: 'pixi' | 'three';
  readonly canvas: HTMLCanvasElement;
  prepareFrame(project: Project, timeSec: number, frameCtx: FrameContext): Promise<void>;
  renderFrame(project: Project, timeSec: number, frameCtx: FrameContext): void;
  setSafeMode(enabled: boolean): void;
  getRuntimeStats(): ThreeRuntimeStats | null;
  dispose(): void;
}

export interface CreateTemplateSessionOptions {
  template: TemplateDefinition;
  width: number;
  height: number;
  mode: 'preview' | 'export';
  preserveDrawingBuffer?: boolean;
  antialias?: boolean;
  safeMode?: boolean;
  onContextLost?: () => void;
}

class PixiBackendSession implements TemplateRenderSession {
  readonly renderBackend = 'pixi' as const;
  private host: StageHost;
  private media: MediaRuntime;
  private tplRenderer: TemplateRenderer;

  constructor(host: StageHost, media: MediaRuntime, tplRenderer: TemplateRenderer) {
    this.host = host;
    this.media = media;
    this.tplRenderer = tplRenderer;
  }

  get canvas(): HTMLCanvasElement {
    return this.host.canvas;
  }

  async init(): Promise<void> {
    await this.tplRenderer.init();
  }

  async prepareFrame(project: Project, timeSec: number, _frameCtx: FrameContext): Promise<void> {
    await this.media.prepareFrameMedia(project, timeSec);
  }

  renderFrame(project: Project, timeSec: number, frameCtx: FrameContext): void {
    this.tplRenderer.renderFrame(project, timeSec, frameCtx);
    this.host.renderer.render(this.host.root);
  }

  setSafeMode(_enabled: boolean): void {
    // Pixi adaptive quality is passed deterministically via frameCtx.previewDegraded
  }

  getRuntimeStats(): ThreeRuntimeStats | null {
    return null;
  }

  dispose(): void {
    this.tplRenderer.dispose();
    this.media.dispose();
    this.host.destroy();
  }
}

/**
 * Backend-agnostic session factory used identically by BOTH preview and WebCodecs MP4 export.
 * Three.js is dynamically imported only when `renderBackend === 'three'`, keeping 2D bundles lean.
 */
export async function createTemplateRenderSession(
  options: CreateTemplateSessionOptions,
): Promise<TemplateRenderSession> {
  const backend = resolveRenderBackend(options.template);

  if (backend === 'three' && options.template.createThreeRenderer) {
    const [{ createThreeHost }, { ThreeBackend }] = await Promise.all([
      import('@/engine/three/threeHost'),
      import('@/engine/three/ThreeBackend'),
    ]);
    const host = await createThreeHost({
      width: options.width,
      height: options.height,
      preserveDrawingBuffer: options.preserveDrawingBuffer,
      antialias: options.antialias ?? true,
      onContextLost: options.onContextLost,
    });
    const bridge = await options.template.createThreeRenderer({
      host,
      width: options.width,
      height: options.height,
      mode: options.mode,
    });
    const threeBackend = new ThreeBackend(host, bridge);
    threeBackend.setSafeMode(Boolean(options.safeMode));
    await threeBackend.init();

    return {
      renderBackend: 'three',
      canvas: threeBackend.canvas,
      init: () => Promise.resolve(),
      prepareFrame: (proj, t, fCtx) => threeBackend.prepareFrame(proj, t, fCtx),
      renderFrame: (proj, t, fCtx) => threeBackend.renderFrame(proj, t, fCtx),
      setSafeMode: (en) => threeBackend.setSafeMode(en),
      getRuntimeStats: () => threeBackend.getStats(),
      dispose: () => threeBackend.dispose(),
    };
  }

  if (!options.template.createRenderer) {
    throw new Error(`Template "${options.template.id}" has no renderer factory.`);
  }

  const host = await createStageHost({
    width: options.width,
    height: options.height,
    preserveDrawingBuffer: options.preserveDrawingBuffer,
    onContextLost: options.onContextLost,
  });
  const media = new MediaRuntime(options.mode);
  const tplRenderer = options.template.createRenderer({
    root: host.root,
    renderer: host.renderer,
    width: options.width,
    height: options.height,
    media,
    mode: options.mode,
  });

  const pixiSession = new PixiBackendSession(host, media, tplRenderer);
  await pixiSession.init();
  return pixiSession;
}
