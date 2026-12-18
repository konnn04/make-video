'use client';

import { cn } from '@/lib/utils';

interface ColorFieldProps {
  value: string;
  onChange: (value: string) => void;
  /** Màu gợi ý (bảng màu của dự án). */
  palette?: string[];
  /** Token màu chung, vd. { '@text': 'Chữ' } — hiện thành nút chọn nhanh. */
  tokens?: Record<string, string>;
  className?: string;
}

const HEX = /^#[0-9a-fA-F]{6}$/;

/** Chọn màu: ô màu + nhập hex + bảng màu dự án + (tuỳ chọn) màu chung. */
export function ColorField({ value, onChange, palette = [], tokens, className }: ColorFieldProps) {
  const isToken = value.startsWith('@');
  const hex = HEX.test(value) ? value : '#FFFFFF';
  const uniq = [...new Set(palette.map((c) => c.toUpperCase()))].filter((c) => HEX.test(c)).slice(0, 10);
  return (
    <div className={cn('space-y-1.5', className)}>
      <div className="flex items-center gap-1.5">
        <input
          type="color"
          value={hex}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          className="h-7 w-9 shrink-0 cursor-pointer rounded border border-white/15 bg-transparent p-0.5"
        />
        <input
          type="text"
          value={isToken ? (tokens?.[value] ?? value) : value}
          readOnly={isToken}
          spellCheck={false}
          onChange={(e) => {
            const v = e.target.value.trim();
            onChange(v.startsWith('#') ? v : `#${v}`);
          }}
          className="h-7 min-w-0 flex-1 rounded border border-white/10 bg-[#0B0D12] px-2 font-mono text-[11px] uppercase text-slate-100 focus:border-blue-500 focus:outline-none"
        />
      </div>
      {(uniq.length > 0 || tokens) && (
        <div className="flex flex-wrap items-center gap-1">
          {tokens &&
            Object.entries(tokens).map(([tok, label]) => (
              <button
                key={tok}
                type="button"
                title={`Màu chung: ${label}`}
                onClick={() => onChange(tok)}
                className={cn(
                  'cursor-pointer rounded border px-1.5 py-0.5 text-[10px]',
                  value === tok ? 'border-blue-400 bg-blue-600/25 text-blue-200' : 'border-white/10 text-slate-400 hover:text-white',
                )}
              >
                {label}
              </button>
            ))}
          {uniq.map((c) => (
            <button
              key={c}
              type="button"
              title={c}
              aria-label={c}
              onClick={() => onChange(c)}
              style={{ background: c }}
              className={cn('h-4 w-4 cursor-pointer rounded-sm border', c === value.toUpperCase() ? 'border-white' : 'border-white/20')}
            />
          ))}
        </div>
      )}
    </div>
  );
}
