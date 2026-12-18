import { getDemoAssetsMetadata } from '@/engine/media/demoAssets';
import { quantizeToHalfBeat } from '@/engine/timeline/beatGrid';
import { createDefaultTransitionForType } from '@/engine/transitions';
import type { Project, SectionInstance, SectionTypeDefinition, TemplateDefinition } from '@/engine/types';
import { createUrbanOpenerRenderer } from './renderer';
import {
  CenterTitleSchema,
  DuotoneTitleSchema,
  GiantMarqueeSchema,
  GlitchInterludeSchema,
  IntroZoomTitleSchema,
  MatteBoxTitleSchema,
  OutroLogoWashSchema,
  OutroTriptychSchema,
  StackedTitleSchema,
  TrackingTitleSchema,
  UrbanOpenerGlobalSchema,
} from './schemas';
import {
  applyUrbanThemeToProject,
  applyUrbanTransitionPreset,
  createUrbanDemoAssets,
  URBAN_DEMO_CLIP_IDS,
  URBAN_DEMO_LOGO_ID,
  type UrbanThemeId,
  type UrbanTransitionPreset,
} from './themes';

const MEDIA_SLOT = {
  id: 'media',
  label: 'Video / Ảnh nền Full-Bleed',
  accepts: ['video', 'image'] as ('image' | 'video')[],
  required: true,
};

const URBAN_SECTION_TYPES: Record<string, SectionTypeDefinition> = {
  intro_zoom_title: {
    label: '1. Mở màn Phóng xuyên chữ (Intro Zoom)',
    schema: IntroZoomTitleSchema,
    defaultParams: IntroZoomTitleSchema.parse({}),
    slots: [MEDIA_SLOT],
    minDuration: 1.0,
    maxDuration: 2.5,
    defaultDuration: 1.4,
    repeatable: false,
  },
  giant_marquee: {
    label: '2. Chữ Khổng lồ Lướt ngang (Giant Marquee)',
    schema: GiantMarqueeSchema,
    defaultParams: GiantMarqueeSchema.parse({}),
    slots: [MEDIA_SLOT],
    minDuration: 1.0,
    maxDuration: 2.5,
    defaultDuration: 1.5,
    repeatable: true,
  },
  stacked_title: {
    label: '3. Tiêu đề 2 dòng Xếp chồng (Stacked Title)',
    schema: StackedTitleSchema,
    defaultParams: StackedTitleSchema.parse({}),
    slots: [
      MEDIA_SLOT,
      {
        id: 'secondMedia',
        label: 'Media 2 (Đổi ở 55% bằng Slice dọc)',
        accepts: ['video', 'image'],
        required: false,
      },
    ],
    minDuration: 1.2,
    maxDuration: 3.0,
    defaultDuration: 1.8,
    repeatable: true,
  },
  center_title: {
    label: '4. Tiêu đề Tâm & Hạt vuông (Center Title)',
    schema: CenterTitleSchema,
    defaultParams: CenterTitleSchema.parse({}),
    slots: [MEDIA_SLOT],
    minDuration: 1.0,
    maxDuration: 2.8,
    defaultDuration: 1.6,
    repeatable: true,
  },
  tracking_title: {
    label: '5. Tiêu đề Giãn/Nén chữ (Tracking Title)',
    schema: TrackingTitleSchema,
    defaultParams: TrackingTitleSchema.parse({}),
    slots: [MEDIA_SLOT],
    minDuration: 1.2,
    maxDuration: 3.0,
    defaultDuration: 1.9,
    repeatable: true,
  },
  matte_box_title: {
    label: '6. Tiêu đề Hộp màu (Matte Box)',
    schema: MatteBoxTitleSchema,
    defaultParams: MatteBoxTitleSchema.parse({}),
    slots: [MEDIA_SLOT],
    minDuration: 1.4,
    maxDuration: 3.0,
    defaultDuration: 1.9,
    repeatable: true,
  },
  duotone_title: {
    label: '7. Tiêu đề Duotone & Sọc chéo',
    schema: DuotoneTitleSchema,
    defaultParams: DuotoneTitleSchema.parse({}),
    slots: [MEDIA_SLOT],
    minDuration: 1.2,
    maxDuration: 2.6,
    defaultDuration: 1.6,
    repeatable: true,
  },
  glitch_interlude: {
    label: '8. Khúc dạo Glitch nhịp (Glitch Interlude)',
    schema: GlitchInterludeSchema,
    defaultParams: GlitchInterludeSchema.parse({}),
    slots: [MEDIA_SLOT],
    minDuration: 0.8,
    maxDuration: 2.0,
    defaultDuration: 1.2,
    repeatable: true,
  },
  outro_triptych: {
    label: '9. Kết 3 Khung Letterbox (Outro Triptych)',
    schema: OutroTriptychSchema,
    defaultParams: OutroTriptychSchema.parse({}),
    slots: [
      { id: 'left', label: 'Khung trái (0-14%)', accepts: ['video', 'image'], required: false },
      { id: 'center', label: 'Khung giữa (18-82%)', accepts: ['video', 'image'], required: true },
      { id: 'right', label: 'Khung phải (86-100%)', accepts: ['video', 'image'], required: false },
      { id: 'logo', label: 'Ảnh Logo kết', accepts: ['image'], required: false },
    ],
    minDuration: 3.0,
    maxDuration: 6.0,
    defaultDuration: 4.2,
    repeatable: false,
  },
  outro_logo_wash: {
    label: '10. Kết Nhuộm Đỏ Grunge & Logo (Outro Wash)',
    schema: OutroLogoWashSchema,
    defaultParams: OutroLogoWashSchema.parse({}),
    slots: [
      MEDIA_SLOT,
      { id: 'logo', label: 'Ảnh Logo kết', accepts: ['image'], required: false },
    ],
    minDuration: 3.0,
    maxDuration: 8.0,
    defaultDuration: 5.0,
    repeatable: false,
  },
};

