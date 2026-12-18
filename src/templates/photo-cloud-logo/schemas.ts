import { z } from 'zod';
import { field } from '@/engine/schema/fieldMeta';

export const PhotoCloudGlobalSchema = z.object({
  bgInnerColor: field(z.string().default('#252A32'), {
    label: 'Màu nền tâm',
    control: 'color',
    group: 'Không gian 3D',
  }),
  bgOuterColor: field(z.string().default('#0B0C0E'), {
    label: 'Màu nền viền',
    control: 'color',
    group: 'Không gian 3D',
  }),
  flareColor: field(z.string().default('#4D7EC7'), {
    label: 'Màu vệt sáng (Flare)',
    control: 'color',
    group: 'Ánh sáng & DOF',
  }),
  flareIntensity: field(z.number().min(0).max(2).default(0.85), {
    label: 'Cường độ Flare',
    control: 'slider',
    min: 0,
    max: 2,
    step: 0.05,
    group: 'Ánh sáng & DOF',
  }),
  photoCount: field(z.number().int().min(8).max(120).default(24), {
    label: 'Số thẻ ảnh trong hầm',
    control: 'slider',
    min: 8,
    max: 120,
    step: 1,
    group: 'Bố cục đám mây',
  }),
  dofStrength: field(z.number().min(0).max(1).default(0.75), {
    label: 'Độ sâu trường ảnh (DOF)',
    control: 'slider',
    min: 0,
    max: 1,
    step: 0.05,
    group: 'Ánh sáng & DOF',
  }),
  seed: field(z.number().int().min(1).max(9999).default(404), {
    label: 'Hạt giống bố cục (Seed)',
    control: 'number',
    min: 1,
    max: 9999,
    step: 1,
    group: 'Bố cục đám mây',
  }),
});

export const HeroFadeInSchema = z.object({
  headline: field(z.string().default(''), {
    label: 'Tiêu đề mở đầu (tùy chọn)',
    control: 'text',
    group: 'Nội dung',
  }),
  flareBoost: field(z.number().min(0).max(2).default(1.1), {
    label: 'Tăng cường Flare mở đầu',
    control: 'slider',
    min: 0,
    max: 2,
    step: 0.05,
    group: 'Ánh sáng',
  }),
});

export const CloudFlythroughSchema = z.object({
  dollySpeed: field(z.number().min(0.5).max(2).default(1.0), {
    label: 'Tốc độ lùi máy quay',
    control: 'slider',
    min: 0.5,
    max: 2,
    step: 0.05,
    group: 'Chuyển động 3D',
  }),
  borderWidth: field(z.number().min(0).max(0.06).default(0.024), {
    label: 'Độ dày viền trắng',
    control: 'slider',
    min: 0,
    max: 0.06,
    step: 0.002,
    group: 'Phong cách thẻ ảnh',
  }),
});

export const LogoFlipOutroSchema = z.object({
  companyName: field(z.string().default('STUDIO HORIZON'), {
    label: 'Tên thương hiệu / Dự án',
    control: 'text',
    group: 'Thương hiệu kết',
  }),
  tagline: field(z.string().default('CRAFTED IN MOTION'), {
    label: 'Khẩu hiệu (Tagline)',
    control: 'text',
    group: 'Thương hiệu kết',
  }),
  fontFamily: field(z.string().default('Barlow Condensed'), {
    label: 'Phông chữ',
    control: 'font',
    group: 'Thương hiệu kết',
  }),
  logoFlipAxis: field(z.enum(['Y', 'X']).default('Y'), {
    label: 'Trục lật logo',
    control: 'select',
    options: [
      { value: 'Y', label: 'Lật ngang (Trục Y)' },
      { value: 'X', label: 'Lật dọc (Trục X)' },
    ],
    group: 'Chuyển động kết',
  }),
  ringColor: field(z.string().default('#FFFFFF'), {
    label: 'Màu vòng cung kết',
    control: 'color',
    group: 'Thương hiệu kết',
  }),
});
