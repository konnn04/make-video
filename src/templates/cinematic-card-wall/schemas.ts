import { z } from 'zod';
import { field } from '@/engine/schema/fieldMeta';

export const CinematicWallGlobalSchema = z.object({
  bgColor: field(z.string().default('#090A0E'), {
    label: 'Màu nền tối (Obsidian)',
    control: 'color',
    group: 'Không gian 3D',
  }),
  leakColor: field(z.string().default('#F29938'), {
    label: 'Màu vệt sáng ấm (Light Leak)',
    control: 'color',
    group: 'Ánh sáng & Hạt bụi',
  }),
  leakIntensity: field(z.number().min(0).max(1.5).default(0.45), {
    label: 'Cường độ Light Leak',
    control: 'slider',
    min: 0,
    max: 1.5,
    step: 0.05,
    group: 'Ánh sáng & Hạt bụi',
  }),
  bgDesat: field(z.number().min(0).max(1).default(0.9), {
    label: 'Giảm bão hòa nền (Desat)',
    control: 'slider',
    min: 0,
    max: 1,
    step: 0.05,
    group: 'Độ sâu trường ảnh',
  }),
  cornerRadius: field(z.number().min(0).max(0.15).default(0.045), {
    label: 'Bo góc thẻ ảnh',
    control: 'slider',
    min: 0,
    max: 0.15,
    step: 0.005,
    group: 'Thẻ ảnh',
  }),
  dustDensity: field(z.number().min(0).max(1).default(0.65), {
    label: 'Mật độ hạt bụi bokeh',
    control: 'slider',
    min: 0,
    max: 1,
    step: 0.05,
    group: 'Ánh sáng & Hạt bụi',
  }),
  seed: field(z.number().int().min(1).max(9999).default(707), {
    label: 'Hạt giống bố cục (Seed)',
    control: 'number',
    min: 1,
    max: 9999,
    step: 1,
    group: 'Không gian 3D',
  }),
});

export const TitleIntroSchema = z.object({
  title1: field(z.string().default('PHOTO SLIDESHOW'), {
    label: 'Tiêu đề 1 (Đầu đoạn)',
    control: 'text',
    group: 'Chữ mở đầu',
  }),
  title2: field(z.string().default('THIS IS YOUR STORY'), {
    label: 'Tiêu đề 2 (Nối tiếp)',
    control: 'text',
    group: 'Chữ mở đầu',
  }),
  fontFamily: field(z.string().default('Barlow Condensed'), {
    label: 'Phông chữ',
    control: 'font',
    group: 'Chữ mở đầu',
  }),
  letterSpacingEm: field(z.number().min(0.05).max(0.4).default(0.2), {
    label: 'Giãn chữ (em)',
    control: 'slider',
    min: 0.05,
    max: 0.4,
    step: 0.01,
    group: 'Chữ mở đầu',
  }),
});

export const PhotoCardSectionSchema = z.object({
  pattern: field(
    z.enum(['landscape-tilted', 'portrait-flanked', 'dual-rack-focus']).default('landscape-tilted'),
    {
      label: 'Kiểu trình bày thẻ',
      control: 'select',
      options: [
        { value: 'landscape-tilted', label: 'Thẻ ngang nghiêng (Landscape Tilted)' },
        { value: 'portrait-flanked', label: 'Thẻ dọc kèm hai bên (Portrait Flanked)' },
        { value: 'dual-rack-focus', label: 'Chuyển nét đôi (Dual Rack Focus)' },
      ],
      group: 'Bố cục thẻ chính',
    },
  ),
  swoopDirection: field(
    z.enum(['left-to-right', 'right-to-left', 'up-arc']).default('left-to-right'),
    {
      label: 'Hướng lướt máy quay',
      control: 'select',
      options: [
        { value: 'left-to-right', label: 'Trái sang Phải' },
        { value: 'right-to-left', label: 'Phải sang Trái' },
        { value: 'up-arc', label: 'Vòng cung lên' },
      ],
      group: 'Chuyển động',
    },
  ),
  leak: field(z.boolean().default(true), {
    label: 'Vệt sáng ấm (Light Leak)',
    control: 'toggle',
    group: 'Ánh sáng',
  }),
  caption: field(z.string().default(''), {
    label: 'Chú thích ngắn (tùy chọn)',
    control: 'text',
    group: 'Nội dung',
  }),
});

export const OutroTitleSchema = z.object({
  outroTitle: field(z.string().default('THANKS FOR WATCHING!'), {
    label: 'Dòng chữ kết thúc',
    control: 'text',
    group: 'Nội dung kết',
  }),
  fontFamily: field(z.string().default('Barlow Condensed'), {
    label: 'Phông chữ',
    control: 'font',
    group: 'Nội dung kết',
  }),
  fadeOutDuration: field(z.number().min(1.5).max(5.0).default(3.5), {
    label: 'Thời gian tắt dần về đen (s)',
    control: 'slider',
    min: 1.5,
    max: 5.0,
    step: 0.1,
    group: 'Chuyển động kết',
  }),
});
