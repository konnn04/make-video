import { z } from 'zod';
import { field } from '@/engine/schema/fieldMeta';

const color = (def: string, label: string, group: string, tokens = false) =>
  field(z.string().default(def), { label, control: 'color', group, tokens });

export const FreeGlobalSchema = z.object({
  fontFamily: field(z.string().default('Plus Jakarta Sans'), { label: 'Phông chung', control: 'font', group: 'Chữ' }),
  bgColor: color('#111827', 'Màu nền chung', 'Màu chung'),
  textColor: color('#FFFFFF', 'Màu chữ chung', 'Màu chung'),
  accentColor: color('#FFCE00', 'Màu nhấn', 'Màu chung'),
  secondaryColor: color('#3B82F6', 'Màu phụ', 'Màu chung'),
  bpm: field(z.number().min(60).max(200).default(120), {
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

export const FreeSectionSchema = z.object({
  bgColor: color('@bg', 'Nền', 'Nền', true),
  bgColor2: field(z.string().default(''), {
    label: 'Nền 2 (chuyển sắc, để trống = nền đơn)',
    control: 'color',
    group: 'Nền',
    tokens: true,
  }),
  bgAngle: field(z.number().min(0).max(360).default(135), {
    label: 'Góc chuyển sắc',
    control: 'slider',
    min: 0,
    max: 360,
    step: 5,
    unit: '°',
    group: 'Nền',
  }),
  layers: field(z.array(z.unknown()).default([]), { label: 'Layer', control: 'hidden' }),
});