export const urbanOpenerTemplate: TemplateDefinition = {
  id: 'urban-opener',
  name: 'Urban Opener & Glitch Whip',
  category: 'Promo / Fast Beat',
  description:
    'Opener nhịp nhanh theo beat với chuyển cảnh Spin/Mirror Whip, Slice Glitch 30Hz, chữ động từng ký tự và 2 theme đổi trong 1 cú nhấp.',
  aspectRatio: '16:9',
  accentColors: ['#111317', '#F7E800'],
  renderBackend: 'pixi',
  backend: 'pixi',
  globalSchema: UrbanOpenerGlobalSchema,
  defaultGlobalParams: UrbanOpenerGlobalSchema.parse({}),
  sectionTypes: URBAN_SECTION_TYPES,

  onGlobalParamChange(draft, key, value) {
    if (key === 'theme') {
      applyUrbanThemeToProject(draft, value as UrbanThemeId, URBAN_SECTION_TYPES);
      return;
    }
    if (key === 'transitionPreset') {
      applyUrbanTransitionPreset(draft, value as UrbanTransitionPreset);
      return;
    }
    if ((key === 'snapToBeat' || key === 'bpm') && Boolean(draft.globalParams.snapToBeat)) {
      const bpm = Number(draft.globalParams.bpm ?? 128);
      for (const sec of draft.sections) {
        sec.duration = quantizeToHalfBeat(sec.duration, bpm, URBAN_SECTION_TYPES[sec.typeId]);
      }
    }
  },

  createDefaultProject(): Project {
    const urbanAssets = createUrbanDemoAssets();
    const assets = { ...getDemoAssetsMetadata(), ...urbanAssets };
    const clip = (idx: number) => URBAN_DEMO_CLIP_IDS[idx % URBAN_DEMO_CLIP_IDS.length]!;
    const bpm = 128;
    const q = (dur: number, typeId: string) =>
      quantizeToHalfBeat(dur, bpm, URBAN_SECTION_TYPES[typeId]);

    const sections: SectionInstance[] = [
      {
        id: 'sec_uo_01_intro',
        typeId: 'intro_zoom_title',
        duration: q(1.4, 'intro_zoom_title'),
        params: IntroZoomTitleSchema.parse({ title: 'OPENER' }),
        slots: { media: clip(0) },
        transitionIn: createDefaultTransitionForType('cut'),
      },
      {
        id: 'sec_uo_02_marquee',
        typeId: 'giant_marquee',
        duration: q(1.5, 'giant_marquee'),
        params: GiantMarqueeSchema.parse({ word: 'URBAN', style: 'knockout', direction: 'left' }),
        slots: { media: clip(1) },
        transitionIn: createDefaultTransitionForType('zoomPunch'),
      },
      {
        id: 'sec_uo_03_stacked',
        typeId: 'stacked_title',
        duration: q(1.8, 'stacked_title'),
        params: StackedTitleSchema.parse({
          line1: 'MODERN',
          line2: 'OPENER',
          position: 'left-middle',
        }),
        slots: { media: clip(2), secondMedia: null },
        transitionIn: createDefaultTransitionForType('sliceCutVertical'),
      },
      {
        id: 'sec_uo_04_center_confetti',
        typeId: 'center_title',
        duration: q(1.6, 'center_title'),
        params: CenterTitleSchema.parse({ word: 'STREET', extras: 'particles', outro: 'none' }),
        slots: { media: clip(3) },
        transitionIn: createDefaultTransitionForType('blockGlitchCut'),
      },
      {
        id: 'sec_uo_05_stacked_br',
        typeId: 'stacked_title',
        duration: q(1.8, 'stacked_title'),
        params: StackedTitleSchema.parse({
          line1: 'FRESH',
          line2: 'VISION',
          position: 'bottom-right',
          accentBars: true,
        }),
        slots: { media: clip(4), secondMedia: null },
        transitionIn: createDefaultTransitionForType('sliceCutHorizontal'),
      },
      {
        id: 'sec_uo_06_marquee_outline',
        typeId: 'giant_marquee',
        duration: q(1.5, 'giant_marquee'),
        params: GiantMarqueeSchema.parse({
          word: 'MOTION',
          style: 'outline',
          opacity: 0.9,
          direction: 'right',
          useAccentColor: true,
        }),
        slots: { media: clip(5) },
        transitionIn: createDefaultTransitionForType('zoomPunch'),
      },
      {
        id: 'sec_uo_07_matte_tile',
        typeId: 'matte_box_title',
        duration: q(1.9, 'matte_box_title'),
        params: MatteBoxTitleSchema.parse({
          text: 'ACTION',
          subtext: 'PURE ENERGY',
          endsWithTileSpin: true,
        }),
        slots: { media: clip(0) },
        transitionIn: { ...createDefaultTransitionForType('zoomPunch'), duration: 0.15 },
      },
      {
        id: 'sec_uo_08_tracking_expand',
        typeId: 'tracking_title',
        duration: q(1.9, 'tracking_title'),
        params: TrackingTitleSchema.parse({ line1: 'OPENER', mode: 'expand' }),
        slots: { media: clip(1) },
        transitionIn: createDefaultTransitionForType('radialTileSpin'),
      },
      {
        id: 'sec_uo_09_glitch',
        typeId: 'glitch_interlude',
        duration: q(1.2, 'glitch_interlude'),
        params: GlitchInterludeSchema.parse({}),
        slots: { media: clip(2) },
        transitionIn: createDefaultTransitionForType('blockGlitchCut'),
      },
      {
        id: 'sec_uo_10_center_spin',
        typeId: 'center_title',
        duration: q(1.6, 'center_title'),
        params: CenterTitleSchema.parse({
          word: 'IMPACT',
          useAccentColor: true,
          extras: 'crossMarks',
          outro: 'spin-out',
        }),
        slots: { media: clip(3) },
        transitionIn: createDefaultTransitionForType('blockGlitchCut'),
      },
      {
        id: 'sec_uo_11_stacked_swap',
        typeId: 'stacked_title',
        duration: q(1.9, 'stacked_title'),
        params: StackedTitleSchema.parse({
          line1: 'BOLD',
          line2: 'STORIES',
          position: 'bottom-left',
        }),
        slots: { media: clip(4), secondMedia: clip(5) },
        transitionIn: createDefaultTransitionForType('spinZoomWhip', 'cw'),
      },
      {
        id: 'sec_uo_12_tracking_compress',
        typeId: 'tracking_title',
        duration: q(1.9, 'tracking_title'),
        params: TrackingTitleSchema.parse({ line1: 'UNSTOPPABLE', mode: 'compress' }),
        slots: { media: clip(0) },
        transitionIn: createDefaultTransitionForType('blockWipeUp', 'up'),
      },
      {
        id: 'sec_uo_13_duotone',
        typeId: 'duotone_title',
        duration: q(1.6, 'duotone_title'),
        params: DuotoneTitleSchema.parse({
          word: 'RHYTHM',
          secondWord: 'FLOW',
          splitReveal: true,
          stripes: true,
        }),
        slots: { media: clip(1) },
        transitionIn: createDefaultTransitionForType('mirrorWhipVertical'),
      },
      {
        id: 'sec_uo_14_outro',
        typeId: 'outro_triptych',
        duration: q(4.2, 'outro_triptych'),
        params: OutroTriptychSchema.parse({ tagline: 'YOURSITE.COM' }),
        slots: {
          left: clip(2),
          center: clip(3),
          right: clip(4),
          logo: URBAN_DEMO_LOGO_ID,
        },
        transitionIn: createDefaultTransitionForType('flashCut'),
      },
    ];

    return {
      version: 1,
      name: 'Urban Opener 128 BPM',
      templateId: 'urban-opener',
      output: { width: 1920, height: 1080, fps: 30 },
      globalParams: UrbanOpenerGlobalSchema.parse({}),
      sections,
      assets,
    };
  },

  createRenderer: createUrbanOpenerRenderer,
};
