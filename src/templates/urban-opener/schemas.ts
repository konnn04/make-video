import { z } from 'zod';
import { field } from '@/engine/schema/fieldMeta';

export const UrbanOpenerGlobalSchema = z.object({
  theme: field(z.enum(['street-yellow', 'hiphop-crimson']).default('street-yellow'), {
    label: 'Chủ đề (Theme Preset)',
    control: 'select',
    group: 'Chủ đề & Màu sắc',
    options: [
      { value: 'street-yellow', label: 'Street Yellow (128 BPM · Montserrat)' },
      { value: 'hiphop-crimson', label: 'Hip-Hop Crimson (96 BPM · Bebas Neue)' },
    ],
  }),
  accentColor: field(z.string().default('#F7E800'), {
    label: 'Màu nhấn (Accent)',
    control: 'color',
    group: 'Chủ đề & Màu sắc',
  }),
  secondaryColor: field(z.string().default('#FFFFFF'), {
    label: 'Màu phụ / Chữ chính',
    control: 'color',
    group: 'Chủ đề & Màu sắc',
  }),
  darkColor: field(z.string().default('#111317'), {
    label: 'Màu nền tối (Dark)',
    control: 'color',
    group: 'Chủ đề & Màu sắc',
  }),
  slateColor: field(z.string().default('#4A5D68'), {
    label: 'Màu Slate / Deep',
    control: 'color',
    group: 'Chủ đề & Màu sắc',
  }),
  splitTintColor: field(z.string().default('#00E5FF'), {
    label: 'Màu tách kênh RGB phụ',
    control: 'color',
    group: 'Chủ đề & Màu sắc',
  }),
  displayFont: field(z.string().default('Montserrat'), {
    label: 'Font tiêu đề lớn (Display)',
    control: 'font',
    group: 'Kiểu chữ & Nhịp',
  }),
  microFont: field(z.string().default('Montserrat'), {
    label: 'Font nhãn nhỏ (Micro Tag)',
    control: 'font',
    group: 'Kiểu chữ & Nhịp',
  }),
  bpm: field(z.number().min(60).max(200).default(128), {
    label: 'Nhịp BPM',
    control: 'slider',
    min: 60,
    max: 200,
    step: 1,
    unit: 'BPM',
    group: 'Kiểu chữ & Nhịp',
  }),
  snapToBeat: field(z.boolean().default(true), {
    label: 'Bắt dính nửa nhịp (Snap 1/2 Beat)',
    control: 'toggle',
    group: 'Kiểu chữ & Nhịp',
  }),
  transitionPreset: field(
    z
      .enum(['mixed-street', 'mixed-hiphop', 'all-slice', 'all-whip', 'custom'])
      .default('mixed-street'),
    {
      label: 'Bộ chuyển cảnh (Transition Preset)',
      control: 'select',
      group: 'Hiệu ứng & Chuyển cảnh',
      options: [
        { value: 'mixed-street', label: 'Mixed Street (Zoom + Slice + Whip)' },
        { value: 'mixed-hiphop', label: 'Mixed Hip-Hop (Glitch + Mirror Whip)' },
        { value: 'all-slice', label: 'All Slice & Glitch' },
        { value: 'all-whip', label: 'All Spin & Mirror Whip' },
        { value: 'custom', label: 'Tùy chỉnh từng phân cảnh (Custom)' },
      ],
    },
  ),
  glitchIntensity: field(z.number().min(0).max(1).default(0.75), {
    label: 'Cường độ Glitch / Slice',
    control: 'slider',
    min: 0,
    max: 1,
    step: 0.05,
    group: 'Hiệu ứng & Chuyển cảnh',
  }),
  blurIntensity: field(z.number().min(0).max(1).default(0.8), {
    label: 'Cường độ Motion / Radial Blur',
    control: 'slider',
    min: 0,
    max: 1,
    step: 0.05,
    group: 'Hiệu ứng & Chuyển cảnh',
  }),
  gradeStrength: field(z.number().min(0).max(1).default(0.55), {
    label: 'Độ mạnh màu phim (Footage Grade)',
    control: 'slider',
    min: 0,
    max: 1,
    step: 0.05,
    group: 'Hiệu ứng & Chuyển cảnh',
  }),
  duotoneFootage: field(z.boolean().default(false), {
    label: 'Áp màu Duotone toàn cảnh',
    control: 'toggle',
    group: 'Hiệu ứng & Chuyển cảnh',
  }),
  vignette: field(z.number().min(0).max(1).default(0.22), {
    label: 'Tối góc (Vignette)',
    control: 'slider',
    min: 0,
    max: 1,
    step: 0.05,
    group: 'Hiệu ứng & Chuyển cảnh',
  }),
  kenBurnsDrift: field(z.number().min(0).max(0.15).default(0.05), {
    label: 'Độ trôi Ken Burns trên video/ảnh',
    control: 'slider',
    min: 0,
    max: 0.15,
    step: 0.01,
    group: 'Hiệu ứng & Chuyển cảnh',
  }),
  decorationsOn: field(z.boolean().default(true), {
    label: 'Bật đồ họa trang trí (Decor)',
    control: 'toggle',
    group: 'Trang trí & Nhãn',
  }),
  decorDensity: field(z.number().min(0).max(1).default(0.75), {
    label: 'Mật độ trang trí',
    control: 'slider',
    min: 0,
    max: 1,
    step: 0.05,
    group: 'Trang trí & Nhãn',
  }),
  decorStyle: field(z.enum(['cross', 'squares', 'none']).default('cross'), {
    label: 'Kiểu dấu trang trí',
    control: 'select',
    group: 'Trang trí & Nhãn',
    options: [
      { value: 'cross', label: 'Dấu nhân (Cross Marks)' },
      { value: 'squares', label: 'Ô vuông góc (Corner Squares)' },
      { value: 'none', label: 'Tắt dấu phụ' },
    ],
  }),
  pillTagText: field(z.string().max(36).default('@yourhandle'), {
    label: 'Nhãn viên thuốc dọc (Pill Tag)',
    control: 'text',
    group: 'Trang trí & Nhãn',
  }),
  footerText: field(z.string().max(60).default(''), {
    label: 'Chữ chân trang (Footer)',
    control: 'text',
    group: 'Trang trí & Nhãn',
  }),
});

