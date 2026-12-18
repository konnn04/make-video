import { z } from 'zod';
import { field } from '@/engine/schema/fieldMeta';

const text = (def: string, label: string, group = 'Chữ') => field(z.string().default(def), { label, control: 'text', group });
const color = (def: string, label: string, group = 'Màu sắc') => field(z.string().default(def), { label, control: 'color', group });
const num = (def: number, label: string, min: number, max: number, step: number, unit?: string, group = 'Thông số') =>
  field(z.number().min(min).max(max).default(def), { label, control: 'slider', min, max, step, unit, group });
const flag = (def: boolean, label: string, group = 'Thông số') => field(z.boolean().default(def), { label, control: 'toggle', group });

export const MpcGlobalSchema = z.object({
  accentColor: color('#E86F12', 'Màu nhấn (cam)'),
  textColor: color('#FFFFFF', 'Màu chữ'),
  bgColor: color('#07090D', 'Nền khói tối'),
  glow: color('#4CE0F5', 'Ánh sáng outro (cyan)'),
  spaceDeep: color('#16364D', 'Không gian — tâm'),
  spaceEdge: color('#08121B', 'Không gian — rìa'),
  fontFamily: field(z.string().default('Montserrat'), { label: 'Phông chính', control: 'font', group: 'Chữ' }),
  serifFont: field(z.string().default('Playfair Display'), { label: 'Phông serif (ngày, outro)', control: 'font', group: 'Chữ' }),
  bpm: num(118, 'BPM', 60, 200, 1, 'BPM', 'Nhịp'),
  snapToBeat: flag(false, 'Bắt dính nửa nhịp', 'Nhịp'),
});

export const FlashSchema = z.object({
  clubName: text('MOBILE PROGRAMMING CLUB', 'Tên CLB'),
  flashSec: num(0.3, 'Thời gian flash trắng', 0.1, 1, 0.05, 's', 'Hiệu ứng'),
});

export const SmokeSchema = z.object({
  phrase: text('THÁNG 8 NÀY', 'Câu dẫn'),
  sizePct: num(7, 'Cỡ chữ', 3, 14, 0.1, '%', 'Chữ'),
  reveal: field(z.enum(['pop', 'ltr']).default('pop'), {
    label: 'Kiểu hiện',
    control: 'select',
    options: [
      { value: 'pop', label: 'Bật nhẹ theo nhịp' },
      { value: 'ltr', label: 'Quét trái → phải' },
    ],
    group: 'Chữ',
  }),
  smoke: num(0.35, 'Độ đậm khói', 0, 1, 0.05, undefined, 'Nền'),
  tint: color('#1E3A4C', 'Sắc khói', 'Nền'),
});

export const HoldSchema = z.object({
  zoomPct: num(4, 'Ken Burns (phóng thêm)', 0, 15, 0.5, '%', 'Chuyển động'),
});

export const GlideSchema = z.object({
  fromCell: num(5, 'Ô xuất phát (1–9)', 1, 9, 1, undefined, 'Camera'),
  toCell: num(5, 'Ô đích (1–9)', 1, 9, 1, undefined, 'Camera'),
  blurPx: num(20, 'Motion blur', 0, 60, 1, 'px', 'Camera'),
});

export const TwoToneSchema = z.object({
  topLine: text('BAN GIÁM KHẢO', 'Dòng trên (trắng)'),
  accentLine: text('GIÀU KINH NGHIỆM', 'Dòng nhấn (cam)'),
  align: field(z.enum(['bottomLeft', 'center', 'midLeft']).default('bottomLeft'), {
    label: 'Vị trí chữ',
    control: 'select',
    options: [
      { value: 'bottomLeft', label: 'Góc dưới – trái' },
      { value: 'center', label: 'Giữa' },
      { value: 'midLeft', label: 'Giữa – trái' },
    ],
    group: 'Bố cục',
  }),
  topPct: num(7.2, 'Cỡ dòng trên', 3, 16, 0.1, '%', 'Bố cục'),
  accentPct: num(9.5, 'Cỡ dòng nhấn', 3, 20, 0.1, '%', 'Bố cục'),
  indentPct: num(16, 'Lùi dòng nhấn', 0, 40, 1, '%', 'Bố cục'),
  darken: num(0.22, 'Phủ tối ảnh', 0, 0.8, 0.02, undefined, 'Ảnh'),
  zoomPct: num(4, 'Ken Burns', 0, 15, 0.5, '%', 'Ảnh'),
  showNameplate: flag(false, 'Hiện hộp tên', 'Hộp tên'),
  nameplate: text('Th.S Dương Hữu Thành', 'Tên trong hộp', 'Hộp tên'),
});

export const ColumnsSchema = z.object({
  line1: text('THOẢ SỨC', 'Dòng trên (trắng)'),
  line2: text('SÁNG TẠO', 'Dòng nhấn (cam)'),
  speed: num(0.1, 'Tốc độ cuộn', 0, 0.4, 0.01, 'chiều cao/s', 'Chuyển động'),
});

export const Split3Schema = z.object({
  prefix: text('VÒNG', 'Chữ nhỏ trên mỗi cột'),
  label1: text('SƠ LOẠI', 'Cột 1'),
  label2: text('TRIỂN KHAI', 'Cột 2'),
  label3: text('CHUNG KẾT', 'Cột 3'),
});

export const CtaSchema = z.object({
  top1: text('BẠN ĐÃ', 'Cụm 1 — dòng nhỏ'),
  main1: text('SẴN SÀNG', 'Cụm 1 — dòng lớn'),
  top2: text('THAM GIA', 'Cụm 2 — dòng nhỏ'),
  main2: text('NGAY', 'Cụm 2 — dòng lớn'),
  morphAt: num(0.6, 'Thời điểm đổi chữ', 0.2, 3, 0.05, 's', 'Hiệu ứng'),
  zoomTo: num(1.09, 'Zoom ảnh đến', 1, 1.3, 0.01, '×', 'Hiệu ứng'),
});

export const OutroSchema = z.object({
  subtitle: text('CUỘC THI HỌC THUẬT', 'Dòng phụ'),
  dayFrom: text('24', 'Ngày bắt đầu', 'Ngày diễn ra'),
  monthFrom: text('Aug', 'Tháng bắt đầu', 'Ngày diễn ra'),
  dayTo: text('16', 'Ngày kết thúc', 'Ngày diễn ra'),
  monthTo: text('Sep', 'Tháng kết thúc', 'Ngày diễn ra'),
  website: text('wdmpc.is-not-a.dev', 'Website', 'Liên hệ'),
  fanpage: text('@CLBLapTrinhTrenThietBiDiDong', 'Fanpage', 'Liên hệ'),
  fallbackLogo: text('WEB DESIGN\nMPC 2025', 'Chữ logo (khi chưa có ảnh logo)', 'Logo'),
  starCount: num(220, 'Số hạt sao', 40, 500, 10, undefined, 'Sao bay'),
  starSpeed: num(0.35, 'Tốc độ bay', 0.05, 1.5, 0.05, undefined, 'Sao bay'),
});
