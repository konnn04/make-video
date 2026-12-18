'use client';

import { useEffect, useRef } from 'react';
import type { ExtractedField } from '@/engine/schema/fieldMeta';
import { EASING_OPTIONS } from '@/lib/easing';
import { ColorField } from '@/components/ui/ColorField';
import { ContextMenu, useContextMenu, type MenuEntry } from '@/components/ui/ContextMenu';
import { FontPicker } from '@/components/ui/FontPicker';
import { CURATED_FONTS } from '@/lib/fonts';

export const COLOR_TOKENS: Record<string, string> = {
  '@bg': 'Nền',
  '@text': 'Chữ',
  '@accent': 'Nhấn',
  '@accent2': 'Phụ',
};

interface SchemaFieldControlProps {
  field: ExtractedField;
  value: unknown;
  onChange: (value: unknown) => void;
  /** Màu gợi ý (bảng màu của dự án). */
  palette?: string[];
  /** Mục thêm trong menu chuột phải (vd. áp cho mọi section cùng loại). */
  extraMenu?: MenuEntry[];
}

/**
 * Bọc mọi ô nhập: chuột phải = menu (về mặc định, áp cho section khác); giữ Shift/Ctrl/Alt + cuộn = chỉnh số
 * (Shift: 1 bước, Ctrl: 10 bước, Alt: 0.1 bước). Cuộn thường vẫn cuộn bảng.
 */
