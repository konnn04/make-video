import { DEMO_ASSET_IDS, getDemoAssetsMetadata } from '@/engine/media/demoAssets';
import { quantizeToHalfBeat } from '@/engine/timeline/beatGrid';
import { createDefaultTransitionForType } from '@/engine/transitions';
import type {
  Project,
  SectionInstance,
  SectionTypeDefinition,
  SlotDefinition,
  TemplateDefinition,
  TransitionType,
} from '@/engine/types';
import { createStompOpenerRenderer } from './renderer';
import {
  Grid3x3Schema,
  ImpactWordSchema,
  LogoOutroSchema,
  OutlineFlickerSchema,
  QuadSchema,
  StompGlobalSchema,
  WhipPanSchema,
  WideCardSchema,
} from './schemas';

const MEDIA: SlotDefinition['accepts'] = ['image', 'video'];
const slot = (id: string, label: string, required = false): SlotDefinition => ({
  id,
  label,
  accepts: MEDIA,
  required,
});

const GRID_SLOTS: SlotDefinition[] = Array.from({ length: 9 }, (_, i) =>
  slot(`g${i + 1}`, i === 4 ? 'Ô giữa (hero)' : `Ô ${i + 1}`, i === 4),
);

export const STOMP_SECTION_TYPES: Record<string, SectionTypeDefinition> = {
  wide_card: {
    label: 'Thẻ chữ giãn rộng',
    schema: WideCardSchema,
    defaultParams: WideCardSchema.parse({}),
    slots: [slot('media', 'Nền', true), slot('media2', 'Nền 2 (đổi giữa chừng)')],
    minDuration: 0.6,
    maxDuration: 8,
    defaultDuration: 2.5,
    repeatable: true,
  },
  grid_3x3: {
    label: 'Lưới 3×3 trượt cột',
    schema: Grid3x3Schema,
    defaultParams: Grid3x3Schema.parse({}),
    slots: GRID_SLOTS,
    minDuration: 1.5,
    maxDuration: 8,
    defaultDuration: 4,
    repeatable: true,
  },
  impact_word: {
    label: 'Từ nhấn theo nhịp',
    schema: ImpactWordSchema,
    defaultParams: ImpactWordSchema.parse({}),
    slots: [slot('media', 'Ảnh / video', true)],
    minDuration: 0.5,
    maxDuration: 6,
    defaultDuration: 1,
    repeatable: true,
  },
  whip_pan: {
    label: 'Whip pan 2 cảnh',
    schema: WhipPanSchema,
    defaultParams: WhipPanSchema.parse({}),
    slots: [slot('a', 'Cảnh A', true), slot('b', 'Cảnh B', true)],
    minDuration: 1,
    maxDuration: 6,
    defaultDuration: 2,
    repeatable: true,
  },
  quad_2x2: {
    label: 'Chia 4 ô 2×2',
    schema: QuadSchema,
    defaultParams: QuadSchema.parse({}),
    slots: [slot('tl', 'Trên-trái', true), slot('tr', 'Trên-phải'), slot('bl', 'Dưới-trái'), slot('br', 'Dưới-phải')],
    minDuration: 1,
    maxDuration: 8,
    defaultDuration: 2,
    repeatable: true,
  },
  outline_flicker: {
    label: 'Chia đôi + chữ nhấp nháy',
    schema: OutlineFlickerSchema,
    defaultParams: OutlineFlickerSchema.parse({}),
    slots: [slot('a', 'Nửa trên', true), slot('b', 'Nửa dưới'), slot('c', 'Toàn khung (sau)')],
    minDuration: 1.2,
    maxDuration: 8,
    defaultDuration: 2.5,
    repeatable: true,
  },
  logo_outro: {
    label: 'Kết: logo nền tím',
    schema: LogoOutroSchema,
    defaultParams: LogoOutroSchema.parse({}),
    slots: [{ id: 'logo', label: 'Logo (PNG/SVG)', accepts: ['image'], required: false }],
    minDuration: 2.5,
    maxDuration: 12,
    defaultDuration: 6.2,
    repeatable: false,
    role: 'outro',
  },
};

const DEMO_IDS = Object.values(DEMO_ASSET_IDS);

