'use client';

import { useMemo, type ReactNode } from 'react';
import {
  Image as ImageIcon,
  Layers,
  List,
  Palette,
  Plus,
  Shuffle,
  SlidersHorizontal,
  Square,
  Timer,
  Type,
  X,
} from 'lucide-react';
import { extractSchemaFields, type ExtractedField } from '@/engine/schema/fieldMeta';
import { activeSlots } from '@/engine/timeline/slots';
import type { Project, SectionInstance, SectionTypeDefinition } from '@/engine/types';
import { createId } from '@/lib/ids';
import { cn } from '@/lib/utils';
import { useProjectStore } from '@/store/projectStore';
import { useUiStore } from '@/store/uiStore';
import { makeLayer, nextFreeSlot, readLayers, type LayerKind } from '@/templates/free-canvas/layers';
import { LayerEditor } from './LayerEditor';
import { SchemaFieldControl } from './SchemaFieldControl';
import { SlotEditor } from './SlotEditor';
import { TransitionEditor } from './TransitionEditor';

interface Props {
  project: Project;
  section: SectionInstance;
  def: SectionTypeDefinition;
  templateId: string;
}

interface Part {
  id: string;
  label: string;
  hint?: string;
  icon: ReactNode;
  thumb?: string;
  swatches?: string[];
  render: () => ReactNode;
}

const HEX = /^#[0-9a-f]{6}$/i;

/** Mọi màu hex đang dùng trong dự án (để gợi ý nhanh khi chọn màu). */
export function projectPalette(project: Project): string[] {
  const out = new Set<string>();
  const scan = (obj: Record<string, unknown> | undefined) => {
    if (!obj) return;
    for (const v of Object.values(obj)) if (typeof v === 'string' && HEX.test(v)) out.add(v.toUpperCase());
  };
  scan(project.globalParams);
  for (const p of Object.values(project.templateParams ?? {})) scan(p);
  for (const s of project.sections) {
    scan(s.params);
    for (const l of readLayers(s.params)) for (const c of [l.color, l.fill, l.strokeColor]) if (HEX.test(c)) out.add(c.toUpperCase());
  }
  return [...out].slice(0, 14);
}

/**
 * Giải phẫu của một section: mỗi thành phần (ảnh, chữ, màu, phông, nhóm tham số, layer…) là một ô.
 * Nhấp một ô → vùng chỉnh sửa của riêng nó xổ ra bên dưới.
 */
