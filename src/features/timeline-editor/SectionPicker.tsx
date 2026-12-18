'use client';

import { useMemo, useState } from 'react';
import { AlertTriangle, BookmarkMinus, Box, FolderInput, Info, Search, Trash2, X } from 'lucide-react';
import { loadLibrary, removeFromLibrary, type LibraryItem } from '@/lib/sectionLibrary';
import { cn } from '@/lib/utils';
import { useProjectStore } from '@/store/projectStore';
import { useUiStore } from '@/store/uiStore';
import { describeSection } from '@/templates/sectionInfo';
import { listAddableSections } from '@/templates/mix';
import { TEMPLATE_REGISTRY } from '@/templates/registry';

type Filter = 'all' | 'library' | string;

const sevCls = { conflict: 'text-red-300', warn: 'text-amber-300', info: 'text-sky-300' } as const;
const sevDot = { conflict: 'bg-red-500', warn: 'bg-amber-400', info: 'bg-sky-400' } as const;

interface Props {
  onClose: () => void;
  onImportFile: () => void;
}

type Hover =
  | { kind: 'section'; templateId: string; typeId: string }
  | { kind: 'library'; id: string }
  | { kind: 'template'; id: string }
  | null;

/**
 * Bảng quản lý mọi thứ có thể thêm vào dự án: lọc theo mẫu, tìm kiếm, thư viện cá nhân.
 * Rê chuột vào một mục → khung bên phải nêu điều kiện dùng và các xung đột nếu chèn ngay vị trí đang chọn.
 */
