import { z } from 'zod';
import { field } from '@/engine/schema/fieldMeta';

export const StompGlobalSchema = z.object({
  textColor: field(z.string().default('#FFFFFF'), {
    label: 'Màu chữ',
    control: 'color',
    group: 'Màu & chữ',
  }),
  accentColor: field(z.string().default('#F26419'), {
    label: 'Màu nhấn',
    control: 'color',
    group: 'Màu & chữ',
  }),
  displayFont: field(z.string().default('Montserrat'), {
    label: 'Font',
    control: 'font',
    group: 'Màu & chữ',
  }),
  outroCenterColor: field(z.string().default('#1A153A'), {
    label: 'Nền kết (tâm)',
    control: 'color',
    group: 'Màu & chữ',
  }),
  outroEdgeColor: field(z.string().default('#0D0B1F'), {
    label: 'Nền kết (viền)',
    control: 'color',
    group: 'Màu & chữ',
  }),
  vignette: field(z.number().min(0).max(0.8).default(0.18), {
    label: 'Tối góc',
    control: 'slider',
    min: 0,
    max: 0.8,
    step: 0.02,
    group: 'Hiệu ứng',
  }),
  blurStrength: field(z.number().min(0).max(2).default(1), {
    label: 'Độ mờ chuyển động',
    control: 'slider',
    min: 0,
    max: 2,
    step: 0.1,
    group: 'Hiệu ứng',
  }),
  kenBurns: field(z.number().min(0).max(0.2).default(0.06), {
    label: 'Zoom chậm',
    control: 'slider',
    min: 0,
    max: 0.2,
    step: 0.01,
    group: 'Hiệu ứng',
  }),
  bpm: field(z.number().min(60).max(200).default(132), {
    label: 'BPM',
    control: 'slider',
    min: 60,
    max: 200,
    step: 1,
    unit: 'BPM',
    group: 'Nhịp',
  }),
  snapToBeat: field(z.boolean().default(false), {
    label: 'Bắt dính nửa nhịp',
    control: 'toggle',
    group: 'Nhịp',
  }),
});

export const WideCardSchema = z.object({
  title: field(z.string().default('MOBILE PROGRAMMING CLUB'), {
    label: 'Tiêu đề',
    control: 'text',
    group: 'Chữ',
  }),
  subtitle: field(z.string().default('PRESENTS'), {
    label: 'Phụ đề',
    control: 'text',
    group: 'Chữ',
  }),
  sizePct: field(z.number().min(2).max(10).default(4.8), {
    label: 'Cỡ chữ',
    control: 'slider',
    min: 2,
    max: 10,
    step: 0.1,
    unit: '%',
    group: 'Chữ',
  }),
  posY: field(z.number().min(0.2).max(0.8).default(0.49), {
    label: 'Vị trí dọc',
    control: 'slider',
    min: 0.2,
    max: 0.8,
    step: 0.01,
    group: 'Chữ',
  }),
  trackStartEm: field(z.number().min(0).max(3).default(1.5), {
    label: 'Giãn chữ lúc đầu',
    control: 'slider',
    min: 0,
    max: 3,
    step: 0.05,
    unit: 'em',
    group: 'Chữ',
  }),
  trackEndEm: field(z.number().min(0).max(3).default(1.0), {
    label: 'Giãn chữ lúc sau',
    control: 'slider',
    min: 0,
    max: 3,
    step: 0.05,
    unit: 'em',
    group: 'Chữ',
  }),
  darken: field(z.number().min(0).max(0.7).default(0.2), {
    label: 'Phủ tối nền',
    control: 'slider',
    min: 0,
    max: 0.7,
    step: 0.02,
    group: 'Hình',
  }),
  entry: field(z.enum(['zoom', 'scrollUp', 'none']).default('zoom'), {
    label: 'Kiểu vào',
    control: 'select',
    options: [
      { value: 'zoom', label: 'Zoom' },
      { value: 'scrollUp', label: 'Cuộn lên' },
      { value: 'none', label: 'Không' },
    ],
    group: 'Hình',
  }),
  switchAt: field(z.number().min(0).max(20).default(0), {
    label: 'Đổi sang media 2 lúc (0 = tắt)',
    control: 'slider',
    min: 0,
    max: 6,
    step: 0.1,
    unit: 's',
    group: 'Hình',
  }),
  textFadeOut: field(z.boolean().default(true), {
    label: 'Chữ mờ dần cuối đoạn',
    control: 'toggle',
    group: 'Chữ',
  }),
});

