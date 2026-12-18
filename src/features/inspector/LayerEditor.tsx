'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { AlignCenter, AlignLeft, AlignRight, ArrowDown, ArrowUp, Copy, Trash2 } from 'lucide-react';
import { ColorField } from '@/components/ui/ColorField';
import { FontPicker } from '@/components/ui/FontPicker';
import type { Project, SectionInstance } from '@/engine/types';
import { createId } from '@/lib/ids';
import { cn } from '@/lib/utils';
import { useProjectStore } from '@/store/projectStore';
import { useUiStore } from '@/store/uiStore';
import { IMAGE_SLOT_IDS, readLayers, type AnimIn, type AnimOut, type Layer, type LayerLoop } from '@/templates/free-canvas/layers';
import { COLOR_TOKENS } from './SchemaFieldControl';
import { SlotEditor } from './SlotEditor';

interface Props {
  project: Project;
  section: SectionInstance;
  layerId: string;
  palette: string[];
  slotDefs: { id: string; label: string; accepts: ('image' | 'video')[]; required: boolean }[];
}

const sel = 'h-7 w-full rounded border border-white/10 bg-[#0B0D12] px-1.5 text-[11px] text-slate-100';

/** Ô số nhỏ: kéo thanh, gõ số, hoặc giữ Shift/Ctrl/Alt + cuộn; chuột phải = về mặc định. */
function Num({
  label,
  value,
  onChange,
  min,
  max,
  step,
  scale = 1,
  unit,
  reset,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step: number;
  /** hiển thị = value * scale (vd. 100 để hiện %) */
  scale?: number;
  unit?: string;
  reset?: number;
}) {
  const ref = useRef<HTMLLabelElement>(null);
  const live = useRef({ value, onChange, min, max, step });
  useEffect(() => {
    live.current = { value, onChange, min, max, step };
  });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onWheel = (ev: WheelEvent) => {
      if (!ev.shiftKey && !ev.ctrlKey && !ev.altKey) return;
      ev.preventDefault();
      const c = live.current;
      const mult = ev.ctrlKey ? 10 : ev.altKey ? 0.1 : 1;
      const next = Math.min(c.max, Math.max(c.min, c.value + (ev.deltaY < 0 ? 1 : -1) * c.step * mult));
      c.onChange(Math.round(next * 1e4) / 1e4);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);
  const shown = Math.round(value * scale * 100) / 100;
  return (
    <label
      ref={ref}
      onContextMenu={(e) => {
        if (reset === undefined) return;
        e.preventDefault();
        onChange(reset);
      }}
      title="Shift/Ctrl/Alt + cuộn để chỉnh · chuột phải: mặc định"
      className="flex items-center gap-1.5 text-[11px] text-slate-400"
    >
      <span className="w-12 shrink-0 truncate">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="h-1 min-w-0 flex-1 cursor-pointer accent-blue-500" />
      <input
        type="number"
        value={shown}
        step={step * scale}
        onChange={(e) => onChange(Math.min(max, Math.max(min, Number(e.target.value) / scale)))}
        className="h-6 w-14 shrink-0 rounded border border-white/10 bg-[#0B0D12] px-1 text-right font-mono text-[11px] tabular-nums text-slate-100"
      />
      {unit && <span className="w-3 text-[10px] text-slate-500">{unit}</span>}
    </label>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5 border-t border-white/[0.06] pt-2">
      <h4 className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">{title}</h4>
      {children}
    </div>
  );
}

const ANIM_IN: [AnimIn, string][] = [
  ['none', 'Không'],
  ['fade', 'Mờ vào'],
  ['slideUp', 'Trượt lên'],
  ['slideDown', 'Trượt xuống'],
  ['slideLeft', 'Từ phải vào'],
  ['slideRight', 'Từ trái vào'],
  ['zoom', 'Phóng vào'],
  ['pop', 'Bật nảy'],
  ['wipe', 'Quét trái→phải'],
];
const ANIM_OUT: [AnimOut, string][] = [
  ['none', 'Không'],
  ['fade', 'Mờ ra'],
  ['slideDown', 'Trượt xuống'],
  ['zoomOut', 'Thu nhỏ'],
];
const LOOPS: [LayerLoop, string][] = [
  ['none', 'Tĩnh'],
  ['float', 'Lơ lửng'],
  ['pulse', 'Nhịp thở'],
  ['kenburns', 'Ken Burns'],
  ['spin', 'Xoay'],
];