export function SectionPicker({ onClose, onImportFile }: Props) {
  const project = useProjectStore((s) => s.project);
  const addSection = useProjectStore((s) => s.addSection);
  const appendTemplate = useProjectStore((s) => s.appendTemplate);
  const insertSections = useProjectStore((s) => s.insertSections);
  const selectedId = useUiStore((s) => s.selectedSectionId);
  const selectSection = useUiStore((s) => s.selectSection);
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [hover, setHover] = useState<Hover>(null);
  const [library, setLibrary] = useState<LibraryItem[]>(() => loadLibrary());

  const after = selectedId ?? project.sections[project.sections.length - 1]?.id ?? null;
  const afterLabel = project.sections.find((s) => s.id === after)?.label ?? null;
  const groups = useMemo(() => listAddableSections(), []);
  const q = query.trim().toLowerCase();

  const rows = useMemo(
    () =>
      groups.flatMap(({ template, items }) =>
        items
          .filter(() => filter === 'all' || filter === template.id)
          .filter(({ def, typeId }) => !q || `${def.label} ${template.name} ${typeId}`.toLowerCase().includes(q))
          .map(({ typeId, def }) => ({ template, typeId, def, info: describeSection(project, template.id, typeId, after) })),
      ),
    [groups, filter, q, project, after],
  );
  const libRows = library.filter((l) => !q || l.name.toLowerCase().includes(q));

  const detail = (() => {
    if (!hover) return null;
    if (hover.kind === 'section') {
      const tpl = TEMPLATE_REGISTRY.find((t) => t.id === hover.templateId)!;
      const def = tpl.sectionTypes[hover.typeId]!;
      return { title: def.label, sub: tpl.name, desc: tpl.description, info: describeSection(project, hover.templateId, hover.typeId, after), list: null as string[] | null };
    }
    if (hover.kind === 'template') {
      const tpl = TEMPLATE_REGISTRY.find((t) => t.id === hover.id)!;
      return {
        title: `Cả mẫu “${tpl.name}”`,
        sub: tpl.category,
        desc: tpl.description,
        info: null,
        list: Object.values(tpl.sectionTypes).map((d) => d.label),
      };
    }
    const item = library.find((l) => l.id === hover.id);
    if (!item) return null;
    return {
      title: item.name,
      sub: `Thư viện · từ “${item.fromProject}”`,
      desc: `${item.sections.length} section liên tiếp, giữ nguyên tham số và liên kết. Ảnh dùng chung thư viện media.`,
      info: null,
      list: item.sections.map((s) => s.label || s.typeId),
    };
  })();

  const add = (templateId: string, typeId: string) => {
    const id = addSection(typeId, { templateId, afterSectionId: after });
    if (id) selectSection(id);
  };

  return (
    <div className="absolute bottom-full left-2 z-40 mb-1 flex h-[min(480px,calc(100vh-140px))] w-[780px] max-w-[calc(100vw-16px)] flex-col overflow-hidden rounded-md border border-white/12 bg-[#171B26] shadow-2xl shadow-black/60">
      <div className="flex items-center gap-2 border-b border-white/10 px-3 py-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-2 left-2 h-3.5 w-3.5 text-slate-500" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && onClose()}
            placeholder="Tìm section, mẫu…"
            className="h-7 w-full rounded border border-white/10 bg-[#0B0D12] pr-2 pl-7 text-xs text-slate-100 outline-none focus:border-blue-500"
          />
        </div>
        <span className="hidden text-[10px] text-slate-500 sm:inline">
          Chèn sau: <b className="text-slate-300">{afterLabel ?? (after ? 'section đang chọn' : 'đầu timeline')}</b>
        </span>
        <button type="button" aria-label="Đóng" onClick={onClose} className="cursor-pointer rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex min-h-0 flex-1">
        {/* bộ lọc */}
        <nav className="w-40 shrink-0 space-y-0.5 overflow-y-auto border-r border-white/10 p-1.5 text-xs">
          {[
            { id: 'all', label: 'Tất cả', count: groups.reduce((n, g) => n + g.items.length, 0) },
            ...groups.map((g) => ({ id: g.template.id, label: g.template.name, count: g.items.length, d3: (g.template.renderBackend ?? g.template.backend) === 'three' })),
            { id: 'library', label: 'Thư viện của tôi', count: library.length },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={cn('flex w-full cursor-pointer items-center justify-between gap-1 rounded px-2 py-1.5 text-left', filter === f.id ? 'bg-blue-600/30 text-white' : 'text-slate-300 hover:bg-white/5')}
            >
              <span className="truncate">{f.label}</span>
              <span className="flex shrink-0 items-center gap-1 text-[10px] text-slate-500">
                {'d3' in f && f.d3 && <Box className="h-3 w-3" />}
                {f.count}
              </span>
            </button>
          ))}
          <button type="button" onClick={onImportFile} className="mt-2 flex w-full cursor-pointer items-center gap-1.5 rounded border-t border-white/10 px-2 py-1.5 pt-2 text-left text-[11px] text-slate-400 hover:text-white">
            <FolderInput className="h-3.5 w-3.5" />
            Nhập từ dự án .json…
          </button>
        </nav>

        {/* danh sách */}
        <div className="min-w-0 flex-1 overflow-y-auto p-2" onMouseLeave={() => setHover(null)}>
          {filter !== 'library' && (
            <>
              {filter !== 'all' && (
                <button
                  type="button"
                  onMouseEnter={() => setHover({ kind: 'template', id: filter })}
                  onClick={() => appendTemplate(filter)}
                  className="mb-2 w-full cursor-pointer rounded border border-dashed border-blue-500/40 px-2 py-1.5 text-left text-[11px] text-blue-300 hover:bg-blue-600/15"
                >
                  + Thêm cả mẫu vào cuối timeline
                </button>
              )}
              <div className="grid grid-cols-2 gap-1.5">
                {rows.map(({ template, typeId, def, info }) => (
                  <button
                    key={`${template.id}:${typeId}`}
                    type="button"
                    disabled={info.blocked}
                    onMouseEnter={() => setHover({ kind: 'section', templateId: template.id, typeId })}
                    onFocus={() => setHover({ kind: 'section', templateId: template.id, typeId })}
                    onClick={() => add(template.id, typeId)}
                    className={cn(
                      'relative flex cursor-pointer flex-col items-start gap-0.5 rounded-md border px-2.5 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-40',
                      hover?.kind === 'section' && hover.templateId === template.id && hover.typeId === typeId ? 'border-blue-400 bg-blue-600/15' : 'border-white/10 bg-[#1B2130] hover:border-white/25',
                    )}
                  >
                    {info.worst && <span className={cn('absolute top-2 right-2 h-2 w-2 rounded-full', sevDot[info.worst])} />}
                    <span className="w-full truncate pr-3 text-xs font-medium text-slate-100">{def.label}</span>
                    <span className="flex w-full items-center gap-1.5 text-[10px] text-slate-500">
                      <span className="truncate">{template.name}</span>
                      {info.is3d && <Box className="h-3 w-3 shrink-0" />}
                      <span className="ml-auto shrink-0 font-mono">{def.defaultDuration}s</span>
                    </span>
                  </button>
                ))}
              </div>
              {rows.length === 0 && <p className="py-8 text-center text-xs text-slate-500">Không có mục phù hợp.</p>}
            </>
          )}

          {(filter === 'library' || (filter === 'all' && q)) && (
            <div className={cn('space-y-1.5', filter === 'all' && 'mt-3')}>
              {filter === 'all' && libRows.length > 0 && <h4 className="text-[10px] font-semibold text-slate-500 uppercase">Thư viện của tôi</h4>}
              {libRows.map((item) => (
                <div
                  key={item.id}
                  onMouseEnter={() => setHover({ kind: 'library', id: item.id })}
                  className={cn('flex items-center gap-2 rounded-md border px-2.5 py-2', hover?.kind === 'library' && hover.id === item.id ? 'border-blue-400 bg-blue-600/15' : 'border-white/10 bg-[#1B2130]')}
                >
                  <button
                    type="button"
                    onClick={() => {
                      const ids = insertSections(item.sections, item.assets, after);
                      if (ids[0]) selectSection(ids[0]);
                    }}
                    className="min-w-0 flex-1 cursor-pointer text-left"
                  >
                    <span className="block truncate text-xs font-medium text-slate-100">{item.name}</span>
                    <span className="block truncate text-[10px] text-slate-500">{item.sections.length} section · {item.fromProject}</span>
                  </button>
                  <button
                    type="button"
                    title="Xoá khỏi thư viện"
                    aria-label="Xoá khỏi thư viện"
                    onClick={() => {
                      removeFromLibrary(item.id);
                      setLibrary(loadLibrary());
                    }}
                    className="cursor-pointer rounded p-1 text-slate-500 hover:bg-red-500/20 hover:text-red-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              {libRows.length === 0 && (
                <p className="flex flex-col items-center gap-1 py-8 text-center text-xs text-slate-500">
                  <BookmarkMinus className="h-5 w-5" />
                  Chưa có gì. Chuột phải một section trên timeline → “Lưu vào thư viện”.
                </p>
              )}
            </div>
          )}
        </div>

        {/* điều kiện dùng */}
        <aside className="hidden w-60 shrink-0 space-y-2 overflow-y-auto border-l border-white/10 bg-[#141926] p-3 md:block">
          {detail ? (
            <>
              <div>
                <h3 className="text-xs font-semibold text-slate-100">{detail.title}</h3>
                <p className="text-[10px] text-slate-500">{detail.sub}</p>
              </div>
              <p className="text-[11px] leading-snug text-slate-400">{detail.desc}</p>
              {detail.list && (
                <ul className="space-y-0.5 text-[11px] text-slate-300">
                  {detail.list.map((l, i) => (
                    <li key={i} className="truncate">• {l}</li>
                  ))}
                </ul>
              )}
              {detail.info && (
                <>
                  <h4 className="pt-1 text-[10px] font-semibold tracking-wide text-slate-500 uppercase">Điều kiện dùng</h4>
                  <ul className="space-y-1 text-[11px] text-slate-300">
                    {detail.info.facts.map((f) => (
                      <li key={f} className="flex gap-1.5">
                        <Info className="mt-0.5 h-3 w-3 shrink-0 text-slate-500" />
                        {f}
                      </li>
                    ))}
                  </ul>
                  {detail.info.issues.length > 0 && (
                    <>
                      <h4 className="pt-1 text-[10px] font-semibold tracking-wide text-slate-500 uppercase">Nếu chèn ở đây</h4>
                      <ul className="space-y-1 text-[11px]">
                        {detail.info.issues.map((i) => (
                          <li key={i.message} className={cn('flex gap-1.5', sevCls[i.severity])}>
                            <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                            {i.message}
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                  {detail.info.issues.length === 0 && <p className="text-[11px] text-emerald-300">Không có xung đột ở vị trí này.</p>}
                </>
              )}
            </>
          ) : (
            <p className="pt-6 text-center text-[11px] text-slate-500">Rê chuột vào một mục để xem điều kiện dùng và xung đột nếu chèn.</p>
          )}
        </aside>
      </div>
    </div>
  );
}
