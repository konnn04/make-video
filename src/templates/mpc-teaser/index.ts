import { DEMO_ASSET_IDS, getDemoAssetsMetadata } from '@/engine/media/demoAssets';
import { quantizeToHalfBeat } from '@/engine/timeline/beatGrid';
import { createDefaultTransitionForType } from '@/engine/transitions';
import type {
  Project,
  SectionInstance,
  SectionTypeDefinition,
  SlotDefinition,
  TemplateDefinition,
  TransitionIn,
  TransitionType,
} from '@/engine/types';
import { createMpcTeaserRenderer } from './renderer';
import {
  ColumnsSchema,
  CtaSchema,
  FlashSchema,
  GlideSchema,
  HoldSchema,
  MpcGlobalSchema,
  OutroSchema,
  Split3Schema,
  SmokeSchema,
  TwoToneSchema,
} from './schemas';

const slot = (id: string, label: string, required = false): SlotDefinition => ({ id, label, accepts: ['image', 'video'], required });
const range = (n: number, make: (i: number) => SlotDefinition) => Array.from({ length: n }, (_, i) => make(i));

type Def = Omit<SectionTypeDefinition, 'defaultParams'> & { defaultParams?: Record<string, unknown> };
const def = (d: Def): SectionTypeDefinition => ({ ...d, defaultParams: d.defaultParams ?? (d.schema.parse({}) as Record<string, unknown>) });

export const MPC_SECTION_TYPES: Record<string, SectionTypeDefinition> = {
  mpc_flash: def({
    label: 'Mở đầu: flash trắng + logo CLB',
    schema: FlashSchema,
    slots: [slot('bg', 'Nền (code / video)'), slot('logo', 'Logo CLB')],
    minDuration: 0.8,
    maxDuration: 3,
    defaultDuration: 1,
    repeatable: false,
    role: 'intro',
  }),
  mpc_smoke: def({
    label: 'Thẻ chữ trên nền khói',
    schema: SmokeSchema,
    slots: [],
    minDuration: 0.6,
    maxDuration: 3,
    defaultDuration: 1.1,
    repeatable: true,
  }),
  mpc_hold: def({
    label: 'Ảnh toàn khung (giữ nhịp)',
    schema: HoldSchema,
    slots: [slot('media', 'Ảnh / video', true)],
    minDuration: 0.4,
    maxDuration: 4,
    defaultDuration: 1.4,
    repeatable: true,
  }),
  mpc_glide: def({
    label: 'Tường 3×3: lùi – lia – lao vào',
    schema: GlideSchema,
    slots: range(9, (i) => slot(`g${i + 1}`, i === 4 ? 'Ô giữa' : `Ô ${i + 1}`, i === 4)),
    minDuration: 0.5,
    maxDuration: 2.5,
    defaultDuration: 0.8,
    repeatable: true,
  }),
  mpc_twotone: def({
    label: 'Thẻ 2 màu (+ hộp tên)',
    schema: TwoToneSchema,
    slots: [slot('media', 'Ảnh / video', true)],
    minDuration: 1,
    maxDuration: 5,
    defaultDuration: 2.1,
    repeatable: true,
  }),
  mpc_columns: def({
    label: 'Tường 6 cột UI cuộn ngược chiều',
    schema: ColumnsSchema,
    slots: range(12, (i) => slot(`c${i + 1}`, `Ảnh giao diện ${i + 1}`)),
    minDuration: 1.5,
    maxDuration: 6,
    defaultDuration: 3.2,
    repeatable: true,
  }),
  mpc_split3: def({
    label: 'Chia 3 cột (vòng thi)',
    schema: Split3Schema,
    slots: range(3, (i) => slot(`r${i + 1}`, `Cột ${i + 1}`, true)),
    minDuration: 1.5,
    maxDuration: 5,
    defaultDuration: 2.4,
    repeatable: true,
  }),
  mpc_cta: def({
    label: 'Kêu gọi: đổi chữ từng ký tự',
    schema: CtaSchema,
    slots: [slot('media', 'Ảnh / video', true)],
    minDuration: 1.2,
    maxDuration: 4,
    defaultDuration: 1.7,
    repeatable: false,
  }),
  mpc_outro: def({
    label: 'Kết: sao bay + logo sự kiện',
    schema: OutroSchema,
    slots: [slot('logo', 'Logo sự kiện')],
    minDuration: 4,
    maxDuration: 14,
    defaultDuration: 8.7,
    repeatable: false,
    role: 'outro',
  }),
};

const DEMO_IDS = Object.values(DEMO_ASSET_IDS);

