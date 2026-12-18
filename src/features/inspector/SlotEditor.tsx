'use client';

import type { DragEvent } from 'react';
import { ImagePlus, X } from 'lucide-react';
import type { Project, SectionInstance, SlotDefinition } from '@/engine/types';
import { useProjectStore } from '@/store/projectStore';
import { useUiStore } from '@/store/uiStore';

interface Props {
  project: Project;
  section: SectionInstance;
  slot: SlotDefinition;
}

const inputCls =
  'h-7 w-full rounded border border-white/10 bg-[#0B0D12] px-2 font-mono text-[11px] tabular-nums text-slate-100';

/** Gán media cho 1 slot: thả ảnh vào, hoặc chọn từ thư viện; video có Trim / Tốc độ / Khi hết. */
export function SlotEditor({ project, section, slot }: Props) {
  const assignSlot = useProjectStore((s) => s.assignSlot);
  const updateSlotVideoOptions = useProjectStore((s) => s.updateSlotVideoOptions);
  const activeSlotTarget = useUiStore((s) => s.activeSlotTarget);
  const setActiveSlotTarget = useUiStore((s) => s.setActiveSlotTarget);

  const assignedId = section.slots[slot.id] ?? null;
  const asset = assignedId ? project.assets[assignedId] : undefined;
  const targeted = activeSlotTarget?.sectionId === section.id && activeSlotTarget.slotId === slot.id;
  const linked = Boolean(section.link?.media);

  const onDrop = (ev: DragEvent<HTMLDivElement>) => {
    ev.preventDefault();
    const id = ev.dataTransfer.getData('text/templatestudio-asset');
    const a = id ? project.assets[id] : undefined;
    if (a && slot.accepts.includes(a.kind)) assignSlot(section.id, slot.id, id);
  };
  const vo = section.slotVideoOptions?.[slot.id];
  const base = section.videoOptions;

  return (
    <div
      onDragOver={(ev) => ev.preventDefault()}
      onDrop={onDrop}
      className={`rounded-md border p-2 transition-colors ${targeted ? 'border-blue-500 bg-blue-500/10' : 'border-white/10 bg-[#171B26]'}`}
    >
      <div className="flex items-center justify-between text-[11px] text-slate-300">
        <span className="font-medium">{slot.label}</span>
        <span className="text-slate-500">{slot.accepts.join(' / ')}</span>
      </div>
      {linked && <p className="mt-1 text-[10px] text-sky-300">Đang lấy media từ section liên kết.</p>}

      {asset ? (
        <>
          <div className="mt-1.5 flex items-center gap-2 rounded bg-[#0B0D12] p-1.5">
            {asset.thumbnailDataUrl && (
              <img src={asset.thumbnailDataUrl} alt={asset.name} className="h-9 w-14 shrink-0 rounded object-cover" />
            )}
            <span className="min-w-0 flex-1 truncate text-[11px] text-slate-200">{asset.name}</span>
            <button
              type="button"
              title="Gỡ media"
              aria-label="Gỡ media"
              onClick={() => assignSlot(section.id, slot.id, null)}
              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {asset.kind === 'video' && (
            <div className="mt-1.5 grid grid-cols-3 gap-1.5 border-t border-white/[0.06] pt-1.5">
              <label className="flex flex-col gap-0.5 text-[10px] text-slate-400">
                Trim (s)
                <input
                  type="number"
                  min={0}
                  step={0.1}
                  value={vo?.trimStart ?? base?.trimStart ?? 0}
                  onChange={(e) => updateSlotVideoOptions(section.id, slot.id, { trimStart: Math.max(0, Number(e.target.value)) })}
                  className={inputCls}
                />
              </label>
              <label className="flex flex-col gap-0.5 text-[10px] text-slate-400">
                Tốc độ
                <input
                  type="number"
                  min={0.5}
                  max={2}
                  step={0.1}
                  value={vo?.speed ?? base?.speed ?? 1}
                  onChange={(e) => updateSlotVideoOptions(section.id, slot.id, { speed: Math.min(2, Math.max(0.5, Number(e.target.value) || 1)) })}
                  className={inputCls}
                />
              </label>
              <label className="flex flex-col gap-0.5 text-[10px] text-slate-400">
                Khi hết
                <select
                  value={vo?.endBehavior ?? base?.endBehavior ?? 'loop'}
                  onChange={(e) => updateSlotVideoOptions(section.id, slot.id, { endBehavior: e.target.value as 'loop' | 'freeze' })}
                  className="h-7 rounded border border-white/10 bg-[#0B0D12] px-1 text-[11px] text-slate-100"
                >
                  <option value="loop">Loop</option>
                  <option value="freeze">Freeze</option>
                </select>
              </label>
            </div>
          )}
        </>
      ) : (
        <button
          type="button"
          onClick={() => setActiveSlotTarget(targeted ? null : { sectionId: section.id, slotId: slot.id })}
          className="mt-1.5 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded border border-dashed border-white/15 py-2 text-[11px] text-slate-400 hover:border-blue-500/60 hover:text-blue-300"
        >
          <ImagePlus className="h-3.5 w-3.5" />
          {targeted ? 'Chọn ảnh ở thư viện bên trái' : 'Thả ảnh vào / nhấp để chọn'}
        </button>
      )}
    </div>
  );
}
