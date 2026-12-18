import { paintDemoFrame } from '@/engine/media/demoAssets';
import { quantizeToHalfBeat } from '@/engine/timeline/beatGrid';
import { createDefaultTransitionForType } from '@/engine/transitions';
import type { AssetMeta, Project, SectionTypeDefinition, TransitionType } from '@/engine/types';

export type UrbanThemeId = 'street-yellow' | 'hiphop-crimson';
export type UrbanTransitionPreset =
  | 'mixed-street'
  | 'mixed-hiphop'
  | 'all-slice'
  | 'all-whip'
  | 'custom';

export interface UrbanThemePreset {
  id: UrbanThemeId;
  accentColor: string;
  secondaryColor: string;
  darkColor: string;
  slateColor: string;
  splitTintColor: string;
  displayFont: string;
  displayWeight: '400' | '900';
  microFont: string;
  microWeight: '400' | '500';
  bpm: number;
  decorStyle: 'cross' | 'squares' | 'none';
  duotoneFootage: boolean;
  vignette: number;
  gradeStrength: number;
  transitionPreset: UrbanTransitionPreset;
}

export const URBAN_THEMES: Record<UrbanThemeId, UrbanThemePreset> = {
  'street-yellow': {
    id: 'street-yellow',
    accentColor: '#F7E800',
    secondaryColor: '#FFFFFF',
    darkColor: '#111317',
    slateColor: '#4A5D68',
    splitTintColor: '#A3E635',
    displayFont: 'Montserrat',
    displayWeight: '900',
    microFont: 'Montserrat',
    microWeight: '400',
    bpm: 128,
    decorStyle: 'cross',
    duotoneFootage: false,
    vignette: 0.22,
    gradeStrength: 0.55,
    transitionPreset: 'mixed-street',
  },
  'hiphop-crimson': {
    id: 'hiphop-crimson',
    accentColor: '#D90B31',
    secondaryColor: '#FFFFFF',
    darkColor: '#14181E',
    slateColor: '#8C0A22',
    splitTintColor: '#00E5FF',
    displayFont: 'Bebas Neue',
    displayWeight: '400',
    microFont: 'Montserrat',
    microWeight: '500',
    bpm: 96,
    decorStyle: 'squares',
    duotoneFootage: true,
    vignette: 0.42,
    gradeStrength: 0.75,
    transitionPreset: 'mixed-hiphop',
  },
};

const PRESET_SEQUENCES: Record<Exclude<UrbanTransitionPreset, 'custom'>, TransitionType[]> = {
  'mixed-street': [
    'zoomPunch',
    'sliceCutVertical',
    'blockGlitchCut',
    'sliceCutHorizontal',
    'zoomPunch',
    'blockWipeUp',
    'radialTileSpin',
    'blockGlitchCut',
    'spinZoomWhip',
    'sliceCutVertical',
    'mirrorWhipVertical',
    'flashCut',
  ],
  'mixed-hiphop': [
    'blockGlitchCut',
    'mirrorWhipDiagonal',
    'sliceCutVertical',
    'flashCut',
    'spinZoomWhip',
    'zoomPunch',
    'radialTileSpin',
    'blockGlitchCut',
    'mirrorWhipVertical',
    'sliceCutHorizontal',
    'spinZoomWhip',
    'flashCut',
  ],
  'all-slice': [
    'sliceCutVertical',
    'sliceCutHorizontal',
    'blockGlitchCut',
    'sliceCutVertical',
    'blockWipeUp',
  ],
  'all-whip': [
    'zoomPunch',
    'spinZoomWhip',
    'mirrorWhipVertical',
    'mirrorWhipDiagonal',
    'radialTileSpin',
  ],
};

export function applyUrbanTransitionPreset(
  draft: Project,
  preset: UrbanTransitionPreset,
): void {
  if (preset === 'custom') return;
  const seq = PRESET_SEQUENCES[preset];
  for (let i = 0; i < draft.sections.length; i += 1) {
    const sec = draft.sections[i]!;
    if (i === 0) {
      sec.transitionIn = createDefaultTransitionForType('cut');
      continue;
    }
    const prev = draft.sections[i - 1];
    if (prev?.typeId === 'matte_box_title' && prev.params.endsWithTileSpin) {
      sec.transitionIn = createDefaultTransitionForType('radialTileSpin', i % 2 === 0 ? 'cw' : 'ccw');
      continue;
    }
    if (prev?.typeId === 'center_title' && prev.params.outro === 'spin-out') {
      sec.transitionIn = createDefaultTransitionForType('spinZoomWhip', 'cw');
      continue;
    }
    const picked = seq[(i - 1) % seq.length]!;
    sec.transitionIn = createDefaultTransitionForType(picked, i % 2 === 0 ? 'cw' : 'ccw');
  }
}