export const Grid3x3Schema = z.object({
  boldTitle: field(z.string().default('WEB'), {
    label: 'Chữ đậm',
    control: 'text',
    group: 'Chữ',
  }),
  lightTitle: field(z.string().default('DESIGN'), {
    label: 'Chữ mảnh',
    control: 'text',
    group: 'Chữ',
  }),
  titleSizePct: field(z.number().min(4).max(20).default(11), {
    label: 'Cỡ chữ',
    control: 'slider',
    min: 4,
    max: 20,
    step: 0.5,
    unit: '%',
    group: 'Chữ',
  }),
  slideAmount: field(z.number().min(0).max(0.4).default(0.18), {
    label: 'Độ trượt cột',
    control: 'slider',
    min: 0,
    max: 0.4,
    step: 0.01,
    group: 'Chuyển động',
  }),
  zoomAtPct: field(z.number().min(0).max(1).default(0.55), {
    label: 'Zoom vào ô giữa lúc',
    control: 'slider',
    min: 0,
    max: 1,
    step: 0.01,
    group: 'Chuyển động',
  }),
  zoomInto: field(z.boolean().default(true), {
    label: 'Zoom vào ô giữa',
    control: 'toggle',
    group: 'Chuyển động',
  }),
  whipIn: field(z.boolean().default(false), {
    label: 'Whip ngang khi vào',
    control: 'toggle',
    group: 'Chuyển động',
  }),
  smpteCell: field(z.enum(['off', '1', '2', '3', '4', '5', '6', '7', '8', '9']).default('off'), {
    label: 'Ô sọc màu TV (SMPTE)',
    control: 'select',
    options: [
      { value: 'off', label: 'Tắt' },
      ...['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((n) => ({ value: n, label: `Ô ${n}` })),
    ],
    group: 'Hình',
  }),
});

export const ImpactWordSchema = z.object({
  word: field(z.string().default('DREAM'), {
    label: 'Từ nhấn (để trống = chỉ ảnh)',
    control: 'text',
    group: 'Chữ',
  }),
  caption: field(z.string().default(''), {
    label: 'Dòng nhỏ bên dưới',
    control: 'text',
    group: 'Chữ',
  }),
  sizePct: field(z.number().min(4).max(24).default(11.5), {
    label: 'Cỡ chữ',
    control: 'slider',
    min: 4,
    max: 24,
    step: 0.5,
    unit: '%',
    group: 'Chữ',
  }),
  scatter: field(z.boolean().default(false), {
    label: 'Chữ nổ tản từng ký tự',
    control: 'toggle',
    group: 'Chữ',
  }),
  scatterAtPct: field(z.number().min(0.1).max(0.95).default(0.55), {
    label: 'Bắt đầu tản lúc',
    control: 'slider',
    min: 0.1,
    max: 0.95,
    step: 0.01,
    group: 'Chữ',
  }),
  punch: field(z.number().min(0).max(0.3).default(0.12), {
    label: 'Giật zoom đầu nhịp',
    control: 'slider',
    min: 0,
    max: 0.3,
    step: 0.01,
    group: 'Hình',
  }),
  bloom: field(z.number().min(0).max(1).default(0), {
    label: 'Lóe trắng viền',
    control: 'slider',
    min: 0,
    max: 1,
    step: 0.05,
    group: 'Hình',
  }),
  mirrorOut: field(z.boolean().default(false), {
    label: 'Thu nhỏ phản chiếu gương cuối đoạn',
    control: 'toggle',
    group: 'Hình',
  }),
});

export const WhipPanSchema = z.object({
  whipAtPct: field(z.number().min(0.15).max(0.85).default(0.5), {
    label: 'Whip lúc',
    control: 'slider',
    min: 0.15,
    max: 0.85,
    step: 0.01,
    group: 'Chuyển động',
  }),
  axis: field(z.enum(['x', 'y']).default('x'), {
    label: 'Hướng whip',
    control: 'select',
    options: [
      { value: 'x', label: 'Ngang' },
      { value: 'y', label: 'Dọc' },
    ],
    group: 'Chuyển động',
  }),
  blurPx: field(z.number().min(0).max(80).default(24), {
    label: 'Độ mờ whip',
    control: 'slider',
    min: 0,
    max: 80,
    step: 1,
    unit: 'px',
    group: 'Chuyển động',
  }),
});

export const QuadSchema = z.object({
  gapPx: field(z.number().min(0).max(12).default(0), {
    label: 'Khe giữa các ô',
    control: 'slider',
    min: 0,
    max: 12,
    step: 1,
    unit: 'px',
    group: 'Bố cục',
  }),
  zoomAmount: field(z.number().min(0).max(0.3).default(0.09), {
    label: 'Zoom chậm',
    control: 'slider',
    min: 0,
    max: 0.3,
    step: 0.01,
    group: 'Chuyển động',
  }),
});

export const OutlineFlickerSchema = z.object({
  word: field(z.string().default('EXCLUSIVE'), {
    label: 'Từ khoá',
    control: 'text',
    group: 'Chữ',
  }),
  sizePct: field(z.number().min(5).max(24).default(13), {
    label: 'Cỡ chữ',
    control: 'slider',
    min: 5,
    max: 24,
    step: 0.5,
    unit: '%',
    group: 'Chữ',
  }),
  strokePx: field(z.number().min(1).max(6).default(2.5), {
    label: 'Độ dày viền',
    control: 'slider',
    min: 1,
    max: 6,
    step: 0.5,
    unit: 'px',
    group: 'Chữ',
  }),
  flickerHz: field(z.number().min(1).max(15).default(6), {
    label: 'Tốc độ nhấp nháy',
    control: 'slider',
    min: 1,
    max: 15,
    step: 1,
    unit: 'Hz',
    group: 'Chữ',
  }),
  solidChance: field(z.number().min(0).max(1).default(0.4), {
    label: 'Tỉ lệ chữ đặc',
    control: 'slider',
    min: 0,
    max: 1,
    step: 0.05,
    group: 'Chữ',
  }),
  swapFullAtPct: field(z.number().min(0.1).max(0.95).default(0.5), {
    label: 'Chuyển sang toàn khung lúc',
    control: 'slider',
    min: 0.1,
    max: 0.95,
    step: 0.01,
    group: 'Bố cục',
  }),
});

export const LogoOutroSchema = z.object({
  tagline: field(z.string().default('MOBILE PROGRAMMING CLUB'), {
    label: 'Dòng chữ dưới logo',
    control: 'text',
    group: 'Chữ',
  }),
  logoSizePct: field(z.number().min(8).max(50).default(22), {
    label: 'Cỡ logo',
    control: 'slider',
    min: 8,
    max: 50,
    step: 1,
    unit: '%',
    group: 'Logo',
  }),
  fadeOutAt: field(z.number().min(0.5).max(20).default(3.4), {
    label: 'Bắt đầu mờ dần lúc',
    control: 'slider',
    min: 0.5,
    max: 12,
    step: 0.1,
    unit: 's',
    group: 'Logo',
  }),
});
