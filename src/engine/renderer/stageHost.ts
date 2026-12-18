import { autoDetectRenderer, Container, type Renderer } from 'pixi.js';

export interface StageHost {
  renderer: Renderer;
  canvas: HTMLCanvasElement;
  root: Container;
  rendererType: 'webgl' | 'canvas';
  destroy: () => void;
}

export async function createStageHost(options: {
  width: number;
  height: number;
  preference?: ('webgl' | 'canvas')[];
  preserveDrawingBuffer?: boolean;
  onContextLost?: () => void;
}): Promise<StageHost> {
  // Always create a fresh <canvas> per StageHost instance so React StrictMode
  // or quality/template switches never reuse a canvas whose WebGL context was destroyed.
  const targetCanvas = document.createElement('canvas');
  targetCanvas.width = options.width;
  targetCanvas.height = options.height;

  const handleContextLost = (ev: Event) => {
    ev.preventDefault();
    options.onContextLost?.();
  };
  targetCanvas.addEventListener('webglcontextlost', handleContextLost);

  const renderer = await autoDetectRenderer({
    preference: options.preference ?? ['webgl', 'canvas'],
    canvas: targetCanvas,
    width: options.width,
    height: options.height,
    resolution: 1,
    antialias: true,
    backgroundColor: 0x0b0d12,
    webgl: {
      preserveDrawingBuffer: Boolean(options.preserveDrawingBuffer),
      powerPreference: 'high-performance',
    },
  });

  const root = new Container();
  const isWebGl = renderer.name === 'webgl';

  return {
    renderer,
    canvas: targetCanvas,
    root,
    rendererType: isWebGl ? 'webgl' : 'canvas',
    destroy: () => {
      targetCanvas.removeEventListener('webglcontextlost', handleContextLost);
      targetCanvas.remove();
      root.destroy({ children: true });
      renderer.destroy();
    },
  };
}
