import { z } from 'zod';
import type { Project } from '@/engine/types';

const VideoOptionsSchema = z.object({
  trimStart: z.number().min(0),
  endBehavior: z.enum(['loop', 'freeze']),
  speed: z.number().min(0.25).max(4).optional(),
});

const TransitionInSchema = z.object({
  type: z.enum([
    'none',
    'cut',
    'crossfade',
    'slideLeft',
    'slideUp',
    'zoom',
    'wipe',
    'blurDissolve',
    'glitch',
    'shutterWipe',
    'split_pane_slide',
    'cross_grid_slide',
    'horizontal_band_wipe',
    'zoomPunch',
    'sliceCutVertical',
    'sliceCutHorizontal',
    'blockGlitchCut',
    'blockWipeUp',
    'spinZoomWhip',
    'mirrorWhipVertical',
    'mirrorWhipDiagonal',
    'radialTileSpin',
    'flashCut',
  ]),
  duration: z.number().min(0).max(5),
  easing: z.enum([
    'linear',
    'easeInQuad',
    'easeOutQuad',
    'easeInOutQuad',
    'easeInCubic',
    'easeOutCubic',
    'easeInOutCubic',
    'easeInExpo',
    'easeOutExpo',
    'easeInOutExpo',
    'easeInSine',
    'easeOutSine',
    'easeInOutSine',
    'easeOutBack',
    'easeOutElastic',
  ]),
  direction: z.enum(['cw', 'ccw', 'left', 'right', 'up', 'down']).optional(),
  intensity: z.number().min(0).max(2).optional(),
});

const AssetMetaSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  kind: z.enum(['image', 'video']),
  mimeType: z.string().min(1),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  duration: z.number().nonnegative().optional(),
  sizeBytes: z.number().nonnegative(),
  thumbnailDataUrl: z.string().optional(),
  isDemo: z.boolean().optional(),
  demoSeed: z.number().optional(),
});

const SectionInstanceSchema = z.object({
  id: z.string().min(1),
  templateId: z.string().min(1).optional(),
  locked: z.boolean().optional(),
  label: z.string().max(80).optional(),
  link: z
    .object({
      fromSectionId: z.string().min(1),
      media: z.boolean().optional(),
      duration: z.boolean().optional(),
    })
    .optional(),
  typeId: z.string().min(1),
  duration: z.number().positive(),
  params: z.record(z.string(), z.unknown()),
  slots: z.record(z.string(), z.string().nullable()),
  mediaLists: z.record(z.string(), z.array(z.string())).optional(),
  transitionIn: TransitionInSchema.default({
    type: 'crossfade',
    duration: 0.5,
    easing: 'easeInOutCubic',
  }),
  videoOptions: VideoOptionsSchema.optional(),
  slotVideoOptions: z.record(z.string(), VideoOptionsSchema).optional(),
});

const AudioSchema = z.object({
  assetId: z.string().min(1),
  name: z.string(),
  duration: z.number().nonnegative(),
  bpm: z.number().min(30).max(300),
  beatOffset: z.number().min(0),
  volume: z.number().min(0).max(1),
  start: z.number().min(0),
  trimStart: z.number().min(0),
  fadeOutSec: z.number().min(0).max(30),
});

export const ProjectSchema = z.object({
  version: z.literal(1),
  name: z.string().min(1).max(120),
  templateId: z.string().min(1),
  output: z.object({
    width: z.number().int().min(128).max(4096),
    height: z.number().int().min(128).max(4096),
    fps: z.number().int().min(1).max(120),
  }),
  globalParams: z.record(z.string(), z.unknown()),
  templateParams: z.record(z.string(), z.record(z.string(), z.unknown())).optional(),
  sections: z.array(SectionInstanceSchema).min(1),
  assets: z.record(z.string(), AssetMetaSchema),
  audio: AudioSchema.optional(),
});

export type ProjectParseResult =
  | { ok: true; project: Project }
  | { ok: false; error: string };

/**
 * Validates and migrates raw JSON into a v1 Project object.
 */
export function validateProjectJson(raw: unknown): ProjectParseResult {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Project JSON must be an object.' };
  }

  // Future migration hook: handle version 0 -> version 1 defaults
  const candidate = { ...(raw as Record<string, unknown>) };
  if (candidate.version === undefined) {
    candidate.version = 1;
  }

  const parsed = ProjectSchema.safeParse(candidate);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue?.path?.join('.') || 'root';
    return {
      ok: false,
      error: `Invalid project schema at "${path}": ${issue?.message ?? 'Unknown error'}`,
    };
  }

  return { ok: true, project: parsed.data as Project };
}