export function LayerEditor({ project, section, layerId, palette, slotDefs }: Props) {
  const update = useProjectStore((s) => s.updateSectionParam);
  const layers = readLayers(section.params);
  const idx = layers.findIndex((l) => l.id === layerId);
  const layer = layers[idx];
  if (!layer) return <p className="text-[11px] text-slate-500">Layer không còn tồn tại.</p>;

  const save = (next: Layer[]) => update(section.id, 'layers', next);
  const patch = (p: Partial<Layer>) => save(layers.map((l, i) => (i === idx ? { ...l, ...p } : l)));
  const move = (d: number) => {
    const to = idx + d;
    if (to < 0 || to >= layers.length) return;
    const next = [...layers];
    [next[idx], next[to]] = [next[to]!, next[idx]!];
    save(next);
  };
  const dup = () => {
    const copy = { ...layer, id: createId('lay'), name: `${layer.name} (bản sao)`, x: Math.min(1, layer.x + 0.03), y: Math.min(1, layer.y + 0.03) };
    if (layer.kind === 'image') {
      const free = IMAGE_SLOT_IDS.find((s) => !layers.some((l) => l.kind === 'image' && l.slot === s));
      if (!free) return;
      copy.slot = free;
    }
    save([...layers.slice(0, idx + 1), copy, ...layers.slice(idx + 1)]);
    useUiStore.getState().setActivePart(`layer:${copy.id}`);
  };
  const del = () => {
    save(layers.filter((_, i) => i !== idx));
    useUiStore.getState().setActivePart(null);
  };

  const usedSlots = new Set(layers.filter((l) => l.kind === 'image' && l.id !== layer.id).map((l) => l.slot));
  const slotDef = slotDefs.find((s) => s.id === layer.slot);

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1">
        <input
          value={layer.name}
          onChange={(e) => patch({ name: e.target.value })}
          placeholder="Tên layer"
          className="h-7 min-w-0 flex-1 rounded border border-white/10 bg-[#0B0D12] px-2 text-xs text-slate-100"
        />
        {[
          { t: 'Đưa lên trên', i: <ArrowUp className="h-3.5 w-3.5" />, f: () => move(1), d: idx >= layers.length - 1 },
          { t: 'Đưa xuống dưới', i: <ArrowDown className="h-3.5 w-3.5" />, f: () => move(-1), d: idx <= 0 },
          { t: 'Nhân đôi', i: <Copy className="h-3.5 w-3.5" />, f: dup, d: false },
          { t: 'Xoá layer', i: <Trash2 className="h-3.5 w-3.5" />, f: del, d: false },
        ].map((b) => (
          <button key={b.t} type="button" title={b.t} aria-label={b.t} disabled={b.d} onClick={b.f} className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded text-slate-300 hover:bg-white/10 disabled:opacity-30">
            {b.i}
          </button>
        ))}
      </div>

      {layer.kind === 'text' && (
        <div className="space-y-1.5">
          <textarea
            rows={2}
            value={layer.text}
            onChange={(e) => patch({ text: e.target.value })}
            className="w-full rounded border border-white/10 bg-[#0B0D12] px-2 py-1.5 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
          />
          <FontPicker value={layer.font} onChange={(v) => patch({ font: v })} allowToken />
          <div className="flex items-center gap-1">
            <select value={layer.weight} onChange={(e) => patch({ weight: e.target.value as Layer['weight'] })} className={cn(sel, 'flex-1')} aria-label="Độ đậm">
              <option value="400">Thường</option>
              <option value="600">Vừa</option>
              <option value="700">Đậm</option>
              <option value="900">Rất đậm</option>
            </select>
            {(['left', 'center', 'right'] as const).map((a) => (
              <button key={a} type="button" aria-label={`Căn ${a}`} onClick={() => patch({ align: a })} className={cn('inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded', layer.align === a ? 'bg-blue-600 text-white' : 'bg-white/5 text-slate-300 hover:bg-white/10')}>
                {a === 'left' ? <AlignLeft className="h-3.5 w-3.5" /> : a === 'center' ? <AlignCenter className="h-3.5 w-3.5" /> : <AlignRight className="h-3.5 w-3.5" />}
              </button>
            ))}
            <button type="button" title="IN HOA" onClick={() => patch({ upper: !layer.upper })} className={cn('h-7 w-8 cursor-pointer rounded text-[11px] font-bold', layer.upper ? 'bg-blue-600 text-white' : 'bg-white/5 text-slate-300 hover:bg-white/10')}>
              Aa
            </button>
          </div>
          <Num label="Cỡ chữ" value={layer.size} onChange={(v) => patch({ size: v })} min={0.01} max={0.5} step={0.005} scale={100} unit="%" reset={0.08} />
          <Num label="Giãn chữ" value={layer.tracking} onChange={(v) => patch({ tracking: v })} min={-0.1} max={0.6} step={0.01} scale={100} unit="%" reset={0} />
          <Num label="Dãn dòng" value={layer.lineHeight} onChange={(v) => patch({ lineHeight: v })} min={0.8} max={2} step={0.05} reset={1.15} />
          <ColorField value={layer.color} onChange={(v) => patch({ color: v })} palette={palette} tokens={COLOR_TOKENS} />
          <div className="flex items-center gap-2 text-[11px] text-slate-400">
            <label className="flex cursor-pointer items-center gap-1">
              <input type="checkbox" checked={layer.shadow} onChange={(e) => patch({ shadow: e.target.checked })} className="accent-blue-600" />
              Đổ bóng
            </label>
            <Num label="Viền" value={layer.outline} onChange={(v) => patch({ outline: v })} min={0} max={20} step={0.5} unit="px" reset={0} />
          </div>
          {layer.outline > 0 && <ColorField value={layer.outlineColor} onChange={(v) => patch({ outlineColor: v })} palette={palette} tokens={COLOR_TOKENS} />}
        </div>
      )}

      {layer.kind === 'image' && (
        <div className="space-y-1.5">
          <label className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <span className="w-12">Ô ảnh</span>
            <select value={layer.slot} onChange={(e) => patch({ slot: e.target.value })} className={sel}>
              {IMAGE_SLOT_IDS.map((s, i) => (
                <option key={s} value={s} disabled={usedSlots.has(s)}>
                  Ảnh {i + 1}
                  {usedSlots.has(s) ? ' (đã dùng)' : ''}
                </option>
              ))}
            </select>
          </label>
          {slotDef && <SlotEditor project={project} section={section} slot={{ ...slotDef, label: 'Media' }} />}
          <Num label="Bo góc" value={layer.radius} onChange={(v) => patch({ radius: v })} min={0} max={0.5} step={0.01} scale={100} unit="%" reset={0} />
          <Num label="Phóng" value={layer.zoom} onChange={(v) => patch({ zoom: v })} min={1} max={3} step={0.05} reset={1} />
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
            <label className="flex cursor-pointer items-center gap-1">
              <input type="checkbox" checked={layer.contain} onChange={(e) => patch({ contain: e.target.checked })} className="accent-blue-600" />
              Giữ nguyên tỉ lệ (không cắt)
            </label>
            <label className="flex cursor-pointer items-center gap-1">
              <input type="checkbox" checked={layer.shadow} onChange={(e) => patch({ shadow: e.target.checked })} className="accent-blue-600" />
              Đổ bóng
            </label>
          </div>
          <Num label="Viền" value={layer.strokeW} onChange={(v) => patch({ strokeW: v })} min={0} max={30} step={0.5} unit="px" reset={0} />
          {layer.strokeW > 0 && <ColorField value={layer.strokeColor} onChange={(v) => patch({ strokeColor: v })} palette={palette} tokens={COLOR_TOKENS} />}
        </div>
      )}

      {layer.kind === 'shape' && (
        <div className="space-y-1.5">
          <div className="grid grid-cols-2 gap-1.5">
            <select value={layer.shape} onChange={(e) => patch({ shape: e.target.value as Layer['shape'] })} className={sel} aria-label="Hình">
              <option value="rect">Chữ nhật</option>
              <option value="ellipse">Elip / tròn</option>
            </select>
          </div>
          <ColorField value={layer.fill} onChange={(v) => patch({ fill: v })} palette={palette} tokens={COLOR_TOKENS} />
          {layer.shape === 'rect' && <Num label="Bo góc" value={layer.radius} onChange={(v) => patch({ radius: v })} min={0} max={0.5} step={0.01} scale={100} unit="%" reset={0} />}
          <Num label="Viền" value={layer.strokeW} onChange={(v) => patch({ strokeW: v })} min={0} max={30} step={0.5} unit="px" reset={0} />
          {layer.strokeW > 0 && <ColorField value={layer.strokeColor} onChange={(v) => patch({ strokeColor: v })} palette={palette} tokens={COLOR_TOKENS} />}
        </div>
      )}

      <Group title="Vị trí & kích thước">
        <Num label="Ngang X" value={layer.x} onChange={(v) => patch({ x: v })} min={-0.2} max={1.2} step={0.005} scale={100} unit="%" reset={0.5} />
        <Num label="Dọc Y" value={layer.y} onChange={(v) => patch({ y: v })} min={-0.2} max={1.2} step={0.005} scale={100} unit="%" reset={0.5} />
        <Num label={layer.kind === 'text' ? 'Rộng dòng' : 'Rộng'} value={layer.w} onChange={(v) => patch({ w: v })} min={0.02} max={1.5} step={0.005} scale={100} unit="%" />
        {layer.kind !== 'text' && <Num label="Cao" value={layer.h} onChange={(v) => patch({ h: v })} min={0.005} max={1.5} step={0.005} scale={100} unit="%" />}
        <Num label="Xoay" value={layer.rot} onChange={(v) => patch({ rot: v })} min={-180} max={180} step={1} unit="°" reset={0} />
        <Num label="Mờ đục" value={layer.opacity} onChange={(v) => patch({ opacity: v })} min={0} max={1} step={0.05} scale={100} unit="%" reset={1} />
      </Group>

      <Group title="Thời điểm & hiệu ứng">
        <Num label="Bắt đầu" value={layer.start} onChange={(v) => patch({ start: v })} min={0} max={30} step={0.05} unit="s" reset={0} />
        <Num label="Kết thúc" value={layer.end} onChange={(v) => patch({ end: v })} min={0} max={30} step={0.05} unit="s" reset={0} />
        <div className="grid grid-cols-2 gap-1.5">
          <select value={layer.animIn} onChange={(e) => patch({ animIn: e.target.value as AnimIn })} className={sel} aria-label="Hiệu ứng vào">
            {ANIM_IN.map(([v, l]) => (
              <option key={v} value={v}>
                Vào: {l}
              </option>
            ))}
          </select>
          <select value={layer.animOut} onChange={(e) => patch({ animOut: e.target.value as AnimOut })} className={sel} aria-label="Hiệu ứng ra">
            {ANIM_OUT.map(([v, l]) => (
              <option key={v} value={v}>
                Ra: {l}
              </option>
            ))}
          </select>
        </div>
        <Num label="Thời gian" value={layer.animDur} onChange={(v) => patch({ animDur: v })} min={0.05} max={3} step={0.05} unit="s" reset={0.5} />
        <select value={layer.loop} onChange={(e) => patch({ loop: e.target.value as LayerLoop })} className={sel} aria-label="Chuyển động liên tục">
          {LOOPS.map(([v, l]) => (
            <option key={v} value={v}>
              Liên tục: {l}
            </option>
          ))}
        </select>
        <p className="text-[10px] text-slate-500">Kết thúc = 0 nghĩa là hiện đến hết section.</p>
      </Group>
    </div>
  );
}
