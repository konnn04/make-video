import { DEMO_ASSET_IDS, getDemoAssetsMetadata } from '@/engine/media/demoAssets';
import { createDefaultTransitionForType } from '@/engine/transitions';
import type {
  Project,
  SectionInstance,
  SectionTypeDefinition,
  SlotDefinition,
  TemplateDefinition,
  TransitionType,
} from '@/engine/types';
import { IMAGE_SLOT_IDS, makeLayer, visibleSlotsOf, type Layer } from './layers';
import { createFreeCanvasRenderer } from './renderer';
import { FreeGlobalSchema, FreeSectionSchema } from './schemas';

const SLOTS: SlotDefinition[] = IMAGE_SLOT_IDS.map((id, i) => ({
  id,
  label: `Ảnh ${i + 1}`,
  accepts: ['image', 'video'],
  required: false,
}));

const T = (patch: Partial<Layer>) => makeLayer('text', patch);
const I = (patch: Partial<Layer>) => makeLayer('image', patch);
const S = (patch: Partial<Layer>) => makeLayer('shape', patch);

/** Mỗi "loại section" tự do chỉ khác nhau ở bộ layer mặc định — người dùng sửa/thêm/bớt layer thoải mái. */
interface Preset {
  label: string;
  duration: number;
  layers: () => Layer[];
  role?: 'intro' | 'outro';
}

const PRESETS: Record<string, Preset> = {
  free_blank: { label: 'Trống (tự do)', duration: 4, layers: () => [] },
  free_title: {
    label: 'Tiêu đề',
    duration: 4,
    role: 'intro',
    layers: () => [
      S({ id: 'bar', name: 'Thanh nhấn', x: 0.5, y: 0.37, w: 0.12, h: 0.008, fill: '@accent', animIn: 'wipe', start: 0.1 }),
      T({ id: 'title', name: 'Tiêu đề', text: 'TIÊU ĐỀ CHÍNH', x: 0.5, y: 0.47, w: 0.84, size: 0.12, weight: '900', animIn: 'slideUp', start: 0.2, upper: true }),
      T({ id: 'sub', name: 'Phụ đề', text: 'Dòng giới thiệu ngắn gọn', x: 0.5, y: 0.62, w: 0.7, size: 0.045, weight: '400', animIn: 'fade', start: 0.6, color: '@accent' }),
    ],
  },
  free_photo: {
    label: 'Ảnh toàn khung + chữ',
    duration: 4,
    layers: () => [
      I({ id: 'photo', name: 'Ảnh nền', slot: 'm1', x: 0.5, y: 0.5, w: 1, h: 1, animIn: 'none', loop: 'kenburns' }),
      S({ id: 'shade', name: 'Phủ tối', x: 0.5, y: 0.86, w: 1, h: 0.28, fill: '#000000', opacity: 0.45, animIn: 'fade' }),
      T({ id: 'cap', name: 'Chú thích', text: 'Chú thích cho bức ảnh', x: 0.5, y: 0.86, w: 0.84, size: 0.06, animIn: 'slideUp', start: 0.3, shadow: true }),
    ],
  },
  free_split: {
    label: '2 ảnh chia đôi',
    duration: 5,
    layers: () => [
      I({ id: 'a', name: 'Ảnh trái', slot: 'm1', x: 0.25, y: 0.5, w: 0.5, h: 1, animIn: 'slideDown', animDur: 0.6 }),
      I({ id: 'b', name: 'Ảnh phải', slot: 'm2', x: 0.75, y: 0.5, w: 0.5, h: 1, animIn: 'slideUp', animDur: 0.6, start: 0.15 }),
      T({ id: 'txt', name: 'Chữ giữa', text: 'TRƯỚC  |  SAU', x: 0.5, y: 0.5, w: 0.6, size: 0.08, weight: '900', animIn: 'pop', start: 0.7, shadow: true }),
    ],
  },
  free_trio: {
    label: '3 ảnh liên tiếp',
    duration: 5,
    layers: () => [
      I({ id: 'a', name: 'Ảnh 1', slot: 'm1', x: 0.18, y: 0.5, w: 0.3, h: 0.7, radius: 0.08, animIn: 'zoom', shadow: true }),
      I({ id: 'b', name: 'Ảnh 2', slot: 'm2', x: 0.5, y: 0.5, w: 0.3, h: 0.7, radius: 0.08, animIn: 'zoom', start: 0.2, shadow: true }),
      I({ id: 'c', name: 'Ảnh 3', slot: 'm3', x: 0.82, y: 0.5, w: 0.3, h: 0.7, radius: 0.08, animIn: 'zoom', start: 0.4, shadow: true }),
      T({ id: 'txt', name: 'Tiêu đề', text: 'Ba khoảnh khắc', x: 0.5, y: 0.9, w: 0.8, size: 0.06, animIn: 'fade', start: 0.8 }),
    ],
  },
  free_quote: {
    label: 'Trích dẫn',
    duration: 5,
    layers: () => [
      T({ id: 'mark', name: 'Dấu ngoặc', text: '“', x: 0.5, y: 0.28, w: 0.2, size: 0.3, weight: '900', color: '@accent', animIn: 'pop' }),
      T({ id: 'q', name: 'Câu trích', text: 'Một câu nói đáng nhớ, đặt ở giữa khung hình.', x: 0.5, y: 0.52, w: 0.72, size: 0.065, weight: '600', animIn: 'fade', start: 0.4 }),
      T({ id: 'who', name: 'Tác giả', text: '— Tên tác giả', x: 0.5, y: 0.76, w: 0.6, size: 0.04, weight: '400', color: '@accent', animIn: 'slideUp', start: 1.1 }),
    ],
  },
  free_stat: {
    label: 'Số liệu lớn',
    duration: 4,
    layers: () => [
      S({ id: 'disc', name: 'Vòng nền', shape: 'ellipse', x: 0.5, y: 0.5, w: 0.5, h: 0.89, fill: '@accent2', opacity: 0.9, animIn: 'pop' }),
      T({ id: 'num', name: 'Con số', text: '120K', x: 0.5, y: 0.47, w: 0.6, size: 0.2, weight: '900', animIn: 'pop', start: 0.2 }),
      T({ id: 'lab', name: 'Nhãn', text: 'lượt xem mỗi tháng', x: 0.5, y: 0.66, w: 0.5, size: 0.04, weight: '400', animIn: 'fade', start: 0.7 }),
    ],
  },
  free_lower: {
    label: 'Ảnh + thanh tên (lower third)',
    duration: 4,
    layers: () => [
      I({ id: 'photo', name: 'Ảnh nền', slot: 'm1', x: 0.5, y: 0.5, w: 1, h: 1, animIn: 'none', loop: 'kenburns' }),
      S({ id: 'bar', name: 'Thanh', x: 0.3, y: 0.82, w: 0.5, h: 0.14, fill: '@accent', animIn: 'wipe', start: 0.3 }),
      T({ id: 'name', name: 'Tên', text: 'Nguyễn Văn A', x: 0.3, y: 0.795, w: 0.45, size: 0.05, weight: '900', color: '@bg', align: 'left', animIn: 'slideRight', start: 0.5 }),
      T({ id: 'role', name: 'Chức danh', text: 'Giám đốc sáng tạo', x: 0.3, y: 0.855, w: 0.45, size: 0.03, weight: '400', color: '@bg', align: 'left', animIn: 'fade', start: 0.8 }),
    ],
  },
  free_end: {
    label: 'Kết: cảm ơn / liên hệ',
    duration: 4,
    role: 'outro',
    layers: () => [
      T({ id: 'thx', name: 'Lời cảm ơn', text: 'CẢM ƠN ĐÃ XEM', x: 0.5, y: 0.42, w: 0.84, size: 0.1, weight: '900', animIn: 'slideUp' }),
      S({ id: 'bar', name: 'Thanh nhấn', x: 0.5, y: 0.54, w: 0.14, h: 0.008, fill: '@accent', animIn: 'wipe', start: 0.4 }),
      T({ id: 'ct', name: 'Liên hệ', text: 'hello@example.com  ·  0900 000 000', x: 0.5, y: 0.63, w: 0.8, size: 0.04, weight: '400', animIn: 'fade', start: 0.7 }),
    ],
  },
};

