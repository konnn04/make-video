import { z } from 'zod';
import { computeSteppedIndex, FIXED_FX_CLOCK_HZ } from '@/engine/fx/fxCommon';
import type { TransitionDirection, TransitionIn, TransitionType } from '@/engine/types';
import { applyEasing, type EasingName } from '@/lib/easing';
import { clamp, hexToRgb, mulberry32 } from '@/lib/math';

export const TransitionParamsSchema = z.object({
  type: z.enum([
    'none',
    'cut',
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
  ]),
  duration: z.number().min(0).max(2.5).default(0.32),
  easing: z
    .enum([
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
    ])
    .default('easeInOutExpo'),
  direction: z.enum(['cw', 'ccw', 'left', 'right', 'up', 'down']).default('cw'),
  intensity: z.number().min(0).max(2).default(1),
});

export type ValidatedTransitionParams = z.infer<typeof TransitionParamsSchema>;

export const TRANSITION_TYPE_CODES: Record<TransitionType, number> = {
  none: 0,
  cut: 0,
  zoomPunch: 1,
  sliceCutVertical: 2,
  sliceCutHorizontal: 3,
  blockGlitchCut: 4,
  blockWipeUp: 5,
  spinZoomWhip: 6,
  mirrorWhipVertical: 7,
  mirrorWhipDiagonal: 8,
  radialTileSpin: 9,
  flashCut: 10,
  crossfade: 11,
  slideLeft: 12,
  slideUp: 13,
  zoom: 1,
  wipe: 14,
  blurDissolve: 15,
  glitch: 4,
  shutterWipe: 16,
  split_pane_slide: 13,
  cross_grid_slide: 14,
  horizontal_band_wipe: 16,
};

export interface EvaluatedTransitionState {
  modeCode: number;
  rawProgress: number;
  easedProgress: number;
  directionSign: number; // +1 or -1
  intensity: number;
  stepIndex: number;
  stepSeed: number;
  flashRgb: [number, number, number];
  tapCount: number;
}

/**
 * Pure deterministic mapping from transition spec + raw progress p in [0,1] + timeSec
 * to shader uniform values. Uses fixed 30 Hz clock for stepped slice/glitch cuts.
 */
export function evaluateTransitionStateAt(options: {
  transition: TransitionIn;
  rawProgress: number;
  timeSec: number;
  seed: number;
  flashColorHex?: string;
  quality?: 'preview' | 'export';
  degraded?: boolean;
}): EvaluatedTransitionState {
  const { transition, timeSec, seed } = options;
  const rawP = clamp(options.rawProgress, 0, 1);
  const easing: EasingName = transition.easing ?? 'easeInOutCubic';
  const easedP = applyEasing(rawP, easing);
  const dir: TransitionDirection = transition.direction ?? 'cw';
  const directionSign = dir === 'ccw' || dir === 'left' || dir === 'up' ? -1 : 1;
  const intensity = clamp(transition.intensity ?? 1, 0, 2);

  // Fixed 30 Hz internal clock so 30 fps and 60 fps exports step on identical boundaries
  const stepIndex = computeSteppedIndex(timeSec, FIXED_FX_CLOCK_HZ);
  const mixed = ((seed >>> 0) ^ Math.imul(stepIndex + 1, 2654435761)) >>> 0;
  const rng = mulberry32(mixed);
  const stepSeed = Math.floor(rng() * 65535) + 1;

  const [fr, fg, fb] = hexToRgb(options.flashColorHex ?? '#FFFFFF');
  const quality = options.quality ?? 'preview';
  const tapCount = quality === 'export' ? 32 : options.degraded ? 8 : 12;

  return {
    modeCode: TRANSITION_TYPE_CODES[transition.type] ?? 11,
    rawProgress: rawP,
    easedProgress: easedP,
    directionSign,
    intensity,
    stepIndex,
    stepSeed,
    flashRgb: [fr / 255, fg / 255, fb / 255],
    tapCount,
  };
}

export function createDefaultTransitionForType(
  type: TransitionType,
  direction: TransitionDirection = 'cw',
): TransitionIn {
  switch (type) {
    case 'none':
    case 'cut':
      return { type, duration: 0, easing: 'linear', direction, intensity: 1 };
    case 'sliceCutVertical':
    case 'sliceCutHorizontal':
      // 6-7 frames at 30 Hz (~0.22s)
      return { type, duration: 0.22, easing: 'easeOutCubic', direction, intensity: 1 };
    case 'blockGlitchCut':
      return { type, duration: 0.24, easing: 'linear', direction, intensity: 1 };
    case 'flashCut':
      // 4 frames at 30 Hz (~0.14s)
      return { type, duration: 0.14, easing: 'easeOutQuad', direction, intensity: 1 };
    case 'zoomPunch':
      return { type, duration: 0.26, easing: 'easeInOutExpo', direction, intensity: 1 };
    case 'blockWipeUp':
      return { type, duration: 0.34, easing: 'easeInOutCubic', direction: 'up', intensity: 1 };
    case 'spinZoomWhip':
      return { type, duration: 0.38, easing: 'easeInOutExpo', direction, intensity: 1 };
    case 'mirrorWhipVertical':
    case 'mirrorWhipDiagonal':
      return { type, duration: 0.34, easing: 'easeInOutExpo', direction, intensity: 1 };
    case 'radialTileSpin':
      return { type, duration: 0.48, easing: 'easeInOutCubic', direction, intensity: 1 };
    default:
      return { type, duration: 0.35, easing: 'easeInOutCubic', direction, intensity: 1 };
  }
}