export const IntroZoomTitleSchema = z.object({
  title: field(z.string().max(32).default('OPENER'), {
    label: 'Tiêu đề mở màn',
    control: 'text',
    group: 'Nội dung',
  }),
  outerGlow: field(z.boolean().default(true), {
    label: 'Phát sáng viền trắng (Outer Glow)',
    control: 'toggle',
    group: 'Hiệu ứng',
  }),
});

export const GiantMarqueeSchema = z.object({
  word: field(z.string().max(28).default('URBAN'), {
    label: 'Từ khổng lồ',
    control: 'text',
    group: 'Nội dung',
  }),
  style: field(z.enum(['knockout', 'solid', 'outline']).default('knockout'), {
    label: 'Kiểu hiển thị chữ',
    control: 'select',
    group: 'Kiểu dáng',
    options: [
      { value: 'knockout', label: 'Knockout bán trong suốt' },
      { value: 'solid', label: 'Đặc (Solid)' },
      { value: 'outline', label: 'Viền rỗng (Outline)' },
    ],
  }),
  opacity: field(z.number().min(0.15).max(1).default(0.7), {
    label: 'Độ mờ chữ',
    control: 'slider',
    min: 0.15,
    max: 1,
    step: 0.05,
    group: 'Kiểu dáng',
  }),
  direction: field(z.enum(['left', 'right', 'static-drift']).default('left'), {
    label: 'Hướng lướt chữ',
    control: 'select',
    group: 'Chuyển động',
    options: [
      { value: 'left', label: 'Trượt sang trái (+20% -> -20%)' },
      { value: 'right', label: 'Trượt sang phải (-20% -> +20%)' },
      { value: 'static-drift', label: 'Trôi nhẹ tại tâm' },
    ],
  }),
  sizePct: field(z.number().min(42).max(75).default(56), {
    label: 'Cỡ chữ (% chiều cao khung)',
    control: 'slider',
    min: 42,
    max: 75,
    step: 1,
    unit: '%',
    group: 'Kiểu dáng',
  }),
  useAccentColor: field(z.boolean().default(false), {
    label: 'Dùng màu nhấn (Accent)',
    control: 'toggle',
    group: 'Kiểu dáng',
  }),
  wash: field(z.enum(['none', 'left-gradient']).default('left-gradient'), {
    label: 'Lớp phủ chuyển sắc',
    control: 'select',
    group: 'Kiểu dáng',
    options: [
      { value: 'none', label: 'Không phủ' },
      { value: 'left-gradient', label: 'Phủ tối bên trái (Left Wash)' },
    ],
  }),
  endSliceBurst: field(z.boolean().default(true), {
    label: 'Giật lát cuối cảnh (End Slice Burst)',
    control: 'toggle',
    group: 'Chuyển động',
  }),
});