/**
 * Applies a theme preset in one click: updates colors, fonts, decorations, grade, and BPM
 * while keeping EVERY user edit to section texts, media slots, and custom section overrides intact.
 */
export function applyUrbanThemeToProject(
  draft: Project,
  themeId: UrbanThemeId,
  sectionTypes: Record<string, SectionTypeDefinition>,
): void {
  const preset = URBAN_THEMES[themeId] ?? URBAN_THEMES['street-yellow'];
  draft.globalParams.theme = preset.id;
  draft.globalParams.accentColor = preset.accentColor;
  draft.globalParams.secondaryColor = preset.secondaryColor;
  draft.globalParams.darkColor = preset.darkColor;
  draft.globalParams.slateColor = preset.slateColor;
  draft.globalParams.splitTintColor = preset.splitTintColor;
  draft.globalParams.displayFont = preset.displayFont;
  draft.globalParams.microFont = preset.microFont;
  draft.globalParams.bpm = preset.bpm;
  draft.globalParams.decorStyle = preset.decorStyle;
  draft.globalParams.duotoneFootage = preset.duotoneFootage;
  draft.globalParams.vignette = preset.vignette;
  draft.globalParams.gradeStrength = preset.gradeStrength;

  if (draft.globalParams.transitionPreset !== 'custom') {
    draft.globalParams.transitionPreset = preset.transitionPreset;
    applyUrbanTransitionPreset(draft, preset.transitionPreset);
  }

  if (draft.globalParams.snapToBeat) {
    for (const sec of draft.sections) {
      const def = sectionTypes[sec.typeId];
      sec.duration = quantizeToHalfBeat(sec.duration, preset.bpm, def);
    }
  }
}

function renderUrbanThumb(seed: number): string {
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 72;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  paintDemoFrame(ctx, 128, 72, seed, 0.8);
  return canvas.toDataURL('image/png');
}

export const URBAN_DEMO_CLIP_IDS = [
  'urban_clip_01',
  'urban_clip_02',
  'urban_clip_03',
  'urban_clip_04',
  'urban_clip_05',
  'urban_clip_06',
] as const;

export const URBAN_DEMO_LOGO_ID = 'urban_logo_badge';

export function createUrbanDemoAssets(): Record<string, AssetMeta> {
  const seeds = [711, 733, 757, 787, 809, 829];
  const titles = [
    'Phố đêm Neon (Demo Clip)',
    'Nhịp điệu Skatepark (Demo Clip)',
    'Ánh đèn Metro (Demo Clip)',
    'Bê tông & Nắng gắt (Demo Clip)',
    'Chuyển động Góc rộng (Demo Clip)',
    'Studio Khói Đỏ (Demo Clip)',
  ];

  const assets: Record<string, AssetMeta> = {};
  for (let i = 0; i < URBAN_DEMO_CLIP_IDS.length; i += 1) {
    const id = URBAN_DEMO_CLIP_IDS[i]!;
    const seed = seeds[i]!;
    assets[id] = {
      id,
      name: titles[i]!,
      kind: 'video',
      mimeType: 'video/procedural',
      width: 1280,
      height: 720,
      duration: 8,
      sizeBytes: 320_000,
      isDemo: true,
      demoSeed: seed,
      thumbnailDataUrl: renderUrbanThumb(seed),
    };
  }

  assets[URBAN_DEMO_LOGO_ID] = {
    id: URBAN_DEMO_LOGO_ID,
    name: 'Biểu trưng Studio (Demo Logo)',
    kind: 'image',
    mimeType: 'image/png',
    width: 1280,
    height: 720,
    sizeBytes: 140_000,
    isDemo: true,
    demoSeed: 941,
    thumbnailDataUrl: renderUrbanThumb(941),
  };

  return assets;
}