export const mpcTeaserTemplate: TemplateDefinition = {
  id: 'mpc-teaser',
  name: 'Event Teaser · Tường 3×3',
  category: 'Teaser sự kiện / cuộc thi',
  description:
    'Teaser sự kiện 44s nhịp funk: câu chữ trên nền khói, camera lướt trên tường ảnh 3×3, tường 6 cột UI cuộn ngược chiều, thẻ 2 màu có hộp tên, đổi chữ từng ký tự và outro sao bay phát sáng cyan.',
  aspectRatio: '16:9',
  accentColors: ['#E86F12', '#4CE0F5'],
  renderBackend: 'pixi',
  backend: 'pixi',
  globalSchema: MpcGlobalSchema,
  defaultGlobalParams: MpcGlobalSchema.parse({}),
  sectionTypes: MPC_SECTION_TYPES,

  onGlobalParamChange(draft, key) {
    if ((key === 'snapToBeat' || key === 'bpm') && Boolean(draft.globalParams.snapToBeat)) {
      const bpm = Number(draft.globalParams.bpm ?? 118);
      for (const sec of draft.sections) {
        if (sec.templateId && sec.templateId !== 'mpc-teaser') continue;
        sec.duration = quantizeToHalfBeat(sec.duration, bpm, MPC_SECTION_TYPES[sec.typeId]);
      }
    }
  },

  createDefaultProject(): Project {
    let n = 0;
    const next = () => DEMO_IDS[n++ % DEMO_IDS.length]!;
    let id = 0;
    const tr = (type: TransitionType, duration?: number): TransitionIn => {
      const t = createDefaultTransitionForType(type);
      return duration === undefined ? t : { ...t, duration };
    };
    const sec = (
      typeId: string,
      duration: number,
      params: Record<string, unknown>,
      transition: TransitionIn,
      fill: 'all' | 'required' = 'required',
    ): SectionInstance => {
      const d = MPC_SECTION_TYPES[typeId]!;
      const slots: Record<string, string | null> = {};
      for (const s of d.slots) slots[s.id] = fill === 'all' || s.required ? next() : null;
      return {
        id: `sec_mpc_${String(++id).padStart(2, '0')}`,
        templateId: 'mpc-teaser',
        typeId,
        duration,
        params: { ...d.defaultParams, ...params },
        slots,
        transitionIn: transition,
      };
    };
    const smoke = (phrase: string, dur: number) => sec('mpc_smoke', dur, { phrase }, tr('crossfade', 0.1));
    const hold = (dur: number) => sec('mpc_hold', dur, {}, tr('slideLeft', 0.3));
    const glide = (dur: number, from: number, to: number) => sec('mpc_glide', dur, { fromCell: from, toCell: to }, tr('cut'), 'all');
    const two = (dur: number, p: Record<string, unknown>, t: TransitionIn = tr('slideLeft', 0.35)) => sec('mpc_twotone', dur, p, t);

    const sections: SectionInstance[] = [
      sec('mpc_flash', 1, {}, tr('cut')),
      smoke('THÁNG 8 NÀY', 1.3),
      smoke('CUỘC THI HỌC THUẬT', 1.1),
      smoke('THỂ HIỆN KỸ NĂNG', 1),
      smoke('ĐAM MÊ LẬP TRÌNH', 1),
      smoke('THIẾT KẾ WEBSITE', 1),
      smoke('SẮP TRỞ LẠI?', 1.4),
      hold(0.5),
      glide(0.7, 4, 5),
      hold(0.8),
      hold(1.5),
      glide(0.7, 5, 2),
      hold(1.4),
      glide(0.8, 5, 8),
      hold(2),
      two(1.1, { topLine: 'LÀ NƠI', accentLine: 'LÝ TƯỞNG', align: 'center', topPct: 5.5, accentPct: 12, showNameplate: false }, tr('slideUp', 0.3)),
      sec('mpc_columns', 3.2, {}, tr('slideUp', 0.4), 'all'),
      two(1.9, { topLine: 'DIỄN RA', accentLine: '3 GIAI ĐOẠN', align: 'midLeft', topPct: 9.5, accentPct: 11 }, tr('cut')),
      sec('mpc_split3', 2.4, {}, tr('cross_grid_slide', 0.5)),
      two(1.7, { topLine: 'TIẾP CẬN', accentLine: 'CÁC DOANH NGHIỆP', topPct: 6.2, accentPct: 8.5, indentPct: 11 }, tr('crossfade', 0.4)),
      two(2.3, { topLine: 'BAN GIÁM KHẢO', accentLine: 'GIÀU KINH NGHIỆM', showNameplate: true, indentPct: 16 }),
      two(2.3, { topLine: 'GIAO LƯU', accentLine: 'HỌC HỎI', topPct: 8.2, accentPct: 10, indentPct: 5 }, tr('slideLeft', 0.4)),
      two(1.4, { topLine: 'PHẦN THƯỞNG', accentLine: 'GIÁ TRỊ CAO', topPct: 7.8, accentPct: 9.8, indentPct: 31 }),
      glide(1.3, 5, 6),
      sec('mpc_cta', 1.7, {}, tr('zoom', 0.4)),
      sec('mpc_outro', 8.7, {}, tr('flashCut', 0.15)),
    ];

    return {
      version: 1,
      name: 'Event Teaser · Tường 3×3',
      templateId: 'mpc-teaser',
      output: { width: 1920, height: 1080, fps: 30 },
      globalParams: { ...MpcGlobalSchema.parse({}) },
      sections,
      assets: getDemoAssetsMetadata(),
    };
  },

  createRenderer: createMpcTeaserRenderer,
};
