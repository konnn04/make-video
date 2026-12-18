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
import { createOrangeToggleRenderer } from './renderer';
import {
  CardGallerySchema,
  CircleIntroSchema,
  ContactOutroSchema,
  DualCardsSchema,
  OrangeGlobalSchema,
  ThreeCirclesSchema,
} from './schemas';

const slot = (id: string, label: string, required = false): SlotDefinition => ({
  id,
  label,
  accepts: ['image', 'video'],
  required,
});

export const ORANGE_SECTION_TYPES: Record<string, SectionTypeDefinition> = {
  circle_intro: {
    label: 'Giới thiệu: ảnh tròn lớn',
    schema: CircleIntroSchema,
    defaultParams: CircleIntroSchema.parse({}),
    slots: [slot('photo', 'Ảnh tròn', true)],
    minDuration: 2.5,
    maxDuration: 8,
    defaultDuration: 4,
    repeatable: true,
    role: 'intro',
  },
  three_circles: {
    label: 'Infographic 3 vòng tròn',
    schema: ThreeCirclesSchema,
    defaultParams: ThreeCirclesSchema.parse({}),
    slots: [slot('photo1', 'Ảnh 1', true), slot('photo2', 'Ảnh 2', true), slot('photo3', 'Ảnh 3', true)],
    minDuration: 4,
    maxDuration: 14,
    defaultDuration: 7.9,
    repeatable: true,
  },
  dual_cards: {
    label: 'Sự kiện: 2 thẻ ảnh nghiêng',
    schema: DualCardsSchema,
    defaultParams: DualCardsSchema.parse({}),
    slots: [
      slot('l1', 'Thẻ trái — ảnh 1', true),
      slot('l2', 'Thẻ trái — ảnh 2'),
      slot('r1', 'Thẻ phải — ảnh 1', true),
      slot('r2', 'Thẻ phải — ảnh 2'),
    ],
    minDuration: 4,
    maxDuration: 14,
    defaultDuration: 8,
    repeatable: true,
  },
  card_gallery: {
    label: 'Thư viện 1 khung + chú thích',
    schema: CardGallerySchema,
    defaultParams: CardGallerySchema.parse({}),
    slots: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'].map((id, i) => slot(id, `Ảnh ${i + 1}`, i === 0)),
    minDuration: 3,
    maxDuration: 24,
    defaultDuration: 8.2,
    repeatable: true,
  },
  contact_outro: {
    label: 'Kết: cảm ơn + liên hệ',
    schema: ContactOutroSchema,
    defaultParams: ContactOutroSchema.parse({}),
    slots: [],
    minDuration: 3,
    maxDuration: 12,
    defaultDuration: 5.4,
    repeatable: false,
    role: 'outro',
  },
};

const DEMO_IDS = Object.values(DEMO_ASSET_IDS);

export const orangeToggleTemplate: TemplateDefinition = {
  id: 'orange-toggle',
  name: 'Orange Toggle Explainer',
  category: 'Giới thiệu CLB / công ty',
  description:
    'Video giới thiệu tổ chức nền cam: ảnh tròn lớn, nút gạt vàng-trắng, infographic 3 vòng tròn, thẻ sự kiện nghiêng đổi ảnh tại chỗ, thư viện chú thích và trang liên hệ. Đổi 5 màu là ra nhận diện mới.',
  aspectRatio: '16:9',
  accentColors: ['#FF5500', '#FFCE00'],
  renderBackend: 'pixi',
  backend: 'pixi',
  globalSchema: OrangeGlobalSchema,
  defaultGlobalParams: OrangeGlobalSchema.parse({}),
  sectionTypes: ORANGE_SECTION_TYPES,

  onGlobalParamChange(draft, key) {
    if ((key === 'snapToBeat' || key === 'bpm') && Boolean(draft.globalParams.snapToBeat)) {
      const bpm = Number(draft.globalParams.bpm ?? 114);
      for (const sec of draft.sections) {
        if (sec.templateId && sec.templateId !== 'orange-toggle') continue;
        sec.duration = quantizeToHalfBeat(sec.duration, bpm, ORANGE_SECTION_TYPES[sec.typeId]);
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
      transition: TransitionType = 'sliceCutHorizontal',
    ): SectionInstance => ({
      id: `sec_orange_${String(++id).padStart(2, '0')}`,
      templateId: 'orange-toggle',
      typeId,
      duration,
      params: { ...ORANGE_SECTION_TYPES[typeId]!.defaultParams, ...params },
      slots,
      transitionIn: createDefaultTransitionForType(transition),
    });

    const sections: SectionInstance[] = [
      sec('circle_intro', 3.9, {}, { photo: m() }, 'cut'),
      sec('circle_intro', 4.3, { leadIn: 'Là CLB trực thuộc', headline: 'KHOA CÔNG NGHỆ\nTHÔNG TIN', photoSide: 'left' }, { photo: m() }),
      sec('three_circles', 7.9, {}, { photo1: m(), photo2: m(), photo3: m() }),
      sec('dual_cards', 8.1, {}, { l1: m(), l2: m(), r1: m(), r2: m() }, 'crossfade'),
      sec('dual_cards', 8, { eventName: 'RoboCode' }, { l1: m(), l2: m(), r1: m(), r2: m() }, 'crossfade'),
      sec('dual_cards', 8, { category: 'Các hoạt động khác', eventName: 'The Open Clubs', order: 'rightFirst' }, { l1: m(), l2: m(), r1: m(), r2: m() }, 'crossfade'),
      sec('card_gallery', 8.2, {}, { p1: m(), p2: m(), p3: m(), p4: m(), p5: null, p6: null }),
      sec('contact_outro', 5.4, {}, {}, 'crossfade'),
    ];

    return {
      version: 1,
      name: 'Orange Toggle Explainer',
      templateId: 'orange-toggle',
      output: { width: 1920, height: 1080, fps: 30 },
      globalParams: { ...OrangeGlobalSchema.parse({}) },
      sections,
      assets: getDemoAssetsMetadata(),
    };
  },

  createRenderer: createOrangeToggleRenderer,
};
