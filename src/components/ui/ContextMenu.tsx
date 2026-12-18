'use client';

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';

export type MenuEntry =
  | {
      kind?: 'item';
      label: string;
      icon?: ReactNode;
      hint?: string;
      danger?: boolean;
      disabled?: boolean;
      checked?: boolean;
      onSelect: () => void;
    }
  | { kind: 'separator' }
  | { kind: 'title'; label: string };

interface ContextMenuProps {
  x: number;
  y: number;
  entries: MenuEntry[];
  onClose: () => void;
}

/** Menu chuột phải gọn, tự giữ trong khung nhìn, đóng khi nhấp ra ngoài / Esc / cuộn. */
export function ContextMenu({ x, y, entries, onClose }: ContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPos({
      x: Math.max(4, Math.min(x, window.innerWidth - r.width - 4)),
      y: Math.max(4, Math.min(y, window.innerHeight - r.height - 4)),
    });
  }, [x, y, entries.length]);

  useEffect(() => {
    const close = (ev: Event) => {
      if (ev instanceof KeyboardEvent && ev.key !== 'Escape') return;
      if (ev instanceof PointerEvent && ref.current?.contains(ev.target as Node)) return;
      onClose();
    };
    window.addEventListener('pointerdown', close, true);
    window.addEventListener('keydown', close, true);
    window.addEventListener('wheel', close, { passive: true, capture: true });
    window.addEventListener('blur', close);
    return () => {
      window.removeEventListener('pointerdown', close, true);
      window.removeEventListener('keydown', close, true);
      window.removeEventListener('wheel', close, true);
      window.removeEventListener('blur', close);
    };
  }, [onClose]);

  return createPortal(
    <div
      ref={ref}
      role="menu"
      onContextMenu={(ev) => ev.preventDefault()}
      style={{ left: pos.x, top: pos.y }}
      className="fixed z-[100] min-w-44 max-w-64 rounded-md border border-white/12 bg-[#171B26] p-1 text-xs shadow-2xl shadow-black/60"
    >
      {entries.map((entry, i) => {
        if (entry.kind === 'separator') {
          return <div key={i} className="my-1 h-px bg-white/10" />;
        }
        if (entry.kind === 'title') {
          return (
            <div key={i} className="px-2 pt-1 pb-0.5 text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
              {entry.label}
            </div>
          );
        }
        return (
          <button
            key={i}
            type="button"
            role="menuitem"
            disabled={entry.disabled}
            onClick={() => {
              entry.onSelect();
              onClose();
            }}
            className={cn(
              'flex w-full cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-left transition-colors',
              entry.danger ? 'text-red-300 hover:bg-red-500/20' : 'text-slate-200 hover:bg-blue-600/30',
              entry.disabled && 'pointer-events-none opacity-35',
            )}
          >
            <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center text-slate-400">
              {entry.checked ? '✓' : entry.icon}
            </span>
            <span className="min-w-0 flex-1 truncate">{entry.label}</span>
            {entry.hint && <span className="font-mono text-[10px] text-slate-500">{entry.hint}</span>}
          </button>
        );
      })}
    </div>,
    document.body,
  );
}

export interface MenuState {
  x: number;
  y: number;
  entries: MenuEntry[];
}

/** Hook tiện dụng: `const { menu, open, close } = useContextMenu()`. */
export function useContextMenu() {
  const [menu, setMenu] = useState<MenuState | null>(null);
  return {
    menu,
    open: (ev: { clientX: number; clientY: number; preventDefault: () => void }, entries: MenuEntry[]) => {
      ev.preventDefault();
      setMenu({ x: ev.clientX, y: ev.clientY, entries });
    },
    close: () => setMenu(null),
  };
}
