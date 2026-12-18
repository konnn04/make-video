import { z } from 'zod';
import { field } from '@/engine/schema/fieldMeta';

const text = (def: string, label: string, group = 'Chữ') =>
  field(z.string().default(def), { label, control: 'text', group });
const area = (def: string, label: string, group = 'Chữ') =>
  field(z.string().default(def), { label, control: 'textarea', group });
const secs = (def: number, label: string, min: number, max: number, group = 'Thời điểm') =>
  field(z.number().min(min).max(max).default(def), {
    label,
    control: 'slider',
    min,
    max,
    step: 0.1,
    unit: 's',
    group,
  });

export const OrangeGlobalSchema = z.object({
  bgColor: field(z.string().default('#FF5500'), { label: 'Màu nền', control: 'color', group: 'Màu sắc' }),
  circleColor: field(z.string().default('#FF7315'), { label: 'Màu vòng tròn', control: 'color', group: 'Màu sắc' }),
  accentColor: field(z.string().default('#FFCE00'), { label: 'Màu nút gạt / nhấn', control: 'color', group: 'Màu sắc' }),
  textColor: field(z.string().default('#FFFFFF'), { label: 'Màu chữ', control: 'color', group: 'Màu sắc' }),
  shadowColor: field(z.string().default('#E04700'), { label: 'Màu đổ bóng', control: 'color', group: 'Màu sắc' }),
  fontFamily: field(z.string().default('Plus Jakarta Sans'), { label: 'Font', control: 'font', group: 'Chữ' }),
  showWatermark: field(z.boolean().default(true), { label: 'Hiện watermark góc', control: 'toggle', group: 'Watermark' }),
  watermark: text('MPC', 'Chữ watermark', 'Watermark'),
  wobble: field(z.number().min(0).max(1).default(0.5), {
    label: 'Chuyển động nền',
    control: 'slider',
    min: 0,
    max: 1,
    step: 0.05,
    group: 'Hiệu ứng',
  }),
  bpm: field(z.number().min(60).max(200).default(114), {
    label: 'BPM',
    control: 'slider',
    min: 60,
    max: 200,
    step: 1,
    unit: 'BPM',
    group: 'Nhịp',
  }),
  snapToBeat: field(z.boolean().default(false), { label: 'Bắt dính nửa nhịp', control: 'toggle', group: 'Nhịp' }),
});

export const CircleIntroSchema = z.object({
  leadIn: text('Chúng mình là', 'Dòng dẫn'),
  headline: area('CLB Lập trình\ntrên thiết bị\ndi động', 'Tiêu đề (mỗi dòng 1 hàng)'),
  photoSide: field(z.enum(['right', 'left']).default('right'), {
    label: 'Ảnh tròn ở',
    control: 'select',
    options: [
      { value: 'right', label: 'Bên phải' },
      { value: 'left', label: 'Bên trái' },
    ],
    group: 'Bố cục',
  }),
  circleSizePct: field(z.number().min(50).max(120).default(90), {
    label: 'Cỡ ảnh tròn',
    control: 'slider',
    min: 50,
    max: 120,
    step: 1,
    unit: '%',
    group: 'Bố cục',
  }),
});

export const ThreeCirclesSchema = z.object({
  t1: text('GIAO LƯU HỌC HỎI', 'Mục 1 — tiêu đề', 'Mục 1'),
  d1: area('Chia sẻ kiến thức, kinh nghiệm và kỹ năng lập trình giữa các khóa.', 'Mục 1 — mô tả', 'Mục 1'),
  t2: text('ĐÀO TẠO LẬP TRÌNH', 'Mục 2 — tiêu đề', 'Mục 2'),
  d2: area('Tổ chức các buổi training về lập trình như web, học thuật,...', 'Mục 2 — mô tả', 'Mục 2'),
  t3: text('TỔ CHỨC SỰ KIỆN', 'Mục 3 — tiêu đề', 'Mục 3'),
  d3: area('Tổ chức các cuộc thi học thuật, hoạt động ngoại khóa, tạo động lực cho sinh viên học tập.', 'Mục 3 — mô tả', 'Mục 3'),
  splitAt: secs(0.9, 'Tách so le lúc', 0.3, 4),
});

export const DualCardsSchema = z.object({
  category: text('Cuộc thi học thuật', 'Nhãn nhỏ'),
  eventName: text('WebDesign', 'Tên sự kiện'),
  tiltLeft: field(z.number().min(-12).max(12).default(-4), {
    label: 'Nghiêng thẻ trái',
    control: 'slider',
    min: -12,
    max: 12,
    step: 0.5,
    unit: '°',
    group: 'Bố cục',
  }),
  tiltRight: field(z.number().min(-12).max(12).default(3.5), {
    label: 'Nghiêng thẻ phải',
    control: 'slider',
    min: -12,
    max: 12,
    step: 0.5,
    unit: '°',
    group: 'Bố cục',
  }),
  cornerPct: field(z.number().min(0).max(14).default(6), {
    label: 'Bo góc',
    control: 'slider',
    min: 0,
    max: 14,
    step: 0.5,
    unit: '%',
    group: 'Bố cục',
  }),
  order: field(z.enum(['leftFirst', 'rightFirst']).default('leftFirst'), {
    label: 'Thẻ bay vào trước',
    control: 'select',
    options: [
      { value: 'leftFirst', label: 'Thẻ trái' },
      { value: 'rightFirst', label: 'Thẻ phải' },
    ],
    group: 'Thời điểm',
  }),
  swapLeftAt: secs(3.8, 'Thẻ trái đổi ảnh lúc', 1, 12),
  swapRightAt: secs(5.8, 'Thẻ phải đổi ảnh lúc', 1, 12),
});

export const CardGallerySchema = z.object({
  header: text('Các hoạt động khác', 'Nhãn góc'),
  c1: text('Buổi phỏng vấn tuyển thành viên khóa 2022', 'Chú thích ảnh 1', 'Chú thích'),
  c2: text('Hoạt động Chào đón Tân sinh viên khóa 2022', 'Chú thích ảnh 2', 'Chú thích'),
  c3: text('Tổ chức buổi sinh hoạt chuyên đề Môn Cơ sở lập trình', 'Chú thích ảnh 3', 'Chú thích'),
  c4: text('Buổi sinh hoạt hằng tháng của CLB', 'Chú thích ảnh 4', 'Chú thích'),
  c5: text('', 'Chú thích ảnh 5', 'Chú thích'),
  c6: text('', 'Chú thích ảnh 6', 'Chú thích'),
  cornerPct: field(z.number().min(0).max(12).default(4), {
    label: 'Bo góc',
    control: 'slider',
    min: 0,
    max: 12,
    step: 0.5,
    unit: '%',
    group: 'Bố cục',
  }),
});

export const ContactOutroSchema = z.object({
  thanks: area('THANKS FOR\nWATCHING', 'Lời cảm ơn'),
  lead: text('Hiểu thêm về chúng mình tại:', 'Dòng dẫn', 'Liên hệ'),
  facebook: text('CLB - Lập trình trên thiết bị di động', 'Facebook', 'Liên hệ'),
  email: text('it.mpclub@ou.edu.vn', 'Email', 'Liên hệ'),
  website: text('oumpc.github.io', 'Website', 'Liên hệ'),
});