export function SectionParts({ project, section, def, templateId }: Props) {
  const activePart = useUiStore((s) => s.activePart);
  const setActivePart = useUiStore((s) => s.setActivePart);
  const updateParam = useProjectStore((s) => s.updateSectionParam);
  const applyParam = useProjectStore((s) => s.applyParamToSections);
  const updateDuration = useProjectStore((s) => s.updateSectionDuration);
  const assignSlot = useProjectStore((s) => s.assignSlot);
  const updateMediaList = useProjectStore((s) => s.updateSectionMediaList);

  const isFree = Boolean(def.visibleSlots);
  const palette = useMemo(() => projectPalette(project), [project]);
  const fields = useMemo(() => extractSchemaFields(def.schema).filter((f) => f.meta.control !== 'hidden'), [def.schema]);
  const slots = activeSlots(def, section);
  const layers = isFree ? readLayers(section.params) : [];

  const banner = (n: number) =>
    useUiStore.getState().setStatusBanner({ kind: 'info', message: n > 0 ? `Đã áp cho ${n} section.` : 'Không có section nào khác phù hợp.' });

  const control = (f: ExtractedField) => {
    const value = section.params[f.key];
    const current = value !== undefined ? value : f.defaultValue;
    return (
      <SchemaFieldControl
        key={f.key}
        field={f}
        value={value}
        palette={palette}
        onChange={(v) => updateParam(section.id, f.key, v)}
        extraMenu={[
          { kind: 'separator' },
          { label: 'Áp cho mọi section cùng loại', onSelect: () => banner(applyParam(f.key, current, { typeId: section.typeId, templateId })) },
          { label: 'Áp cho mọi section có tham số này', onSelect: () => banner(applyParam(f.key, current, {})) },
        ]}
      />
    );
  };

  const parts: Part[] = [];

  if (!isFree) {
    for (const slot of slots) {
      const aid = section.slots[slot.id];
      const asset = aid ? project.assets[aid] : undefined;
      parts.push({
        id: `slot:${slot.id}`,
        label: slot.label,
        hint: asset ? undefined : 'trống',
        icon: <ImageIcon className="h-4 w-4" />,
        thumb: asset?.thumbnailDataUrl,
        render: () => <SlotEditor project={project} section={section} slot={slot} />,
      });
    }
    for (const ls of def.listSlots ?? []) {
      const ids = section.mediaLists?.[ls.id] ?? [];
      parts.push({
        id: `list:${ls.id}`,
        label: ls.label,
        hint: `${ids.length}/${ls.maxCount}`,
        icon: <List className="h-4 w-4" />,
        thumb: project.assets[ids[0] ?? '']?.thumbnailDataUrl,
        render: () => {
          const pool = Object.values(project.assets).filter((a) => ls.accepts.includes(a.kind));
          return (
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => updateMediaList(section.id, ls.id, pool.slice(0, ls.maxCount).map((a) => a.id))}
                className="cursor-pointer text-[11px] text-blue-400 hover:text-blue-300"
              >
                Điền tự động từ thư viện
              </button>
              <div className="max-h-48 space-y-1 overflow-y-auto rounded border border-white/10 bg-[#0B0D12] p-1.5">
                {ids.map((id, i) => (
                  <div key={`${id}-${i}`} className="flex items-center gap-1.5 rounded bg-[#171B26] px-2 py-1 text-[11px] text-slate-200">
                    <span className="w-5 font-mono text-[10px] text-slate-500">{i + 1}.</span>
                    <span className="min-w-0 flex-1 truncate">{project.assets[id]?.name ?? id}</span>
                    <button type="button" aria-label="Bỏ" onClick={() => updateMediaList(section.id, ls.id, ids.filter((_, k) => k !== i))} className="cursor-pointer rounded p-0.5 text-slate-500 hover:bg-white/10 hover:text-white">
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
                {ids.length === 0 && <div className="py-3 text-center text-[11px] text-slate-500">Thả ảnh từ thư viện vào đây</div>}
              </div>
            </div>
          );
        },
      });
    }
  }

  if (isFree) {
    for (const l of layers) {
      const asset = l.kind === 'image' ? project.assets[section.slots[l.slot] ?? ''] : undefined;
      parts.push({
        id: `layer:${l.id}`,
        label: l.kind === 'text' ? l.text.split('\n')[0]!.slice(0, 16) || 'Chữ' : l.name || (l.kind === 'image' ? 'Ảnh' : 'Hình'),
        hint: l.kind === 'text' ? 'chữ' : l.kind === 'image' ? 'ảnh' : 'hình',
        icon: l.kind === 'text' ? <Type className="h-4 w-4" /> : l.kind === 'image' ? <ImageIcon className="h-4 w-4" /> : <Square className="h-4 w-4" />,
        thumb: asset?.thumbnailDataUrl,
        render: () => <LayerEditor project={project} section={section} layerId={l.id} palette={palette} slotDefs={def.slots} />,
      });
    }
    if (fields.length > 0) {
      parts.push({
        id: 'bg',
        label: 'Nền',
        icon: <Palette className="h-4 w-4" />,
        swatches: fields.filter((f) => f.meta.control === 'color').map((f) => String(section.params[f.key] ?? f.defaultValue ?? '')).filter((c) => HEX.test(c)),
        render: () => <div className="space-y-2.5">{fields.map(control)}</div>,
      });
    }
  } else {
    const texts = fields.filter((f) => f.meta.control === 'text' || f.meta.control === 'textarea');
    const fonts = fields.filter((f) => f.meta.control === 'font');
    const colors = fields.filter((f) => f.meta.control === 'color');
    const rest = fields.filter((f) => !texts.includes(f) && !fonts.includes(f) && !colors.includes(f));

    for (const f of texts) {
      const v = String(section.params[f.key] ?? f.defaultValue ?? '');
      parts.push({
        id: `text:${f.key}`,
        label: f.meta.label,
        hint: v.replace(/\s+/g, ' ').slice(0, 18),
        icon: <Type className="h-4 w-4" />,
        render: () => control(f),
      });
    }
    for (const f of fonts) {
      parts.push({
        id: `font:${f.key}`,
        label: f.meta.label,
        hint: String(section.params[f.key] ?? f.defaultValue ?? ''),
        icon: <Type className="h-4 w-4" />,
        render: () => control(f),
      });
    }
    if (colors.length > 0) {
      parts.push({
        id: 'colors',
        label: 'Màu',
        hint: `${colors.length} màu`,
        icon: <Palette className="h-4 w-4" />,
        swatches: colors.map((f) => String(section.params[f.key] ?? f.defaultValue ?? '')).filter((c) => HEX.test(c)),
        render: () => <div className="space-y-2.5">{colors.map(control)}</div>,
      });
    }
    const groups = new Map<string, ExtractedField[]>();
    for (const f of rest) groups.set(f.meta.group ?? 'Khác', [...(groups.get(f.meta.group ?? 'Khác') ?? []), f]);
    for (const [name, list] of groups) {
      parts.push({
        id: `group:${name}`,
        label: name,
        hint: `${list.length} mục`,
        icon: <SlidersHorizontal className="h-4 w-4" />,
        render: () => <div className="space-y-2.5">{list.map(control)}</div>,
      });
    }
  }

  parts.push({
    id: 'timing',
    label: 'Độ dài',
    hint: `${section.duration.toFixed(1)}s`,
    icon: <Timer className="h-4 w-4" />,
    render: () => (
      <label className="flex items-center gap-2 text-[11px] text-slate-400" title="Shift/Ctrl + cuộn để chỉnh">
        <input
          type="range"
          min={def.minDuration}
          max={def.maxDuration}
          step={0.1}
          value={section.duration}
          disabled={section.locked || Boolean(section.link?.duration)}
          onWheel={(ev) => updateDuration(section.id, section.duration + (ev.deltaY < 0 ? 1 : -1) * (ev.shiftKey ? 1 : ev.ctrlKey ? 0.01 : 0.1))}
          onChange={(e) => updateDuration(section.id, Number(e.target.value))}
          className="h-1.5 flex-1 cursor-pointer accent-blue-500 disabled:opacity-40"
        />
        <span className="w-12 text-right font-mono text-xs tabular-nums text-slate-200">{section.duration.toFixed(1)}s</span>
      </label>
    ),
  });
  parts.push({
    id: 'transition',
    label: 'Chuyển cảnh',
    hint: section.transitionIn.type,
    icon: <Shuffle className="h-4 w-4" />,
    render: () => <TransitionEditor section={section} />,
  });

  const open = parts.find((p) => p.id === activePart);

  const addLayer = (kind: LayerKind) => {
    const id = createId('lay');
    const patch: Parameters<typeof makeLayer>[1] = { id };
    if (kind === 'image') {
      const slot = nextFreeSlot(layers);
      if (!slot) {
        useUiStore.getState().setStatusBanner({ kind: 'warning', message: 'Tối đa 6 ảnh trong một section.' });
        return;
      }
      patch.slot = slot;
    }
    if (kind === 'text') patch.text = 'Chữ mới';
    updateParam(section.id, 'layers', [...layers, makeLayer(kind, patch)]);
    if (kind === 'image') {
      const used = new Set(Object.values(section.slots));
      const pick = Object.values(project.assets).find((a) => a.kind === 'image' && !used.has(a.id)) ?? Object.values(project.assets).find((a) => a.kind === 'image');
      if (pick && patch.slot) assignSlot(section.id, patch.slot, pick.id);
    }
    setActivePart(`layer:${id}`);
  };

  return (
    <div className="space-y-2">
      {isFree && (
        <div className="flex items-center gap-1">
          <Layers className="h-3.5 w-3.5 text-slate-500" />
          <span className="mr-auto text-[10px] font-semibold tracking-wide text-slate-500 uppercase">Layer ({layers.length})</span>
          {([['text', 'Chữ', <Type key="t" className="h-3 w-3" />], ['image', 'Ảnh', <ImageIcon key="i" className="h-3 w-3" />], ['shape', 'Hình', <Square key="s" className="h-3 w-3" />]] as const).map(([k, label, icon]) => (
            <button key={k} type="button" onClick={() => addLayer(k)} title={`Thêm ${label.toLowerCase()}`} className="inline-flex h-6 cursor-pointer items-center gap-1 rounded bg-white/5 px-1.5 text-[11px] text-slate-300 hover:bg-blue-600/30 hover:text-white">
              <Plus className="h-3 w-3" />
              {icon}
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-3 gap-1.5">
        {parts.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setActivePart(activePart === p.id ? null : p.id)}
            title={p.label}
            className={cn(
              'relative flex h-[58px] cursor-pointer flex-col items-start justify-between overflow-hidden rounded-md border p-1.5 text-left transition-colors',
              activePart === p.id ? 'border-blue-400 bg-blue-600/20' : 'border-white/10 bg-[#171B26] hover:border-white/25',
            )}
          >
            {p.thumb && <img src={p.thumb} alt="" className="absolute inset-0 h-full w-full object-cover opacity-40" />}
            <span className="relative text-slate-400">{p.icon}</span>
            {p.swatches && p.swatches.length > 0 && (
              <span className="absolute top-1.5 right-1.5 flex">
                {p.swatches.slice(0, 4).map((c, i) => (
                  <span key={i} style={{ background: c }} className="-ml-1 h-3 w-3 rounded-full border border-black/50" />
                ))}
              </span>
            )}
            <span className="relative w-full min-w-0">
              <span className="block truncate text-[11px] leading-tight font-medium text-slate-100">{p.label}</span>
              {p.hint && <span className="block truncate text-[9px] leading-tight text-slate-400">{p.hint}</span>}
            </span>
          </button>
        ))}
      </div>

      {open && (
        <div className="rounded-md border border-blue-500/30 bg-[#141926] p-2.5">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-blue-300">{open.label}</span>
            <button type="button" aria-label="Đóng" onClick={() => setActivePart(null)} className="cursor-pointer rounded p-0.5 text-slate-500 hover:bg-white/10 hover:text-white">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {open.render()}
        </div>
      )}
    </div>
  );
}
