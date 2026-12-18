import { z } from 'zod';
import { field } from '@/engine/schema/fieldMeta';

const BG_COLOR_INDEX_OPTIONS = [
  { value: 'auto', label: 'Tự động theo chu kỳ màu' },
  { value: '0', label: 'Màu thẻ 1' },
  { value: '1', label: 'Màu thẻ 2' },
  { value: '2', label: 'Màu thẻ 3' },
  { value: 'custom', label: 'Tùy chỉnh màu riêng' },
];

export const KineticTypographyGlobalSchema = z.object({
  palette1: field(z.string().default('#1E1B1C'), {
    label: 'Màu thẻ 1 (Charcoal)',
    control: 'color',
    group: 'Bảng màu thẻ',
  }),
  palette2: field(z.string().default('#C6282B'), {
    label: 'Màu thẻ 2 (Crimson)',
    control: 'color',
    group: 'Bảng màu thẻ',
  }),
  palette3: field(z.string().default('#E8E3E3'), {
    label: 'Màu thẻ 3 (Stone)',
    control: 'color',
    group: 'Bảng màu thẻ',
  }),
  textColorOnDark: field(z.string().default('#FFFFFF'), {
    label: 'Chữ trên nền tối',
    control: 'color',
    group: 'Bảng màu thẻ',
  }),
  textColorOnLight: field(z.string().default('#1E1B1C'), {
    label: 'Chữ trên nền sáng',
    control: 'color',
    group: 'Bảng màu thẻ',
  }),
  condensedFont: field(
    z.enum(['Bebas Neue', 'Barlow Condensed', 'Oswald', 'Plus Jakarta Sans']).default('Bebas Neue'),
    { label: 'Phông chữ cao (Condensed)', control: 'font', group: 'Kiểu chữ' },
  ),
  wideFont: field(
    z.enum(['Montserrat', 'Plus Jakarta Sans', 'DM Sans', 'JetBrains Mono']).default('Montserrat'),
    { label: 'Phông chữ dày (Wide 900)', control: 'font', group: 'Kiểu chữ' },
  ),
  bpm: field(z.number().min(60).max(180).default(120), {
    label: 'Nhịp độ (BPM)',
    control: 'slider',
    min: 60,
    max: 180,
    step: 1,
    unit: 'BPM',
    group: 'Nhịp điệu & Timeline',
  }),
  snapToBeat: field(z.boolean().default(true), {
    label: 'Khớp nửa nhịp trên Timeline',
    control: 'toggle',
    group: 'Nhịp điệu & Timeline',
  }),
  colorCycle: field(z.enum(['sequential', 'random-seeded']).default('sequential'), {
    label: 'Chu kỳ xoay màu',
    control: 'select',
    options: [
      { value: 'sequential', label: 'Tuần tự 1 → 2 → 3' },
      { value: 'random-seeded', label: 'Ngẫu nhiên theo Seed' },
    ],
    group: 'Chu kỳ & Hiệu ứng',
  }),
  seed: field(z.number().min(1).max(9999).default(42), {
    label: 'Seed màu & nét vẽ',
    control: 'number',
    min: 1,
    max: 9999,
    step: 1,
    group: 'Chu kỳ & Hiệu ứng',
  }),
  doodlesEnabled: field(z.boolean().default(true), {
    label: 'Họa tiết nét vẽ tay (8fps)',
    control: 'toggle',
    group: 'Chu kỳ & Hiệu ứng',
  }),
  doodleIntensity: field(z.number().min(0).max(1).default(0.85), {
    label: 'Độ đậm nét vẽ tay',
    control: 'slider',
    min: 0,
    max: 1,
    step: 0.05,
    group: 'Chu kỳ & Hiệu ứng',
  }),
  defaultEasing: field(z.enum(['easeOutExpo', 'easeInOutExpo', 'easeOutBack']).default('easeOutExpo'), {
    label: 'Easing mặc định',
    control: 'easing',
    options: [
      { value: 'easeOutExpo', label: 'Ease Out Expo' },
      { value: 'easeInOutExpo', label: 'Ease In-Out Expo' },
      { value: 'easeOutBack', label: 'Ease Out Back' },
    ],
    group: 'Chu kỳ & Hiệu ứng',
  }),
});

const sharedColorFields = {
  bgColorIndex: field(z.enum(['auto', '0', '1', '2', 'custom']).default('auto'), {
    label: 'Màu nền thẻ',
    control: 'select',
    options: BG_COLOR_INDEX_OPTIONS,
    group: 'Màu sắc đoạn',
  }),
  customBgColor: field(z.string().default('#1E1B1C'), {
    label: 'Màu nền tùy chỉnh',
    control: 'color',
    group: 'Màu sắc đoạn',
  }),
  overrideTextColor: field(z.boolean().default(false), {
    label: 'Ghi đè màu chữ tự động',
    control: 'toggle',
    group: 'Màu sắc đoạn',
  }),
  textColor: field(z.string().default('#FFFFFF'), {
    label: 'Màu chữ tùy chỉnh',
    control: 'color',
    group: 'Màu sắc đoạn',
  }),
};

