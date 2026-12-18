'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { computeTimeline } from '@/engine/timeline/timeline';
import { cn } from '@/lib/utils';
import { useProjectStore } from '@/store/projectStore';
import { useUiStore } from '@/store/uiStore';
import { getSectionDef } from '@/templates/mix';
import { layerBox, readLayers, type Layer } from '@/templates/free-canvas/layers';

const SNAP = 0.012;

/**
 * Lớp thao tác trực tiếp trên khung xem trước cho section "tự do": kéo layer để dời (Shift: khoá trục,
 * tự bắt dính tâm khung), kéo góc để đổi kích thước; trên layer đang chọn: Shift+cuộn = xoay,
 * Ctrl+cuộn = đổi cỡ, Alt+cuộn = độ mờ.
 */
export function LayerOverlay() {
  const project = useProjectStore((s) => s.project);
  const selectedId = useUiStore((s) => s.selectedSectionId);
  const activePart = useUiStore((s) => s.activePart);
  const setActivePart = useUiStore((s) => s.setActivePart);
  const updateParam = useProjectStore((s) => s.updateSectionParam);
  const rootRef = useRef<HTMLDivElement>(null);
  const [guides, setGuides] = useState<{ v: boolean; h: boolean }>({ v: false, h: false });

  const section = project.sections.find((s) => s.id === selectedId) ?? null;
  const def = section ? getSectionDef(project, section) : undefined;
  const isFree = Boolean(def?.visibleSlots);

  const range = useMemo(() => {
    if (!section) return null;
    const e = computeTimeline(project.sections).entries.find((x) => x.section.id === section.id);
    return e ? { start: e.startTime, end: e.endTime } : null;
  }, [project.sections, section]);

  const inside = useUiStore((s) => (range ? s.currentTimeSec >= range.start - 1e-3 && s.currentTimeSec < range.end : false));
  const layers = section && isFree ? readLayers(section.params) : [];
  const activeId = activePart?.startsWith('layer:') ? activePart.slice(6) : null;

  const layersRef = useRef<Layer[]>(layers);
  const stateRef = useRef({ sectionId: section?.id ?? '', activeId });
  useEffect(() => {
    layersRef.current = layers;
    stateRef.current = { sectionId: section?.id ?? '', activeId };
  });

  // Cuộn chuột trên layer đang chọn (listener native để chặn tua preview)
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const onWheel = (ev: WheelEvent) => {
      const { sectionId, activeId: aid } = stateRef.current;
      const target = (ev.target as HTMLElement).closest<HTMLElement>('[data-layer]');
      if (!target || target.dataset.layer !== aid || (!ev.shiftKey && !ev.ctrlKey && !ev.altKey)) return;
      ev.preventDefault();
      ev.stopPropagation();
      const dir = ev.deltaY < 0 ? 1 : -1;
      const next = layersRef.current.map((l) => {
        if (l.id !== aid) return l;
        if (ev.shiftKey) return { ...l, rot: Math.max(-180, Math.min(180, l.rot + dir * 2)) };
        if (ev.altKey) return { ...l, opacity: Math.max(0, Math.min(1, l.opacity + dir * 0.05)) };
        const k = 1 + dir * 0.05;
        return l.kind === 'text' ? { ...l, size: Math.max(0.01, Math.min(0.5, l.size * k)) } : { ...l, w: l.w * k, h: l.h * k };
      });
      useProjectStore.getState().updateSectionParam(sectionId, 'layers', next);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  if (!section || !isFree || !inside) return null;

  const save = (next: Layer[]) => updateParam(section.id, 'layers', next);

  const startDrag = (ev: React.PointerEvent, layer: Layer, mode: 'move' | 'resize') => {
    if (ev.button !== 0) return;
    ev.stopPropagation();
    setActivePart(`layer:${layer.id}`);
    const rect = rootRef.current!.getBoundingClientRect();
    const x0 = ev.clientX;
    const y0 = ev.clientY;
    const base = { ...layer };
    const move = (m: PointerEvent) => {
      const dx = (m.clientX - x0) / rect.width;
      const dy = (m.clientY - y0) / rect.height;
      let patch: Partial<Layer>;
      if (mode === 'move') {
        let nx = base.x + dx;
        let ny = base.y + dy;
        if (m.shiftKey) {
          if (Math.abs(dx) > Math.abs(dy)) ny = base.y;
          else nx = base.x;
        }
        const sx = Math.abs(nx - 0.5) < SNAP;
        const sy = Math.abs(ny - 0.5) < SNAP;
        if (sx) nx = 0.5;
        if (sy) ny = 0.5;
        setGuides({ v: sx, h: sy });
        patch = { x: nx, y: ny };
      } else {
        patch = base.kind === 'text' ? { w: Math.max(0.05, base.w + dx * 2) } : { w: Math.max(0.02, base.w + dx * 2), h: Math.max(0.01, base.h + dy * 2) };
        if (m.shiftKey && base.kind !== 'text') patch.h = (patch.w ?? base.w) * (base.h / base.w);
      }
      save(layersRef.current.map((l) => (l.id === base.id ? { ...l, ...patch } : l)));
    };
    const up = () => {
      setGuides({ v: false, h: false });
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  return (
    <div ref={rootRef} className="pointer-events-none absolute inset-0 z-20">
      {guides.v && <div className="absolute top-0 bottom-0 left-1/2 w-px bg-fuchsia-400/80" />}
      {guides.h && <div className="absolute top-1/2 right-0 left-0 h-px bg-fuchsia-400/80" />}
      {layers.map((l) => {
        const b = layerBox(l);
        const active = l.id === activeId;
        return (
          <div
            key={l.id}
            data-layer={l.id}
            onPointerDown={(ev) => startDrag(ev, l, 'move')}
            onDoubleClick={(ev) => ev.stopPropagation()}
            title={l.name || l.text}
            style={{
              left: `${b.x * 100}%`,
              top: `${b.y * 100}%`,
              width: `${b.w * 100}%`,
              height: `${b.h * 100}%`,
              transform: `rotate(${l.rot}deg)`,
            }}
            className={cn(
              'pointer-events-auto absolute cursor-move border',
              active ? 'border-blue-400 bg-blue-400/10' : 'border-white/0 hover:border-white/50',
            )}
          >
            {active && (
              <span
                onPointerDown={(ev) => startDrag(ev, l, 'resize')}
                className="absolute -right-1.5 -bottom-1.5 h-3 w-3 cursor-nwse-resize rounded-sm border border-white bg-blue-500"
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
