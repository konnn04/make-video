import * as THREE from 'three';
import type { ThreeHost } from './types';

export function detectSoftwareWebGl(
  gl?: WebGLRenderingContext | WebGL2RenderingContext | null,
): boolean {
  if (!gl) return false;
  try {
    let rendererStr = String(gl.getParameter(gl.RENDERER) ?? '');
    const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
    if (debugExt) {
      const unmasked = gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL);
      if (typeof unmasked === 'string' && unmasked.trim().length > 0) {
        rendererStr = unmasked;
      }
    }
    return /swiftshader|llvmpipe|software|angle.*warp/i.test(rendererStr);
  } catch {
    return false;
  }
}

export interface CreateThreeHostOptions {
  width: number;
  height: number;
  preserveDrawingBuffer?: boolean;
  antialias?: boolean;
  onContextLost?: () => void;
}

/**
 * Creates an isolated Three.js WebGLRenderer + Scene + PerspectiveCamera host
 * sized strictly to explicit pixel dimensions (never CSS-scaled).
 */
export async function createThreeHost(options: CreateThreeHostOptions): Promise<ThreeHost> {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(2, Math.round(options.width));
  canvas.height = Math.max(2, Math.round(options.height));

  const handleContextLost = (ev: Event) => {
    ev.preventDefault();
    options.onContextLost?.();
  };
  canvas.addEventListener('webglcontextlost', handleContextLost);

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: options.antialias ?? true,
    alpha: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: Boolean(options.preserveDrawingBuffer),
  });

  // Deterministic sRGB output without HDR tone mapping compression
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setPixelRatio(1);
  renderer.setSize(canvas.width, canvas.height, false);
  renderer.setClearColor(0x0b0c0e, 1);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, canvas.width / canvas.height, 0.1, 4000);
  camera.position.set(0, 0, 10);

  const gl = renderer.getContext();
  const isSoftwareGl = detectSoftwareWebGl(gl);

  return {
    renderer,
    scene,
    camera,
    canvas,
    width: canvas.width,
    height: canvas.height,
    isSoftwareGl,
    render: () => {
      renderer.render(scene, camera);
      if (options.preserveDrawingBuffer) {
        gl.flush();
      }
    },
    getDrawCalls: () => renderer.info.render.calls,
    destroy: () => {
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      canvas.remove();
      renderer.dispose();
    },
  };
}
