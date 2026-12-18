import { z } from 'zod';
import { field } from '@/engine/schema/fieldMeta';
import { EASING_OPTIONS } from '@/lib/easing';

export const SplitGridGlobalSchema = z.object({
  lineColor: field(z.string().default('#FFFFFF'), {
    label: 'Màu đường chia lưới',
    control: 'color',
    group: 'Đường lưới (Grid Lines)',
  }),
  lineThicknessPx: field(z.number().min(1).max(8).default(2), {
    label: 'Độ dày đường lưới (1080p)',
    control: 'slider',
    min: 1,
    max: 8,
    step: 1,
    unit: 'px',
    group: 'Đường lưới (Grid Lines)',
  }),
  lineOpacity: field(z.number().min(0).max(1).default(0.95), {
    label: 'Độ đậm đường lưới',
    control: 'slider',
    min: 0,
    max: 1,
    step: 0.05,
    group: 'Đường lưới (Grid Lines)',
  }),
  gradePreset: field(z.enum(['warm film', 'neutral', 'cool', 'b&w']).default('warm film'), {
    label: 'Bộ màu phim (Preset)',
    control: 'select',
    options: [
      { value: 'warm film', label: 'Warm Film (Phim ấm)' },
      { value: 'neutral', label: 'Neutral (Trung tính)' },
      { value: 'cool', label: 'Cool Slate (Tông lạnh)' },
      { value: 'b&w', label: 'B&W Classic (Đen trắng)' },
    ],
    group: 'Màu phim & Ánh sáng',
  }),
  liftBlacks: field(z.number().min(0).max(0.15).default(0.04), {
    label: 'Nâng vùng tối (Lift Blacks)',
    control: 'slider',
    min: 0,
    max: 0.15,
    step: 0.01,
    group: 'Màu phim & Ánh sáng',
  }),
  warmth: field(z.number().min(-1).max(1).default(0.22), {
    label: 'Độ ấm màu (Warmth)',
    control: 'slider',
    min: -1,
    max: 1,
    step: 0.05,
    group: 'Màu phim & Ánh sáng',
  }),
  saturation: field(z.number().min(0).max(1.5).default(0.95), {
    label: 'Độ bão hòa (Saturation)',
    control: 'slider',
    min: 0,
    max: 1.5,
    step: 0.05,
    group: 'Màu phim & Ánh sáng',
  }),
  contrast: field(z.number().min(0.8).max(1.3).default(1.04), {
    label: 'Độ tương phản (Contrast)',
    control: 'slider',
    min: 0.8,
    max: 1.3,
    step: 0.02,
    group: 'Màu phim & Ánh sáng',
  }),
  vignette: field(z.number().min(0).max(1).default(0.25), {
    label: 'Tối viền nhẹ (Vignette)',
    control: 'slider',
    min: 0,
    max: 1,
    step: 0.05,
    group: 'Màu phim & Ánh sáng',
  }),
  grain: field(z.number().min(0).max(1).default(0), {
    label: 'Hạt phim (Film Grain)',
    control: 'slider',
    min: 0,
    max: 1,
    step: 0.05,
    group: 'Màu phim & Ánh sáng',
  }),
  lightLeak: field(z.number().min(0).max(1).default(0.2), {
    label: 'Lóe sáng đầu/cuối (Light Leak)',
    control: 'slider',
    min: 0,
    max: 1,
    step: 0.05,
    group: 'Màu phim & Ánh sáng',
  }),
  companionDesaturate: field(z.number().min(0).max(1).default(1.0), {
    label: 'Giảm màu ô phụ (Desaturate)',
    control: 'slider',
    min: 0,
    max: 1,
    step: 0.05,
    group: 'Ô ảnh phụ (Companion)',
  }),
  companionBlur: field(z.number().min(0).max(12).default(3), {
    label: 'Làm mờ ô phụ',
    control: 'slider',
    min: 0,
    max: 12,
    step: 0.5,
    unit: 'px',
    group: 'Ô ảnh phụ (Companion)',
  }),
  companionBrightness: field(z.number().min(-0.4).max(0.3).default(-0.08), {
    label: 'Độ sáng ô phụ',
    control: 'slider',
    min: -0.4,
    max: 0.3,
    step: 0.02,
    group: 'Ô ảnh phụ (Companion)',
  }),
  kenBurnsStrength: field(z.number().min(0).max(0.2).default(0.06), {
    label: 'Độ thu phóng Ken Burns',
    control: 'slider',
    min: 0,
    max: 0.2,
    step: 0.01,
    group: 'Chuyển động & Chữ',
  }),
  transitionDuration: field(z.number().min(0.2).max(1.5).default(0.65), {
    label: 'Thời gian chuyển mặc định',
    control: 'slider',
    min: 0.2,
    max: 1.5,
    step: 0.05,
    unit: 's',
    group: 'Chuyển động & Chữ',
  }),
  transitionEasing: field(
    z.enum(['easeInOutCubic', 'easeOutCubic', 'easeInOutSine', 'easeOutExpo']).default('easeInOutCubic'),
    {
      label: 'Easing chuyển cảnh',
      control: 'easing',
      options: EASING_OPTIONS.filter((o) =>
        ['easeInOutCubic', 'easeOutCubic', 'easeInOutSine', 'easeOutExpo', 'linear'].includes(o.value),
      ),
      group: 'Chuyển động & Chữ',
    },
  ),
  fontFamily: field(
    z.enum(['Barlow Condensed', 'Plus Jakarta Sans', 'Playfair Display', 'Oswald', 'Lora']).default('Barlow Condensed'),
    { label: 'Phông chữ tiêu đề', control: 'font', group: 'Chuyển động & Chữ' },
  ),
  titleTracking: field(z.number().min(0).max(0.6).default(0.12), {
    label: 'Giãn chữ tiêu đề (em)',
    control: 'slider',
    min: 0,
    max: 0.6,
    step: 0.02,
    unit: 'em',
    group: 'Chuyển động & Chữ',
  }),
  subtitleOn: field(z.boolean().default(true), {
    label: 'Hiển thị phụ đề',
    control: 'toggle',
    group: 'Chuyển động & Chữ',
  }),
  autoDuplicate: field(z.boolean().default(true), {
    label: 'Tự nhân bản ảnh chính vào ô trống',
    control: 'toggle',
    group: 'Chuyển động & Chữ',
  }),
});