export function SchemaFieldControl(props: SchemaFieldControlProps) {
  const { field, value, onChange } = props;
  const ref = useRef<HTMLDivElement>(null);
  const live = useRef({ field, value, onChange });
  useEffect(() => {
    live.current = { field, value, onChange };
  });
  const { menu, open, close } = useContextMenu();
  const numeric = field.meta.control === 'slider' || field.meta.control === 'number';

  useEffect(() => {
    const el = ref.current;
    if (!el || !numeric) return;
    const onWheel = (ev: WheelEvent) => {
      if (!ev.shiftKey && !ev.ctrlKey && !ev.altKey) return;
      ev.preventDefault();
      const { field: fd, value: v, onChange: change } = live.current;
      const step = fd.meta.step ?? 1;
      const mult = ev.ctrlKey ? 10 : ev.altKey ? 0.1 : 1;
      const cur = Number(v !== undefined ? v : fd.defaultValue ?? 0) || 0;
      let next = cur + (ev.deltaY < 0 ? 1 : -1) * step * mult;
      if (fd.meta.min !== undefined) next = Math.max(fd.meta.min, next);
      if (fd.meta.max !== undefined) next = Math.min(fd.meta.max, next);
      change(Math.round(next * 1e4) / 1e4);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [numeric]);

  return (
    <div
      ref={ref}
      onContextMenu={(ev) => {
        const t = ev.target as HTMLElement;
        if (t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && (t as HTMLInputElement).type === 'text')) return;
        const entries: MenuEntry[] = [
          {
            label: 'Về mặc định',
            disabled: field.defaultValue === undefined,
            onSelect: () => onChange(field.defaultValue),
          },
          ...(props.extraMenu ?? []),
        ];
        open(ev, entries);
      }}
    >
      <FieldBody {...props} />
      {menu && <ContextMenu x={menu.x} y={menu.y} entries={menu.entries} onClose={close} />}
    </div>
  );
}

function FieldBody({ field, value, onChange, palette }: SchemaFieldControlProps) {
  const { meta, key, defaultValue } = field;
  const resolvedValue = value !== undefined ? value : defaultValue;
  const inputId = `field-${key}`;

  if (meta.control === 'toggle') {
    const checked = Boolean(resolvedValue);
    return (
      <div className="flex items-center justify-between gap-3 py-1">
        <label htmlFor={inputId} className="text-xs text-slate-300">
          {meta.label}
        </label>
        <input
          id={inputId}
          type="checkbox"
          checked={checked}
          onChange={(ev) => onChange(ev.target.checked)}
          className="h-4 w-4 cursor-pointer accent-blue-600 rounded"
        />
      </div>
    );
  }

  if (meta.control === 'hidden') return null;

  if (meta.control === 'color') {
    const hex = typeof resolvedValue === 'string' ? resolvedValue : '#3B82F6';
    return (
      <div className="flex flex-col gap-1">
        <label htmlFor={inputId} className="text-xs text-slate-300">
          {meta.label}
        </label>
        <ColorField value={hex} onChange={onChange} palette={palette} tokens={meta.tokens ? COLOR_TOKENS : undefined} />
      </div>
    );
  }

  if (meta.control === 'slider') {
    const num = Number(resolvedValue ?? meta.min ?? 0);
    return (
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between text-xs">
          <label htmlFor={inputId} className="text-slate-300">
            {meta.label}
          </label>
          <span className="font-mono text-[11px] tabular-nums text-slate-400">
            {Number.isFinite(num) ? num : 0}
            {meta.unit ? ` ${meta.unit}` : ''}
          </span>
        </div>
        <input
          id={inputId}
          type="range"
          min={meta.min ?? 0}
          max={meta.max ?? 100}
          step={meta.step ?? 1}
          value={Number.isFinite(num) ? num : 0}
          onChange={(ev) => onChange(Number(ev.target.value))}
          className="h-1.5 w-full cursor-pointer accent-blue-500"
        />
      </div>
    );
  }

  if (meta.control === 'number') {
    const num = Number(resolvedValue ?? 0);
    return (
      <div className="flex flex-col gap-1">
        <label htmlFor={inputId} className="text-xs text-slate-300">
          {meta.label}
        </label>
        <input
          id={inputId}
          type="number"
          min={meta.min}
          max={meta.max}
          step={meta.step ?? 1}
          value={Number.isFinite(num) ? num : 0}
          onChange={(ev) => onChange(Number(ev.target.value))}
          className="h-8 w-full rounded-md border border-white/10 bg-[#0B0D12] px-2.5 font-mono text-xs tabular-nums text-slate-100 focus:border-blue-500 focus:outline-none"
        />
      </div>
    );
  }

  if (meta.control === 'textarea') {
    return (
      <div className="flex flex-col gap-1">
        <label htmlFor={inputId} className="text-xs text-slate-300">
          {meta.label}
        </label>
        <textarea
          id={inputId}
          rows={3}
          value={String(resolvedValue ?? '')}
          placeholder={meta.placeholder}
          onChange={(ev) => onChange(ev.target.value)}
          className="w-full rounded-md border border-white/10 bg-[#0B0D12] px-2.5 py-1.5 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
        />
      </div>
    );
  }

  if (meta.control === 'font') {
    return (
      <div className="flex flex-col gap-1">
        <span className="text-xs text-slate-300">{meta.label}</span>
        <FontPicker value={String(resolvedValue ?? CURATED_FONTS[0]!.value)} onChange={onChange} />
      </div>
    );
  }

  if (meta.control === 'easing') {
    const opts = meta.options ?? EASING_OPTIONS;
    return (
      <div className="flex flex-col gap-1">
        <label htmlFor={inputId} className="text-xs text-slate-300">
          {meta.label}
        </label>
        <select
          id={inputId}
          value={String(resolvedValue ?? 'easeInOutCubic')}
          onChange={(ev) => onChange(ev.target.value)}
          className="h-8 w-full rounded-md border border-white/10 bg-[#0B0D12] px-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
        >
          {opts.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
    );
  }

  if (meta.control === 'select') {
    const opts = meta.options ?? [];
    return (
      <div className="flex flex-col gap-1">
        <label htmlFor={inputId} className="text-xs text-slate-300">
          {meta.label}
        </label>
        <select
          id={inputId}
          value={String(resolvedValue ?? opts[0]?.value ?? '')}
          onChange={(ev) => onChange(ev.target.value)}
          className="h-8 w-full rounded-md border border-white/10 bg-[#0B0D12] px-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
        >
          {opts.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={inputId} className="text-xs text-slate-300">
        {meta.label}
      </label>
      <input
        id={inputId}
        type="text"
        value={String(resolvedValue ?? '')}
        placeholder={meta.placeholder}
        onChange={(ev) => onChange(ev.target.value)}
        className="h-8 w-full rounded-md border border-white/10 bg-[#0B0D12] px-2.5 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
      />
    </div>
  );
}