export const FREE_SECTION_TYPES: Record<string, SectionTypeDefinition> = Object.fromEntries(
  Object.entries(PRESETS).map(([typeId, p]) => [
    typeId,
    {
      label: p.label,
      schema: FreeSectionSchema,
      defaultParams: { ...FreeSectionSchema.parse({}), layers: p.layers() },
      slots: SLOTS,
      visibleSlots: visibleSlotsOf,
      minDuration: 1,
      maxDuration: 30,
      defaultDuration: p.duration,
      repeatable: true,
      role: p.role,
    } satisfies SectionTypeDefinition,
  ]),
);

export const freeCanvasTemplate: TemplateDefinition = {
  id: 'free-canvas',
  name: 'Tự do (Free Canvas)',
  category: 'Tự do · tự dựng',
  description:
    'Khung trắng để tự dựng: mỗi section gồm các layer chữ / ảnh / hình, chỉnh vị trí, màu, phông, hiệu ứng vào-ra từng layer. Có sẵn các khối: tiêu đề, ảnh+chữ, chia đôi, 3 ảnh, trích dẫn, số liệu, lower third, kết.',
  aspectRatio: '16:9',
  accentColors: ['#111827', '#FFCE00'],
  renderBackend: 'pixi',
  backend: 'pixi',
  globalSchema: FreeGlobalSchema,
  defaultGlobalParams: FreeGlobalSchema.parse({}),
  sectionTypes: FREE_SECTION_TYPES,

  createDefaultProject(): Project {
    const ids = Object.values(DEMO_ASSET_IDS);
    let n = 0;
    let id = 0;
    const sec = (typeId: string, transition: TransitionType = 'crossfade'): SectionInstance => {
      const def = FREE_SECTION_TYPES[typeId]!;
      const params = JSON.parse(JSON.stringify(def.defaultParams)) as Record<string, unknown>;
      const slots: Record<string, string | null> = {};
      for (const sl of visibleSlotsOf(params)) slots[sl] = ids[n++ % ids.length]!;
      return {
        id: `sec_free_${String(++id).padStart(2, '0')}`,
        templateId: 'free-canvas',
        typeId,
        duration: def.defaultDuration,
        params,
        slots,
        transitionIn: createDefaultTransitionForType(transition),
      };
    };
    return {
      version: 1,
      name: 'Dự án tự do',
      templateId: 'free-canvas',
      output: { width: 1920, height: 1080, fps: 30 },
      globalParams: { ...FreeGlobalSchema.parse({}) },
      sections: [
        sec('free_title', 'cut'),
        sec('free_photo'),
        sec('free_split', 'slideLeft'),
        sec('free_trio'),
        sec('free_stat', 'zoom'),
        sec('free_end'),
      ],
      assets: getDemoAssetsMetadata(),
    };
  },

  createRenderer: createFreeCanvasRenderer,
};
