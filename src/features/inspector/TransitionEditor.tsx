'use client';

import type { SectionInstance, TransitionDirection, TransitionType } from '@/engine/types';
import { EASING_OPTIONS, type EasingName } from '@/lib/easing';
import { useProjectStore } from '@/store/projectStore';

export const TRANSITION_OPTIONS: { value: TransitionType; label: string }[] = [
  { value: 'none', label: 'Không' },
  { value: 'cut', label: 'Cắt thẳng' },
  { value: 'crossfade', label: 'Crossfade' },
  { value: 'zoomPunch', label: 'Zoom Punch' },
  { value: 'sliceCutVertical', label: 'Slice Cut Dọc' },
  { value: 'sliceCutHorizontal', label: 'Slice Cut Ngang' },
  { value: 'blockGlitchCut', label: 'Block Glitch' },
  { value: 'blockWipeUp', label: 'Block Wipe Up' },
  { value: 'spinZoomWhip', label: 'Spin Zoom Whip' },
  { value: 'mirrorWhipVertical', label: 'Mirror Whip Dọc' },
  { value: 'mirrorWhipDiagonal', label: 'Mirror Whip Chéo' },
  { value: 'radialTileSpin', label: 'Radial Tile Spin' },
  { value: 'flashCut', label: 'Flash Cut' },
  { value: 'slideLeft', label: 'Trượt ngang' },
  { value: 'slideUp', label: 'Trượt lên' },
  { value: 'zoom', label: 'Zoom mượt' },
  { value: 'wipe', label: 'Wipe' },
  { value: 'blurDissolve', label: 'Blur Dissolve' },
  { value: 'glitch', label: 'Glitch RGB' },
  { value: 'shutterWipe', label: 'Shutter Wipe' },
  { value: 'split_pane_slide', label: 'Split Pane' },
  { value: 'cross_grid_slide', label: 'Cross Grid' },
  { value: 'horizontal_band_wipe', label: 'Band Wipe' },
];

const sel = 'h-7 w-full rounded border border-white/10 bg-[#0B0D12] px-1.5 text-[11px] text-slate-100';

export function TransitionEditor({ section }: { section: SectionInstance }) {
  const update = useProjectStore((s) => s.updateSectionTransition);
  const applyAll = useProjectStore((s) => s.applyTransitionToAll);
  const tr = section.transitionIn;
  const hasFx = tr.type !== 'none' && tr.type !== 'cut';
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-1.5 [&>*]:min-w-0">
        <select aria-label="Kiểu" value={tr.type} onChange={(e) => update(section.id, { type: e.target.value as TransitionType })} className={sel}>
          {TRANSITION_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <select aria-label="Easing" value={tr.easing} onChange={(e) => update(section.id, { easing: e.target.value as EasingName })} className={sel}>
          {EASING_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      {hasFx && (
        <>
          <label className="flex min-w-0 items-center gap-2 text-[11px] text-slate-400">
            <span className="w-16 shrink-0 whitespace-nowrap">Dài {tr.duration.toFixed(2)}s</span>
            <input type="range" min={0.1} max={2} step={0.05} value={tr.duration} onChange={(e) => update(section.id, { duration: Number(e.target.value) })} className="h-1.5 min-w-0 flex-1 cursor-pointer accent-blue-500" />
          </label>
          <div className="grid grid-cols-2 gap-1.5 [&>*]:min-w-0">
            <select aria-label="Hướng" value={tr.direction ?? 'cw'} onChange={(e) => update(section.id, { direction: e.target.value as TransitionDirection })} className={sel}>
              <option value="cw">CW / Phải</option>
              <option value="ccw">CCW / Trái</option>
              <option value="left">Trái</option>
              <option value="right">Phải</option>
              <option value="up">Lên</option>
              <option value="down">Xuống</option>
            </select>
            <label className="flex min-w-0 items-center gap-1.5 text-[11px] text-slate-400">
              {(tr.intensity ?? 1).toFixed(1)}×
              <input type="range" min={0.2} max={2} step={0.1} value={tr.intensity ?? 1} onChange={(e) => update(section.id, { intensity: Number(e.target.value) })} className="h-1.5 min-w-0 flex-1 cursor-pointer accent-blue-500" />
            </label>
          </div>
        </>
      )}
      <button type="button" onClick={() => applyAll(section.id)} className="cursor-pointer text-[11px] text-blue-400 hover:text-blue-300">
        Áp chuyển cảnh này cho mọi section
      </button>
    </div>
  );
}