export const stompOpenerTemplate: TemplateDefinition = {
  id: 'stomp-opener',
  name: 'Stomp Event Opener',
  category: 'Mở màn sự kiện',
  description:
    'Opener rock-stomp 42s: chữ giãn rộng, lưới 3×3 trượt cột + zoom, từ nhấn theo nhịp (chữ nổ tản, nhấp nháy viền/đặc), whip pan, chia 2×2 và kết logo nền tím.',
  aspectRatio: '16:9',
  accentColors: ['#1A153A', '#F26419'],
  renderBackend: 'pixi',
  backend: 'pixi',
  globalSchema: StompGlobalSchema,
  defaultGlobalParams: StompGlobalSchema.parse({}),
  sectionTypes: STOMP_SECTION_TYPES,

  onGlobalParamChange(draft, key) {
    if ((key === 'snapToBeat' || key === 'bpm') && Boolean(draft.globalParams.snapToBeat)) {
      const bpm = Number(draft.globalParams.bpm ?? 132);
      for (const sec of draft.sections) {
        if (sec.templateId && sec.templateId !== 'stomp-opener') continue;
        sec.duration = quantizeToHalfBeat(sec.duration, bpm, STOMP_SECTION_TYPES[sec.typeId]);
      }
    }
  },

  createDefaultProject(): Project {
    let n = 0;
    const m = () => DEMO_IDS[n++ % DEMO_IDS.length]!;
    let id = 0;
    const sec = (
      typeId: string,
      duration: number,
      params: Record<string, unknown>,
      slots: Record<string, string | null>,
      transition: TransitionType = 'cut',
    ): SectionInstance => ({
      id: `sec_stomp_${String(++id).padStart(2, '0')}`,
      templateId: 'stomp-opener',
      typeId,
      duration,
      params: { ...STOMP_SECTION_TYPES[typeId]!.defaultParams, ...params },
      slots,
      transitionIn: createDefaultTransitionForType(transition),
    });
    const beat = (word: string, dur: number, extra: Record<string, unknown> = {}, tr: TransitionType = 'cut') =>
      sec('impact_word', dur, { word, ...extra }, { media: m() }, tr);
    const ui = (dur: number, title: string, subtitle = '') =>
      sec(
        'wide_card',
        dur,
        { title, subtitle, entry: 'scrollUp', darken: title ? 0.3 : 0.05, sizePct: 4.2, textFadeOut: false },
        { media: m(), media2: null },
        'cut',
      );

    const sections: SectionInstance[] = [
      sec('wide_card', 2.5, { switchAt: 0.8 }, { media: m(), media2: m() }),
      sec('grid_3x3', 4, {}, Object.fromEntries(GRID_SLOTS.map((s) => [s.id, m()])), 'zoomPunch'),
      beat('', 1.1),
      beat('PEOPLE', 1),
      beat('DREAM', 1.9, { scatter: true }),
      sec('whip_pan', 2, {}, { a: m(), b: m() }, 'mirrorWhipVertical'),
      beat('MUSIC', 1),
      beat('ENJOY', 1, { bloom: 0.35 }),
      beat('COLORFUL', 1, { bloom: 0.42 }),
      beat('', 1),
      sec(
        'grid_3x3',
        3,
        { boldTitle: '', lightTitle: '', smpteCell: '3', whipIn: true, zoomAtPct: 0.7, slideAmount: 0.1 },
        Object.fromEntries(GRID_SLOTS.map((s) => [s.id, m()])),
        'slideLeft',
      ),
      sec('quad_2x2', 2, {}, { tl: m(), tr: m(), bl: m(), br: m() }),
      sec('outline_flicker', 2.5, {}, { a: m(), b: m(), c: m() }),
      ui(0.8, ''),
      ui(0.9, ''),
      ui(1, 'TO USE'),
      ui(0.9, 'FAST RENDER'),
      ui(0.9, ''),
      sec('quad_2x2', 2.1, {}, { tl: m(), tr: m(), bl: m(), br: m() }),
      sec('whip_pan', 1.9, { axis: 'y' }, { a: m(), b: m() }, 'slideUp'),
      beat('PIK TEMPLATES', 1.1),
      beat('', 2.2, { caption: 'THANKS FOR WATCHING', mirrorOut: true, punch: 0.04 }),
      sec('logo_outro', 6.2, {}, { logo: null }, 'mirrorWhipDiagonal'),
    ];

    return {
      version: 1,
      name: 'Stomp Event Opener',
      templateId: 'stomp-opener',
      output: { width: 1920, height: 1080, fps: 30 },
      globalParams: { ...StompGlobalSchema.parse({}) },
      sections,
      assets: getDemoAssetsMetadata(),
    };
  },

  createRenderer: createStompOpenerRenderer,
};