export const IntroBannerSchema = z.object({
  title: field(z.string().default('TIMELESS FRAMES'), {
    label: 'Tiêu đề mở đầu',
    control: 'text',
    group: 'Nội dung',
  }),
  subtitle: field(z.string().default('CURATED VISUAL ANTHOLOGY'), {
    label: 'Phụ đề',
    control: 'text',
    group: 'Nội dung',
  }),
  splitSide: field(z.enum(['left', 'right']).default('left'), {
    label: 'Vị trí ảnh chính',
    control: 'select',
    options: [
      { value: 'left', label: 'Bên trái (75%)' },
      { value: 'right', label: 'Bên phải (75%)' },
    ],
    group: 'Bố cục',
  }),
});

export const VerticalSplit2PaneSchema = z.object({
  title: field(z.string().default('FREEDOM'), {
    label: 'Tiêu đề (Chữ nhỏ giãn rộng)',
    control: 'text',
    group: 'Nội dung',
  }),
  subtitle: field(z.string().default('LIGHT & STILLNESS'), {
    label: 'Phụ đề',
    control: 'text',
    group: 'Nội dung',
  }),
  splitSide: field(z.enum(['left', 'right']).default('left'), {
    label: 'Hướng chia khung',
    control: 'select',
    options: [
      { value: 'left', label: 'Chính trái · Phụ phải' },
      { value: 'right', label: 'Phụ trái · Chính phải' },
    ],
    group: 'Bố cục',
  }),
});

export const AsymmetricLGridSchema = z.object({
  title: field(z.string().default('MOMENTS'), {
    label: 'Tiêu đề',
    control: 'text',
    group: 'Nội dung',
  }),
  subtitle: field(z.string().default('FRAMED IN QUIET MOTION'), {
    label: 'Phụ đề',
    control: 'text',
    group: 'Nội dung',
  }),
  doubleLine: field(z.boolean().default(false), {
    label: 'Đường lưới kép (2 đường song song)',
    control: 'toggle',
    group: 'Bố cục',
  }),
});

export const HorizontalBandRevealSchema = z.object({
  title: field(z.string().default('HORIZON'), {
    label: 'Tiêu đề góc dưới trái',
    control: 'text',
    group: 'Nội dung',
  }),
  subtitle: field(z.string().default('WIDE ANGLE MEMORIES'), {
    label: 'Phụ đề',
    control: 'text',
    group: 'Nội dung',
  }),
});

export const Collage2x2Schema = z.object({
  centerStartX: field(z.number().min(0.25).max(0.75).default(0.35), {
    label: 'Tâm lưới lúc đầu (X)',
    control: 'slider',
    min: 0.25,
    max: 0.75,
    step: 0.01,
    group: 'Bố cục',
  }),
  centerEndX: field(z.number().min(0.25).max(0.75).default(0.55), {
    label: 'Tâm lưới lúc cuối (X)',
    control: 'slider',
    min: 0.25,
    max: 0.75,
    step: 0.01,
    group: 'Bố cục',
  }),
});

export const OutroBannerBokehSchema = z.object({
  title: field(z.string().default('THE END'), {
    label: 'Lời kết',
    control: 'text',
    group: 'Nội dung',
  }),
  subtitle: field(z.string().default('THANK YOU FOR WATCHING'), {
    label: 'Phụ đề kết',
    control: 'text',
    group: 'Nội dung',
  }),
  bokehCount: field(z.number().min(12).max(30).default(22), {
    label: 'Số đốm Bokeh ấm',
    control: 'slider',
    min: 12,
    max: 30,
    step: 1,
    group: 'Hiệu ứng kết',
  }),
});
