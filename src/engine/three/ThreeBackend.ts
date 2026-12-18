import type {
  FrameContext,
  Project,
  TemplateRenderer,
} from '@/engine/types';
import type { CameraKeyframe, ThreeHost, ThreeRuntimeStats } from './types';

export interface ThreeTemplateController {
  init(): Promise<void>;
  renderFrame(project: Project, timeSec: number, frameCtx: FrameContext): void;
  getStats(): ThreeRuntimeStats;
  getCameraKeyframes(): CameraKeyframe[];
  setDebugDof(enabled: boolean): void;
  setSafeMode(enabled: boolean): void;
  dispose(): void;
}

export interface ThreeRendererBridge extends TemplateRenderer {
  getStats(): ThreeRuntimeStats;
  getCameraKeyframes(): CameraKeyframe[];
  setDebugDof(enabled: boolean): void;
  setSafeMode(enabled: boolean): void;
  prepareFrame(project: Project, timeSec: number, frameCtx: FrameContext): Promise<void>;
}

/**
 * Concrete Three.js `TemplateRenderer` backend implementation.
 * Wraps an isolated `ThreeHost` (WebGLRenderer + Scene + Camera) and a 3D template bridge
 * behind the exact same deterministic `TemplateRenderer` contract and `.canvas` surface as PixiJS.
 */
export class ThreeBackend implements TemplateRenderer {
  readonly host: ThreeHost;
  readonly bridge: ThreeRendererBridge;

  constructor(host: ThreeHost, bridge: ThreeRendererBridge) {
    this.host = host;
    this.bridge = bridge;
  }

  get canvas(): HTMLCanvasElement {
    return this.host.canvas;
  }

  async init(): Promise<void> {
    await this.bridge.init();
  }

  async prepareFrame(project: Project, timeSec: number, frameCtx: FrameContext): Promise<void> {
    // Honor adaptive preview degradation by temporarily activating tier cap in preview mode only
    if (frameCtx.mode === 'preview' && frameCtx.previewDegraded) {
      this.bridge.setSafeMode(true);
    }
    await this.bridge.prepareFrame(project, timeSec, frameCtx);
  }

  renderFrame(project: Project, timeSec: number, frameCtx: FrameContext): void {
    this.bridge.renderFrame(project, timeSec, frameCtx);
    this.host.render();
  }

  setSafeMode(enabled: boolean): void {
    this.bridge.setSafeMode(enabled);
  }

  getStats(): ThreeRuntimeStats {
    return this.bridge.getStats();
  }

  dispose(): void {
    this.bridge.dispose();
    this.host.destroy();
  }
}

/**
 * Helper to snapshot any rendered ThreeHost canvas to a PNG data URL (e.g. for /dev/three gallery).
 */
export function renderHostToPngDataUrl(host: ThreeHost): string {
  host.render();
  return host.canvas.toDataURL('image/png');
}