export const SoloImpactCardSchema = z.object({
  word: field(z.string().default('HELLO'), {
    label: 'Từ khóa chính',
    control: 'text',
    group: 'Nội dung',
  }),
  fontVariant: field(z.enum(['condensed', 'wide']).default('wide'), {
    label: 'Kiểu chữ',
    control: 'select',
    options: [
      { value: 'wide', label: 'Wide (Montserrat 900)' },
      { value: 'condensed', label: 'Condensed (Bebas Neue)' },
    ],
    group: 'Kiểu dáng',
  }),
  skewX: field(z.number().min(-20).max(20).default(0), {
    label: 'Độ nghiêng chữ (Skew X)',
    control: 'slider',
    min: -20,
    max: 20,
    step: 1,
    unit: '°',
    group: 'Kiểu dáng',
  }),
  scaleSnap: field(z.boolean().default(true), {
    label: 'Nảy nhẹ khi vào (1.08→1)',
    control: 'toggle',
    group: 'Chuyển động',
  }),
  ...sharedColorFields,
});

export const VerticalEchoStackSchema = z.object({
  repeatWord: field(z.string().default('FIND A'), {
    label: 'Chữ lặp lại (Các hàng trên)',
    control: 'text',
    group: 'Nội dung',
  }),
  accentWord: field(z.string().default('PERSONAL'), {
    label: 'Chữ nhấn (Hàng cuối)',
    control: 'text',
    group: 'Nội dung',
  }),
  rowCount: field(z.number().min(3).max(5).default(4), {
    label: 'Số hàng lặp',
    control: 'slider',
    min: 3,
    max: 5,
    step: 1,
    group: 'Bố cục',
  }),
  outlineMode: field(z.enum(['alternate', 'all-outline', 'all-solid']).default('alternate'), {
    label: 'Chế độ viền nét (Outline)',
    control: 'select',
    options: [
      { value: 'alternate', label: 'Xen kẽ viền & đặc' },
      { value: 'all-outline', label: 'Chỉ nét viền (trừ hàng cuối)' },
      { value: 'all-solid', label: 'Tất cả chữ đặc' },
    ],
    group: 'Bố cục',
  }),
  ...sharedColorFields,
});

export const AsymmetricLockupSchema = z.object({
  lineA: field(z.string().default('MAKE VIDEO'), {
    label: 'Dòng A (Condensed)',
    control: 'text',
    group: 'Nội dung',
  }),
  lineB: field(z.string().default('YOURSELF'), {
    label: 'Dòng B (Wide)',
    control: 'text',
    group: 'Nội dung',
  }),
  alignment: field(z.enum(['left', 'center', 'right']).default('left'), {
    label: 'Căn lề',
    control: 'select',
    options: [
      { value: 'left', label: 'Căn trái' },
      { value: 'center', label: 'Căn giữa' },
      { value: 'right', label: 'Căn phải' },
    ],
    group: 'Bố cục',
  }),
  staggerMs: field(z.number().min(0).max(400).default(120), {
    label: 'Độ trễ dòng B',
    control: 'slider',
    min: 0,
    max: 400,
    step: 10,
    unit: 'ms',
    group: 'Chuyển động',
  }),
  accentColor: field(z.string().default('#C6282B'), {
    label: 'Màu nhấn thanh gạch',
    control: 'color',
    group: 'Màu sắc đoạn',
  }),
  ...sharedColorFields,
});

export const RibbonShutterCardSchema = z.object({
  word: field(z.string().default('GET UP'), {
    label: 'Từ khóa giữa dải ruy-băng',
    control: 'text',
    group: 'Nội dung',
  }),
  ribbonColor: field(z.string().default('#C6282B'), {
    label: 'Màu dải giữa (Ribbon)',
    control: 'color',
    group: 'Màu sắc đoạn',
  }),
  shutterColor: field(z.string().default('#1E1B1C'), {
    label: 'Màu cửa sập trên/dưới',
    control: 'color',
    group: 'Màu sắc đoạn',
  }),
  overrideTextColor: field(z.boolean().default(false), {
    label: 'Ghi đè màu chữ',
    control: 'toggle',
    group: 'Màu sắc đoạn',
  }),
  textColor: field(z.string().default('#FFFFFF'), {
    label: 'Màu chữ tùy chỉnh',
    control: 'color',
    group: 'Màu sắc đoạn',
  }),
});

export const MarqueeWipeSchema = z.object({
  word: field(z.string().default('CREATE'), {
    label: 'Từ khóa cỡ lớn',
    control: 'text',
    group: 'Nội dung',
  }),
  direction: field(z.enum(['left', 'right', 'up']).default('left'), {
    label: 'Hướng quét ngang/dọc',
    control: 'select',
    options: [
      { value: 'left', label: 'Quét sang trái' },
      { value: 'right', label: 'Quét sang phải' },
      { value: 'up', label: 'Quét lên trên' },
    ],
    group: 'Chuyển động',
  }),
  style: field(z.enum(['solid', 'outline']).default('solid'), {
    label: 'Kiểu nét chữ',
    control: 'select',
    options: [
      { value: 'solid', label: 'Chữ đặc (Solid)' },
      { value: 'outline', label: 'Chữ viền (Outline)' },
    ],
    group: 'Kiểu dáng',
  }),
  skewX: field(z.number().min(-20).max(20).default(-10), {
    label: 'Độ nghiêng chữ (Shear)',
    control: 'slider',
    min: -20,
    max: 20,
    step: 1,
    unit: '°',
    group: 'Kiểu dáng',
  }),
  ...sharedColorFields,
});

export const LogoOutroSchema = z.object({
  tagline: field(z.string().default('MADE WITH TEMPLATESTUDIO'), {
    label: 'Dòng khẩu hiệu (Tùy chọn)',
    control: 'text',
    group: 'Nội dung',
  }),
  ...sharedColorFields,
});
