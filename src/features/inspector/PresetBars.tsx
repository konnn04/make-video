'use client';

import { useState } from 'react';
import { BookmarkPlus, Palette } from 'lucide-react';
import { ContextMenu, useContextMenu, type MenuEntry } from '@/components/ui/ContextMenu';
import { extractSchemaFields } from '@/engine/schema/fieldMeta';
import type { Project, SectionInstance, SectionTypeDefinition } from '@/engine/types';
import {
  captureKit,
  loadKits,
  loadSectionPresets,
  removeKit,
  removeSectionPreset,
  saveKit,
  saveSectionPreset,
  type BrandKit,
} from '@/lib/brandKit';
import { useProjectStore } from '@/store/projectStore';
import { useUiStore } from '@/store/uiStore';

const notify = (message: string, kind: 'info' | 'error' = 'info') => useUiStore.getState().setStatusBanner({ kind, message });

/** Bộ nhận diện (màu + phông) dùng chung mọi dự án: lưu, áp cho tham số chung / cả section. */
export function BrandKitBar({ project }: { project: Project }) {
  const apply = useProjectStore((s) => s.applyBrandKit);
  const { menu, open, close } = useContextMenu();
  const [kits, setKits] = useState<BrandKit[]>(() => loadKits());

  const save = () => {
    const name = window.prompt('Tên bộ nhận diện', `Bộ ${kits.length + 1}`);
    if (!name) return;
    saveKit(captureKit(project, name.trim()));
    setKits(loadKits());
  };

  return (
    <div className="space-y-1.5 rounded-md border border-white/10 bg-[#171B26] p-2">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1 text-[11px] font-semibold text-slate-300">
          <Palette className="h-3.5 w-3.5" />
          Bộ màu / phông dùng chung
        </span>
        <button type="button" onClick={save} title="Lưu màu + phông hiện tại thành bộ dùng lại cho mọi dự án" className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-blue-400 hover:text-blue-300">
          <BookmarkPlus className="h-3 w-3" />
          Lưu
        </button>
      </div>
      {kits.length === 0 ? (
        <p className="text-[10px] text-slate-500">Chưa có bộ nào. Chỉnh màu/phông chung rồi bấm “Lưu”.</p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {kits.map((k) => (
            <button
              key={k.id}
              type="button"
              title={`${k.name} — ${k.font}`}
              onClick={(ev) => {
                const entries: MenuEntry[] = [
                  { kind: 'title', label: k.name },
                  { label: 'Áp cho tham số chung', onSelect: () => apply(k, false) },
                  { label: 'Áp cho cả từng section', onSelect: () => apply(k, true) },
                  { kind: 'separator' },
                  {
                    label: 'Xoá bộ này',
                    danger: true,
                    onSelect: () => {
                      removeKit(k.id);
                      setKits(loadKits());
                    },
                  },
                ];
                const r = ev.currentTarget.getBoundingClientRect();
                open({ clientX: r.left, clientY: r.bottom + 2, preventDefault: () => ev.preventDefault() }, entries);
              }}
              className="flex cursor-pointer items-center gap-1.5 rounded border border-white/10 bg-[#0B0D12] px-1.5 py-1 text-[10px] text-slate-300 hover:border-white/30"
            >
              <span className="flex">
                {[k.bg, k.text, k.accent, k.accent2].map((c, i) => (
                  <span key={i} style={{ background: c }} className="-ml-1 h-3 w-3 rounded-full border border-black/50 first:ml-0" />
                ))}
              </span>
              <span className="max-w-16 truncate">{k.name}</span>
            </button>
          ))}
        </div>
      )}
      {menu && <ContextMenu x={menu.x} y={menu.y} entries={menu.entries} onClose={close} />}
    </div>
  );
}

/** Preset tham số cho từng loại section (lưu vĩnh viễn) + nút áp kiểu hiện tại cho mọi section cùng loại. */
export function SectionPresetBar({
  section,
  def,
  templateId,
}: {
  section: SectionInstance;
  def: SectionTypeDefinition;
  templateId: string;
}) {
  const applyParams = useProjectStore((s) => s.applyParamsToSections);
  const sections = useProjectStore((s) => s.project.sections);
  const selectedIds = useUiStore((s) => s.selectedSectionIds);
  const { menu, open, close } = useContextMenu();

  const sameType = sections.filter((s) => s.typeId === section.typeId && (s.templateId ?? '') === (section.templateId ?? ''));
  const hidden = new Set(extractSchemaFields(def.schema).filter((f) => f.meta.control === 'hidden').map((f) => f.key));
  const styleOnly = () => Object.fromEntries(Object.entries(section.params).filter(([k]) => !hidden.has(k)));

  const show = (ev: React.MouseEvent) => {
    const presets = loadSectionPresets(templateId, section.typeId);
    const targets = selectedIds.length > 0 ? selectedIds : [section.id];
    const entries: MenuEntry[] = [
      {
        label: 'Lưu cấu hình section này thành preset…',
        icon: <BookmarkPlus className="h-3.5 w-3.5" />,
        onSelect: () => {
          const name = window.prompt('Tên preset', `${def.label} ${presets.length + 1}`);
          if (name) {
            saveSectionPreset(templateId, section.typeId, name.trim(), section.params);
            notify(`Đã lưu preset “${name.trim()}”.`);
          }
        },
      },
      {
        label: `Áp kiểu (màu, chữ, thông số) cho ${sameType.length - 1} section cùng loại`,
        disabled: sameType.length < 2,
        onSelect: () => {
          applyParams(sameType.map((s) => s.id).filter((id) => id !== section.id), styleOnly());
          notify(`Đã áp cho ${sameType.length - 1} section.`);
        },
      },
    ];
    if (presets.length > 0) {
      entries.push({ kind: 'separator' }, { kind: 'title', label: 'Áp preset cho section đang chọn' });
      for (const p of presets) entries.push({ label: p.name, onSelect: () => applyParams(targets, p.params) });
      entries.push({ kind: 'separator' }, { kind: 'title', label: 'Xoá preset' });
      for (const p of presets) entries.push({ label: p.name, danger: true, onSelect: () => removeSectionPreset(p.id) });
    }
    const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
    open({ clientX: r.left, clientY: r.bottom + 2, preventDefault: () => ev.preventDefault() }, entries);
  };

  return (
    <>
      <button type="button" onClick={show} title="Preset & áp kiểu cho nhiều section" className="inline-flex h-6 cursor-pointer items-center gap-1 rounded bg-white/5 px-1.5 text-[11px] text-slate-300 hover:bg-white/10">
        <BookmarkPlus className="h-3 w-3" />
        Preset
      </button>
      {menu && <ContextMenu x={menu.x} y={menu.y} entries={menu.entries} onClose={close} />}
    </>
  );
}