export const StackedTitleSchema = z.object({
  line1: field(z.string().max(36).default('MODERN'), {
    label: 'Dòng 1',
    control: 'text',
    group: 'Nội dung',
  }),
  line2: field(z.string().max(36).default('OPENER'), {
    label: 'Dòng 2',
    control: 'text',
    group: 'Nội dung',
  }),
  position: field(
    z.enum(['left-middle', 'bottom-left', 'bottom-right']).default('left-middle'),
    {
      label: 'Vị trí cụm chữ',
      control: 'select',
      group: 'Bố cục',
      options: [
        { value: 'left-middle', label: 'Giữa bên trái (Left-Middle)' },
        { value: 'bottom-left', label: 'Góc dưới trái (Bottom-Left)' },
        { value: 'bottom-right', label: 'Góc dưới phải (Bottom-Right)' },
      ],
    },
  ),
  line1Accent: field(z.boolean().default(false), {
    label: 'Dòng 1 dùng màu nhấn',
    control: 'toggle',
    group: 'Màu & Trang trí',
  }),
  line2Accent: field(z.boolean().default(true), {
    label: 'Dòng 2 dùng màu nhấn',
    control: 'toggle',
    group: 'Màu & Trang trí',
  }),
  accentBars: field(z.boolean().default(true), {
    label: 'Thanh nhấn màu (Accent Bars)',
    control: 'toggle',
    group: 'Màu & Trang trí',
  }),
  dotGrid: field(z.boolean().default(true), {
    label: 'Lưới chấm (Dot Grid)',
    control: 'toggle',
    group: 'Màu & Trang trí',
  }),
  echoJitter: field(z.boolean().default(true), {
    label: 'Rung bóng ma 0.3s đầu (Ghost Jitter)',
    control: 'toggle',
    group: 'Màu & Trang trí',
  }),
});

export const CenterTitleSchema = z.object({
  word: field(z.string().max(32).default('ENERGY'), {
    label: 'Tiêu đề tâm',
    control: 'text',
    group: 'Nội dung',
  }),
  useAccentColor: field(z.boolean().default(false), {
    label: 'Dùng màu nhấn (Accent)',
    control: 'toggle',
    group: 'Kiểu dáng',
  }),
  overrideColor: field(z.boolean().default(false), {
    label: 'Tùy chỉnh màu riêng',
    control: 'toggle',
    group: 'Kiểu dáng',
  }),
  customColor: field(z.string().default('#FFFFFF'), {
    label: 'Màu chữ riêng',
    control: 'color',
    group: 'Kiểu dáng',
  }),
  extras: field(
    z.enum(['none', 'particles', 'crossMarks', 'dotGrid']).default('particles'),
    {
      label: 'Đồ họa phụ trợ',
      control: 'select',
      group: 'Trang trí',
      options: [
        { value: 'none', label: 'Không có' },
        { value: 'particles', label: 'Mưa hạt vuông (Square Confetti)' },
        { value: 'crossMarks', label: 'Dấu nhân xoay 90° (Cross Marks)' },
        { value: 'dotGrid', label: 'Lưới chấm nhịp (Dot Grid)' },
      ],
    },
  ),
  outro: field(z.enum(['none', 'spin-out']).default('none'), {
    label: 'Kết cảnh xoay (Spin-Out)',
    control: 'select',
    group: 'Chuyển động',
    options: [
      { value: 'none', label: 'Giữ chuẩn' },
      { value: 'spin-out', label: 'Xoay -45° & Phóng 1.4x (0.5s cuối)' },
    ],
  }),
});

export const TrackingTitleSchema = z.object({
  line1: field(z.string().max(32).default('OPENER'), {
    label: 'Dòng chính',
    control: 'text',
    group: 'Nội dung',
  }),
  line2: field(z.string().max(32).default(''), {
    label: 'Dòng phụ (Tùy chọn)',
    control: 'text',
    group: 'Nội dung',
  }),
  mode: field(z.enum(['expand', 'compress']).default('expand'), {
    label: 'Chế độ giãn chữ (Tracking Mode)',
    control: 'select',
    group: 'Chuyển động',
    options: [
      { value: 'expand', label: 'Expand (20% -> 180% + Glitch xanh/vàng)' },
      { value: 'compress', label: 'Compress (200% -> 5% + Thanh nền mở)' },
    ],
  }),
  useAccentColor: field(z.boolean().default(true), {
    label: 'Thanh/Nhấn theo màu chủ đề',
    control: 'toggle',
    group: 'Màu sắc',
  }),
  customAccent: field(z.string().default('#F7E800'), {
    label: 'Màu nhấn tùy chọn',
    control: 'color',
    group: 'Màu sắc',
  }),
});

