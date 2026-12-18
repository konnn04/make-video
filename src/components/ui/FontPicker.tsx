'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, HardDrive, Search } from 'lucide-react';
import { canListLocalFonts, CURATED_FONTS, listLocalFonts, resolveFontFamily } from '@/lib/fonts';
import { cn } from '@/lib/utils';

interface FontPickerProps {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  /** Cho phép chọn "phông chung" (token) của template tự do. */
  allowToken?: boolean;
}

/** Ô chọn phông có tìm kiếm (gõ để lọc, ↑↓ Enter), xem trước từng phông; có thể nạp phông cài trên máy. */
export function FontPicker({ value, onChange, className, allowToken }: FontPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [local, setLocal] = useState<string[]>([]);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const options = useMemo(() => {
    const seen = new Set<string>();
    const out: { value: string; label: string; group: string }[] = [];
    if (allowToken) out.push({ value: '@font', label: 'Phông chung của dự án', group: 'Chung' });
    for (const f of CURATED_FONTS) {
      seen.add(f.value);
      out.push({ value: f.value, label: f.label, group: 'Có sẵn' });
    }
    for (const name of local) if (!seen.has(name)) out.push({ value: name, label: name, group: 'Trên máy' });
    return out;
  }, [local, allowToken]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? options.filter((o) => o.label.toLowerCase().includes(q) || o.value.toLowerCase().includes(q)) : options;
  }, [options, query]);

  useEffect(() => {
    if (!open) return;
    const onDown = (ev: PointerEvent) => {
      if (!rootRef.current?.contains(ev.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, [open]);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const choose = (v: string) => {
    onChange(v);
    setOpen(false);
    setQuery('');
  };
  const current = options.find((o) => o.value === value)?.label ?? value;

  return (
    <div ref={rootRef} className={cn('relative', className)}>
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          setActive(Math.max(0, filtered.findIndex((o) => o.value === value)));
        }}
        className="flex h-8 w-full cursor-pointer items-center justify-between gap-2 rounded-md border border-white/10 bg-[#0B0D12] px-2 text-xs text-slate-100 hover:border-white/25"
        style={{ fontFamily: value === '@font' ? undefined : resolveFontFamily(value) }}
      >
        <span className="truncate">{current}</span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500" />
      </button>

      {open && (
        <div className="absolute z-50 mt-1 w-full min-w-56 rounded-md border border-white/12 bg-[#171B26] p-1 shadow-2xl shadow-black/60">
          <div className="relative mb-1">
            <Search className="pointer-events-none absolute top-2 left-2 h-3.5 w-3.5 text-slate-500" />
            <input
              autoFocus
              value={query}
              placeholder="Gõ để tìm phông…"
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(0);
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setActive((i) => Math.min(filtered.length - 1, i + 1));
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setActive((i) => Math.max(0, i - 1));
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  const o = filtered[active];
                  if (o) choose(o.value);
                  else if (query.trim()) choose(query.trim());
                } else if (e.key === 'Escape') {
                  e.stopPropagation();
                  setOpen(false);
                }
              }}
              className="h-7 w-full rounded border border-white/10 bg-[#0B0D12] pr-2 pl-7 text-xs text-slate-100 outline-none focus:border-blue-500"
            />
          </div>
          <div ref={listRef} className="max-h-56 overflow-y-auto">
            {filtered.map((o, i) => (
              <button
                key={`${o.group}:${o.value}`}
                type="button"
                data-i={i}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(o.value)}
                style={{ fontFamily: o.value === '@font' ? undefined : resolveFontFamily(o.value) }}
                className={cn(
                  'flex w-full cursor-pointer items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-[13px] text-slate-100',
                  i === active && 'bg-blue-600/30',
                  o.value === value && 'text-blue-300',
                )}
              >
                <span className="truncate">{o.label}</span>
                <span className="shrink-0 font-sans text-[9px] text-slate-500">{o.group}</span>
              </button>
            ))}
            {filtered.length === 0 && (
              <button
                type="button"
                onClick={() => query.trim() && choose(query.trim())}
                className="w-full cursor-pointer rounded px-2 py-2 text-left text-xs text-slate-400 hover:bg-white/5"
              >
                Dùng tên “{query.trim()}” (nếu máy có phông này)
              </button>
            )}
          </div>
          {canListLocalFonts() && local.length === 0 && (
            <button
              type="button"
              onClick={() => void listLocalFonts().then(setLocal)}
              className="mt-1 flex w-full cursor-pointer items-center gap-1.5 rounded border-t border-white/10 px-2 py-1.5 text-[11px] text-slate-400 hover:text-white"
            >
              <HardDrive className="h-3 w-3" />
              Nạp phông cài trên máy…
            </button>
          )}
        </div>
      )}
    </div>
  );
}
