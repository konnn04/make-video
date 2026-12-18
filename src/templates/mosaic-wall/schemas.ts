import { z } from 'zod';
import { field } from '@/engine/schema/fieldMeta';

export const MosaicGlobalSchema = z.object({
  wallColor: field(z.string().default('#F7F8FA'), {
    label: 'Màu tường studio',
    control: 'color',
    group: 'Không gian & Lưới',
  }),
  gapPx: field(z.number().min(0).max(12).default(3), {
    label: 'Khe trắng giữa các ô (px @1080p)',
    control: 'slider',
    min: 0,
    max: 12,
    step: 0.5,
    group: 'Không gian & Lưới',
  }),
  tileCount: field(z.number().int().min(36).max(100).default(76), {
    label: 'Số lượng ô ảnh (36–100)',
    control: 'slider',
    min: 36,
    max: 100,
    step: 1,
    group: 'Không gian & Lưới',
  }),
  dropCadence: field(z.number().min(0.04).max(0.25).default(0.1), {
    label: 'Nhịp thả từng ô (giây)',
    control: 'slider',
    min: 0.04,
    max: 0.25,
    step: 0.01,
    group: 'Chuyển động',
  }),
  cameraStyle: field(
    z.enum(['balanced-tour', 'frontal-only', 'wide-orbit']).default('balanced-tour'),
    {
      label: 'Quỹ đạo máy quay',
      control: 'select',
      options: [
        { value: 'balanced-tour', label: 'Dạo cân bằng (Balanced Tour)' },
        { value: 'frontal-only', label: 'Trực diện (Frontal Only)' },
        { value: 'wide-orbit', label: 'Quét góc rộng (Wide Orbit)' },
      ],
      group: 'Chuyển động',
    },
  ),
  seed: field(z.number().int().min(1).max(9999).default(909), {
    label: 'Hạt giống thứ tự thả',
    control: 'number',
    min: 1,
    max: 9999,
    step: 1,
    group: 'Không gian & Lưới',
  }),
});

export const MosaicBuildSchema = z.object({
  dropDuration: field(z.number().min(0.25).max(1.2).default(0.55), {
    label: 'Thời gian rơi mỗi ô (giây)',
    control: 'slider',
    min: 0.25,
    max: 1.2,
    step: 0.05,
    group: 'Hiệu ứng rơi',
  }),
  shadowStrength: field(z.number().min(0).max(0.8).default(0.36), {
    label: 'Độ đậm bóng đổ',
    control: 'slider',
    min: 0,
    max: 0.8,
    step: 0.02,
    group: 'Hiệu ứng rơi',
  }),
});

export const RingOutroSchema = z.object({
  outroTitle: field(z.string().default('The Circle'), {
    label: 'Tiêu đề vòng tròn kết',
    control: 'text',
    group: 'Nội dung kết',
  }),
  titleColor: field(z.string().default('#999999'), {
    label: 'Màu chữ tiêu đề',
    control: 'color',
    group: 'Nội dung kết',
  }),
  fontFamily: field(z.string().default('Barlow Condensed'), {
    label: 'Phông chữ',
    control: 'font',
    group: 'Nội dung kết',
  }),
  outerDiameterPct: field(z.number().min(60).max(96).default(84), {
    label: 'Đường kính ngoài (% chiều cao)',
    control: 'slider',
    min: 60,
    max: 96,
    step: 1,
    group: 'Mặt nạ vòng tròn',
  }),
  innerDiameterPct: field(z.number().min(20).max(60).default(44), {
    label: 'Đường kính lỗ trong (% chiều cao)',
    control: 'slider',
    min: 20,
    max: 60,
    step: 1,
    group: 'Mặt nạ vòng tròn',
  }),
  flashIntensity: field(z.number().min(0).max(1).default(0.95), {
    label: 'Chớp sáng chuyển cảnh',
    control: 'slider',
    min: 0,
    max: 1,
    step: 0.05,
    group: 'Chuyển động kết',
  }),
});