export const MatteBoxTitleSchema = z.object({
  text: field(z.string().max(28).default('ACTION'), {
    label: 'Chữ trong hộp',
    control: 'text',
    group: 'Nội dung',
  }),
  subtext: field(z.string().max(40).default('PURE MOTION'), {
    label: 'Chữ phụ nhỏ',
    control: 'text',
    group: 'Nội dung',
  }),
  tag: field(z.string().max(24).default('01 // STUDIO'), {
    label: 'Nhãn góc (Tag)',
    control: 'text',
    group: 'Nội dung',
  }),
  boxColorMode: field(z.enum(['accent', 'white', 'crimson']).default('accent'), {
    label: 'Màu hộp nền (Matte Box)',
    control: 'select',
    group: 'Kiểu dáng',
    options: [
      { value: 'accent', label: 'Màu nhấn chủ đề (Theme Accent)' },
      { value: 'white', label: 'Trắng (#FFFFFF)' },
      { value: 'crimson', label: 'Đỏ thẫm (#D90B31)' },
    ],
  }),
  boxShape: field(z.enum(['rect', 'vertical', 'badge']).default('rect'), {
    label: 'Hình dáng hộp',
    control: 'select',
    group: 'Kiểu dáng',
    options: [
      { value: 'rect', label: 'Chữ nhật ngang (Rect)' },
      { value: 'vertical', label: 'Khối dọc (Vertical)' },
      { value: 'badge', label: 'Huy hiệu tâm (Badge)' },
    ],
  }),
  endsWithTileSpin: field(z.boolean().default(false), {
    label: 'Kết bằng Radial 3x3 Tile Spin',
    control: 'toggle',
    group: 'Chuyển cảnh ra',
  }),
});

export const DuotoneTitleSchema = z.object({
  word: field(z.string().max(28).default('RHYTHM'), {
    label: 'Từ thứ nhất',
    control: 'text',
    group: 'Nội dung',
  }),
  secondWord: field(z.string().max(28).default('FLOW'), {
    label: 'Từ thứ hai (Khi bật Split Reveal)',
    control: 'text',
    group: 'Nội dung',
  }),
  splitReveal: field(z.boolean().default(false), {
    label: 'Bật Split Reveal 2 từ',
    control: 'toggle',
    group: 'Chuyển động',
  }),
  useCustomTint: field(z.boolean().default(false), {
    label: 'Tùy chỉnh màu nhuộm (Tint)',
    control: 'toggle',
    group: 'Kiểu dáng',
  }),
  tintColor: field(z.string().default('#D90B31'), {
    label: 'Màu nhuộm Duotone',
    control: 'color',
    group: 'Kiểu dáng',
  }),
  shearDeg: field(z.number().min(-25).max(25).default(-10), {
    label: 'Độ nghiêng chữ (Shear °)',
    control: 'slider',
    min: -25,
    max: 25,
    step: 1,
    unit: '°',
    group: 'Kiểu dáng',
  }),
  trackingPct: field(z.number().min(0).max(120).default(30), {
    label: 'Giãn chữ (Tracking %)',
    control: 'slider',
    min: 0,
    max: 120,
    step: 5,
    unit: '%',
    group: 'Kiểu dáng',
  }),
  stripes: field(z.boolean().default(true), {
    label: 'Sọc chéo trôi 20° (Diagonal Stripes)',
    control: 'toggle',
    group: 'Trang trí',
  }),
});

export const GlitchInterludeSchema = z.object({
  punchScale: field(z.number().min(1).max(1.25).default(1.1), {
    label: 'Độ phóng Punch-In',
    control: 'slider',
    min: 1,
    max: 1.25,
    step: 0.01,
    unit: 'x',
    group: 'Hiệu ứng',
  }),
  rgbSplitPx: field(z.number().min(0).max(24).default(6), {
    label: 'Độ tách kênh RGB (px)',
    control: 'slider',
    min: 0,
    max: 24,
    step: 1,
    unit: 'px',
    group: 'Hiệu ứng',
  }),
  flashBlocks: field(z.boolean().default(true), {
    label: 'Chớp khối trắng/đen',
    control: 'toggle',
    group: 'Hiệu ứng',
  }),
});

export const OutroTriptychSchema = z.object({
  tagline: field(z.string().max(48).default('YOURSITE.COM'), {
    label: 'Dòng Tagline kết',
    control: 'text',
    group: 'Nội dung',
  }),
});

export const OutroLogoWashSchema = z.object({
  wordBeforeLogo: field(z.string().max(24).default('WITH'), {
    label: 'Chữ dẫn trước Logo',
    control: 'text',
    group: 'Nội dung',
  }),
  tagline: field(z.string().max(48).default('YOURSITE.COM'), {
    label: 'Tagline phụ',
    control: 'text',
    group: 'Nội dung',
  }),
});
