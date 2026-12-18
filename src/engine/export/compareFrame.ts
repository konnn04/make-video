import { resolveProject } from '@/templates/mix';
import { createProjectRenderSession } from '@/templates/projectSession';
import { computeTimeline, getActiveSectionsAt } from '@/engine/timeline/timeline';
import type { FrameContext, Project } from '@/engine/types';
import { ensureFontsReady } from '@/lib/fonts';

export interface FrameComparisonResult {
  timeSec: number;
  width: number;
  height: number;
  totalPixels: number;
  mismatchPixels: number;
  maxChannelDiff: number;
  exactMatch: boolean;
}

/**
 * Renders the exact same `(project, timeSec)` twice (once via `preview` renderer mode,
 * once via `export` renderer mode at equal dimensions) using the backend-agnostic
 * `createTemplateRenderSession` contract and diffs every pixel to prove `renderFrame(t)` determinism.
 */
export async function comparePreviewVsExportFrame(
  rawProject: Project,
  _template: unknown,
  timeSec: number,
  width = 480,
  height = 270,
): Promise<FrameComparisonResult> {
  await ensureFontsReady();
  const project = resolveProject(rawProject);

  const timeline = computeTimeline(project.sections);
  const clampedT = Math.min(Math.max(0, timeSec), Math.max(0.1, timeline.totalDuration));
  const activeSlices = getActiveSectionsAt(timeline, clampedT);

  const renderModeOnce = async (mode: 'preview' | 'export'): Promise<Uint8ClampedArray> => {
    const frameCtx: FrameContext = {
      width,
      height,
      fps: project.output.fps,
      activeSlices,
      totalDuration: timeline.totalDuration,
      mode,
      previewDegraded: false,
    };

    const session = await createProjectRenderSession({
      project,
      width,
      height,
      mode,
      preserveDrawingBuffer: true,
      antialias: true,
    });

    try {
      await session.prepareFrame(project, clampedT, frameCtx);
      session.renderFrame(project, clampedT, frameCtx);

      const copyCanvas = document.createElement('canvas');
      copyCanvas.width = width;
      copyCanvas.height = height;
      const ctx = copyCanvas.getContext('2d');
      if (!ctx) {
        throw new Error('Could not acquire 2D canvas for pixel comparison.');
      }
      ctx.drawImage(session.canvas, 0, 0, width, height);
      return ctx.getImageData(0, 0, width, height).data;
    } finally {
      session.dispose();
    }
  };

  const previewPixels = await renderModeOnce('preview');
  const exportPixels = await renderModeOnce('export');

  let mismatchPixels = 0;
  let maxChannelDiff = 0;
  const totalPixels = width * height;

  for (let i = 0; i < previewPixels.length; i += 4) {
    const dr = Math.abs(previewPixels[i]! - exportPixels[i]!);
    const dg = Math.abs(previewPixels[i + 1]! - exportPixels[i + 1]!);
    const db = Math.abs(previewPixels[i + 2]! - exportPixels[i + 2]!);
    const da = Math.abs(previewPixels[i + 3]! - exportPixels[i + 3]!);
    const d = Math.max(dr, dg, db, da);
    if (d > maxChannelDiff) maxChannelDiff = d;
    if (d > 2) mismatchPixels += 1;
  }

  return {
    timeSec: clampedT,
    width,
    height,
    totalPixels,
    mismatchPixels,
    maxChannelDiff,
    exactMatch: mismatchPixels === 0,
  };
}

/**
 * Visual regression helper: renders `(project, timeSec)` via either the preview or export
 * codepath into a PNG data URL for deterministic side-by-side inspection.
 */
export async function renderFrameToPng(
  rawProject: Project,
  _template: unknown,
  timeSec: number,
  options: {
    mode?: 'preview' | 'export';
    width?: number;
    height?: number;
  } = {},
): Promise<string> {
  await ensureFontsReady();
  const project = resolveProject(rawProject);

  const mode = options.mode ?? 'export';
  const width = options.width ?? 640;
  const height = options.height ?? 360;
  const timeline = computeTimeline(project.sections);
  const clampedT = Math.min(Math.max(0, timeSec), Math.max(0.1, timeline.totalDuration));
  const activeSlices = getActiveSectionsAt(timeline, clampedT);

  const frameCtx: FrameContext = {
    width,
    height,
    fps: project.output.fps,
    activeSlices,
    totalDuration: timeline.totalDuration,
    mode,
    previewDegraded: false,
  };

  const session = await createProjectRenderSession({
    project,
    width,
    height,
    mode,
    preserveDrawingBuffer: true,
    antialias: true,
  });

  try {
    await session.prepareFrame(project, clampedT, frameCtx);
    session.renderFrame(project, clampedT, frameCtx);
    return session.canvas.toDataURL('image/png');
  } finally {
    session.dispose();
  }
}
