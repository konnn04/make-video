'use client';

import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  Copy,
  FolderInput,
  Link2,
  Lock,
  Music,
  Plus,
  Trash2,
  Unlock,
} from 'lucide-react';
import { ContextMenu, useContextMenu, type MenuEntry } from '@/components/ui/ContextMenu';
import { getAudioBeatMarkers, getBeatMarkers } from '@/engine/timeline/beatGrid';
import { getAudioBuffer, getPeaks, PEAKS_PER_SECOND } from '@/engine/audio/audioLibrary';
import type { SectionIssue } from '@/engine/timeline/links';
import { AudioPanel } from './AudioPanel';
import { SectionPicker } from './SectionPicker';
import { snapDuration } from '@/engine/timeline/timeline';
import type { Project } from '@/engine/types';
import { clamp } from '@/lib/math';
import { loadLibrary, saveSectionsToLibrary } from '@/lib/sectionLibrary';
import { formatTimecode } from '@/lib/utils';
import { useEffectiveProject } from '@/store/useEffectiveProject';
import { useProjectStore } from '@/store/projectStore';
import { useUiStore } from '@/store/uiStore';
import {
  getSectionDef,
  getSectionTemplate,
  listAddableSections,
  validateProject,
} from '@/templates/mix';

const PAD = 14;

function Playhead({ zoom }: { zoom: number }) {
  const t = useUiStore((s) => s.currentTimeSec);
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute top-0 bottom-0 z-20 w-0.5 bg-blue-400"
      style={{ left: PAD + t * zoom }}
    >
      <div className="-ml-[5px] h-2.5 w-3 rounded-b bg-blue-400" />
    </div>
  );
}

const IconBtn = ({
  title,
  onClick,
  disabled,
  danger,
  children,
}: {
  title: string;
  onClick: (ev: React.MouseEvent) => void;
  disabled?: boolean;
  danger?: boolean;
  children: React.ReactNode;
}) => (
  <button
    type="button"
    title={title}
    aria-label={title}
    disabled={disabled}
    onClick={onClick}
    className={`flex h-6 w-6 cursor-pointer items-center justify-center rounded transition-colors disabled:pointer-events-none disabled:opacity-30 ${
      danger ? 'text-red-300 hover:bg-red-500/20' : 'text-slate-300 hover:bg-white/10'
    }`}
  >
    {children}
  </button>
);

/** Sóng nhạc dưới thước thời gian, có vạch beat (mạnh = đầu ô nhịp 4). */
function Waveform({ audio, zoom, width }: { audio: NonNullable<Project['audio']>; zoom: number; width: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [peaks, setPeaks] = useState<Float32Array | null>(null);

  useEffect(() => {
    let alive = true;
    void getAudioBuffer(audio.assetId).then((buf) => {
      if (alive && buf) setPeaks(getPeaks(audio.assetId, buf));
    });
    return () => {
      alive = false;
    };
  }, [audio.assetId]);

  useEffect(() => {
    const cv = ref.current;
    if (!cv || !peaks) return;
    const H = 28;
    const w = Math.min(width, 16000);
    cv.width = w;
    cv.height = H;
    const g = cv.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, w, H);
    g.fillStyle = 'rgba(96,165,250,0.55)';
    for (let x = 0; x < w; x += 1) {
      const t = (x - PAD) / zoom;
      const at = t - audio.start + audio.trimStart;
      if (at < 0 || at > audio.duration) continue;
      const i0 = Math.floor(at * PEAKS_PER_SECOND);
      const i1 = Math.max(i0 + 1, Math.floor((at + 1 / zoom) * PEAKS_PER_SECOND));
      let m = 0;
      for (let i = i0; i < i1 && i < peaks.length; i += 1) m = Math.max(m, peaks[i]!);
      const h = Math.max(1, m * H);
      g.fillRect(x, (H - h) / 2, 1, h);
    }
  }, [peaks, zoom, width, audio.start, audio.trimStart, audio.duration]);

  return <canvas ref={ref} style={{ width: Math.min(width, 16000), height: 28 }} className="block border-b border-white/[0.06] bg-[#0E1220]" />;
}

export const TimelinePanel = memo(function TimelinePanel() {
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dropAt, setDropAt] = useState<number | null>(null);
  const { menu, open, close } = useContextMenu();

  const { project, effective, timeline } = useEffectiveProject();
  const store = useProjectStore.getState;
  const selectedId = useUiStore((s) => s.selectedSectionId);
  const selectedIds = useUiStore((s) => s.selectedSectionIds);
  const zoom = useUiStore((s) => s.timelineZoom);
  const setZoom = useUiStore((s) => s.setTimelineZoom);
  const selectSection = useUiStore((s) => s.selectSection);
  const setCurrentTime = useUiStore((s) => s.setCurrentTime);
  const setIsPlaying = useUiStore((s) => s.setIsPlaying);

  const total = Math.max(0.1, timeline.totalDuration);
  const orderedIds = useMemo(() => project.sections.map((s) => s.id), [project.sections]);
  const issues = useMemo(() => validateProject(project), [project]);
  const issuesBy = useMemo(() => {
    const m = new Map<string, SectionIssue[]>();
    for (const i of issues) m.set(i.sectionId, [...(m.get(i.sectionId) ?? []), i]);
    return m;
  }, [issues]);

  const mainTpl = getSectionTemplate(project, project.sections[0] ?? ({ typeId: '' } as never));
  const audio = project.audio;
  const snapToBeat = audio ? true : Boolean(project.globalParams.snapToBeat ?? mainTpl.defaultGlobalParams?.snapToBeat);
  const bpm = audio ? audio.bpm : Number(project.globalParams.bpm ?? 120);
  const beats = useMemo(
    () =>
      audio
        ? getAudioBeatMarkers(total, audio)
        : snapToBeat && bpm > 0
          ? getBeatMarkers(total, bpm)
          : [],
    [audio, snapToBeat, bpm, total],
  );
  const [pickerOpen, setPickerOpen] = useState(false);
  const audioPanelOpen = useUiStore((s) => s.audioPanelOpen);
  const setAudioPanelOpen = useUiStore((s) => s.setAudioPanelOpen);

  // Cuộn chuột: ngang; Ctrl = thu phóng quanh con trỏ. (Listener non-passive để chặn cuộn trang.)
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (ev: WheelEvent) => {
      const target = ev.target as HTMLElement;
      if (target.closest('[data-section-id]') && ev.shiftKey) return; // Shift + cuộn trên section = đổi độ dài
      ev.preventDefault();
      if (ev.ctrlKey || ev.metaKey) {
        const rect = el.getBoundingClientRect();
        const anchor = ev.clientX - rect.left + el.scrollLeft;
        const secAtCursor = (anchor - PAD) / zoom;
        const next = clamp(zoom * (ev.deltaY < 0 ? 1.15 : 1 / 1.15), 12, 400);
        setZoom(next);
        requestAnimationFrame(() => {
          el.scrollLeft = PAD + secAtCursor * next - (ev.clientX - rect.left);
        });
      } else {
        el.scrollLeft += ev.deltaY + ev.deltaX;
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoom, setZoom]);

  // Bám theo playhead khi đang phát.
  useEffect(
    () =>
      useUiStore.subscribe((s, prev) => {
        const el = scrollRef.current;
        if (!el || !s.isPlaying || s.currentTimeSec === prev.currentTimeSec) return;
        const x = PAD + s.currentTimeSec * zoom;
        if (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - 40) el.scrollLeft = Math.max(0, x - 80);
      }),
    [zoom],
  );

  const scrub = (clientX: number) => {
    const el = scrollRef.current;
    if (!el) return;
    const x = clientX - el.getBoundingClientRect().left + el.scrollLeft - PAD;
    setIsPlaying(false);
    setCurrentTime(clamp(x / zoom, 0, total));
  };

  const defOf = (id: string) => {
    const sec = project.sections.find((s) => s.id === id);
    return sec ? getSectionDef(project, sec) : undefined;
  };

  const startResize = (ev: React.PointerEvent, id: string, initial: number) => {
    ev.stopPropagation();
    const x0 = ev.clientX;
    const def = defOf(id);
    const move = (m: PointerEvent) =>
      store().updateSectionDuration(
        id,
        snapDuration(initial + (m.clientX - x0) / zoom, def, m.shiftKey, { enabled: snapToBeat, bpm }),
      );
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const targets = (id: string) => (selectedIds.includes(id) && selectedIds.length > 1 ? selectedIds : [id]);

  const importProject = async (file: File) => {
    try {
      const data = JSON.parse(await file.text()) as Project;
      if (!Array.isArray(data.sections)) throw new Error('bad');
      const after = selectedId ?? project.sections[project.sections.length - 1]?.id ?? null;
      const withTpl = data.sections.map((s) => ({ ...s, templateId: s.templateId ?? data.templateId }));
      store().insertSections(withTpl, data.assets ?? {}, after);
    } catch {
      useUiStore.getState().setStatusBanner({ kind: 'error', message: 'Không đọc được file dự án.' });
    }
  };

  const sectionMenu = (ev: React.MouseEvent, id: string) => {
    if (!selectedIds.includes(id)) selectSection(id);
    const ids = targets(id);
    const sec = project.sections.find((s) => s.id === id)!;
    const def = defOf(id);
    const others = project.sections.filter((s) => s.id !== id);
    const labelOf = (s: (typeof others)[number]) => s.label || getSectionDef(project, s)?.label || s.typeId;
    const entries: MenuEntry[] = [
      {
        label: 'Nhân đôi',
        icon: <Copy className="h-3.5 w-3.5" />,
        hint: 'Ctrl+D',
        disabled: ids.some((i) => defOf(i)?.repeatable === false),
        onSelect: () => {
          const c = store().duplicateSections(ids);
          if (c[0]) selectSection(c[0]);
        },
      },
      {
        label: sec.locked ? 'Mở khoá' : 'Khoá',
        icon: sec.locked ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />,
        onSelect: () => ids.forEach((i) => store().toggleSectionLock(i)),
      },
      {
        label: 'Đặt tên…',
        onSelect: () => {
          const name = window.prompt('Tên section', sec.label ?? '');
          if (name !== null) store().setSectionLabel(id, name.trim());
        },
      },
      {
        label: 'Lưu vào thư viện',
        icon: <BookmarkPlus className="h-3.5 w-3.5" />,
        onSelect: () => {
          const item = saveSectionsToLibrary(project, ids);
          useUiStore.getState().setStatusBanner(
            item
              ? { kind: 'info', message: `Đã lưu “${item.name}” vào thư viện.` }
              : { kind: 'error', message: 'Không lưu được thư viện (hết dung lượng?).' },
          );
        },
      },
      { kind: 'separator' },
      { kind: 'title', label: 'Ràng buộc' },
    ];
    if (def && def.slots.length > 0) {
      for (const o of others.slice(0, 12)) {
        entries.push({
          label: `Media theo: ${labelOf(o)}`,
          icon: <Link2 className="h-3.5 w-3.5" />,
          checked: sec.link?.fromSectionId === o.id && Boolean(sec.link.media),
          onSelect: () =>
            store().setSectionLink(id, {
              fromSectionId: o.id,
              media: true,
              duration: sec.link?.duration,
            }),
        });
      }
    }
    for (const o of others.slice(0, 8)) {
      entries.push({
        label: `Độ dài = ${labelOf(o)}`,
        checked: sec.link?.fromSectionId === o.id && Boolean(sec.link.duration),
        onSelect: () =>
          store().setSectionLink(id, { fromSectionId: o.id, media: sec.link?.media, duration: true }),
      });
    }
    entries.push({
      label: 'Gỡ liên kết',
      disabled: !sec.link,
      onSelect: () => store().setSectionLink(id, null),
    });
    entries.push(
      { kind: 'separator' },
      {
        label: ids.length > 1 ? `Xoá ${ids.length} section` : 'Xoá',
        icon: <Trash2 className="h-3.5 w-3.5" />,
        hint: 'Del',
        danger: true,
        disabled: project.sections.length <= ids.length,
        onSelect: () => {
          store().deleteSections(ids);
          selectSection(null);
        },
      },
    );
    open(ev, entries);
  };

  const trackWidth = Math.max(640, Math.ceil(total * zoom) + 120);
  const tickStep = zoom >= 90 ? 1 : zoom >= 40 ? 2 : zoom >= 22 ? 5 : 10;
  const canDelete = selectedIds.length > 0 && project.sections.length > selectedIds.length;

  return (
    <section aria-label="Timeline" className="relative flex h-44 shrink-0 flex-col border-t border-white/[0.08] bg-[#12151E]">
      <div className="flex h-8 items-center gap-1 border-b border-white/[0.08] px-2">
        <IconBtn title="Thêm section / mẫu / thư viện" onClick={() => setPickerOpen((v) => !v)}>
          <Plus className="h-4 w-4" />
        </IconBtn>
        <IconBtn
          title="Nhân đôi (Ctrl+D)"
          disabled={selectedIds.length === 0}
          onClick={() => {
            const c = store().duplicateSections(selectedIds);
            if (c[0]) selectSection(c[0]);
          }}
        >
          <Copy className="h-3.5 w-3.5" />
        </IconBtn>
        <IconBtn
          title="Xoá (Del)"
          danger
          disabled={!canDelete}
          onClick={() => {
            store().deleteSections(selectedIds);
            selectSection(null);
          }}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </IconBtn>
        <span className="ml-2 font-mono text-[11px] tabular-nums text-slate-400">{formatTimecode(timeline.totalDuration)}</span>
        <IconBtn title="Nhạc nền & BPM" onClick={() => setAudioPanelOpen(!audioPanelOpen)}>
          <Music className={`h-3.5 w-3.5 ${audio ? 'text-blue-400' : ''}`} />
        </IconBtn>
        {audio && <span className="font-mono text-[11px] tabular-nums text-blue-300">{audio.bpm} BPM</span>}
        {issues.length > 0 && (
          <button
            type="button"
            title="Xem các vấn đề"
            onClick={(ev) => {
              const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
              const order = { conflict: 0, warn: 1, info: 2 } as const;
              const entries: MenuEntry[] = [...issues]
                .sort((x, y) => order[x.severity] - order[y.severity])
                .map((i) => ({
                  label: `${i.severity === 'conflict' ? '⛔' : i.severity === 'warn' ? '⚠' : 'ℹ'} ${i.message}`,
                  onSelect: () => selectSection(i.sectionId),
                }));
              open({ clientX: r.left, clientY: r.top - 4, preventDefault: () => ev.preventDefault() }, entries);
            }}
            className="flex cursor-pointer items-center gap-1 rounded px-1 text-[11px] hover:bg-white/10"
          >
            {issues.some((i) => i.severity === 'conflict') && (
              <span className="flex items-center gap-0.5 text-red-300">
                <AlertTriangle className="h-3 w-3" />
                {issues.filter((i) => i.severity === 'conflict').length}
              </span>
            )}
            {issues.some((i) => i.severity === 'warn') && (
              <span className="flex items-center gap-0.5 text-amber-300">
                <AlertTriangle className="h-3 w-3" />
                {issues.filter((i) => i.severity === 'warn').length}
              </span>
            )}
            {issues.every((i) => i.severity === 'info') && <span className="text-slate-400">ℹ {issues.length}</span>}
          </button>
        )}
        <span className="ml-auto hidden text-[10px] text-slate-500 lg:inline">
          Cuộn: lướt · Ctrl+cuộn: zoom · Shift+cuộn trên khối: độ dài · Chuột phải: menu
        </span>
        <input
          type="range"
          min={12}
          max={400}
          value={zoom}
          onChange={(e) => setZoom(Number(e.target.value))}
          title="Thu phóng"
          aria-label="Thu phóng"
          className="ml-2 h-1 w-20 cursor-pointer accent-blue-500"
        />
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void importProject(f);
            e.target.value = '';
          }}
        />
      </div>

      <div ref={scrollRef} className="relative flex-1 overflow-x-auto overflow-y-hidden bg-[#0B0D12]">
        <div className="relative h-full" style={{ width: trackWidth }}>
          <div
            onPointerDown={(ev) => {
              ev.currentTarget.setPointerCapture(ev.pointerId);
              scrub(ev.clientX);
            }}
            onPointerMove={(ev) => ev.buttons === 1 && scrub(ev.clientX)}
            className="relative h-5 cursor-ew-resize border-b border-white/[0.08] bg-[#141824]"
          >
            {Array.from({ length: Math.ceil(total / tickStep) + 1 }).map((_, i) => (
              <div
                key={i}
                className="absolute top-0 bottom-0 border-l border-white/10 pl-1 font-mono text-[9px] tabular-nums text-slate-500"
                style={{ left: PAD + i * tickStep * zoom }}
              >
                {i * tickStep}s
              </div>
            ))}
          </div>

          {audio && <Waveform audio={audio} zoom={zoom} width={trackWidth} />}

          <div
            style={{ height: audio ? 'calc(100% - 48px)' : 'calc(100% - 20px)' }}
            className="relative"
            onPointerDown={(ev) => {
              if (ev.target === ev.currentTarget) selectSection(null);
            }}
          >
            {beats.map((b) => (
              <div
                key={b.beatIndex}
                aria-hidden="true"
                data-testid="timeline-beat-marker"
                className={`pointer-events-none absolute top-0 bottom-0 w-px ${b.isDownbeat ? 'bg-amber-400/25' : 'bg-white/[0.05]'}`}
                style={{ left: PAD + b.timeSec * zoom }}
              />
            ))}

            {timeline.entries.map((entry) => {
              const sec = project.sections[entry.index]!;
              const eff = effective.sections[entry.index]!;
              const def = getSectionDef(project, sec);
              const tpl = getSectionTemplate(project, sec);
              const selected = selectedIds.includes(sec.id);
              const w = Math.max(40, entry.section.duration * zoom);
              const probs = issuesBy.get(sec.id);
              const worst = probs?.some((p) => p.severity === 'conflict') ? 'conflict' : probs?.some((p) => p.severity === 'warn') ? 'warn' : probs ? 'info' : null;
              const accent = tpl.accentColors?.[0] ?? '#3B82F6';
              return (
                <div
                  key={sec.id}
                  data-section-id={sec.id}
                  data-testid={`timeline-section-${sec.id}`}
                  onDragOver={(ev) => {
                    ev.preventDefault();
                    setDropAt(entry.index);
                  }}
                  onDrop={(ev) => {
                    if (dragFrom !== null && dragFrom !== entry.index) {
                      if (ev.ctrlKey || ev.metaKey) {
                        const c = store().duplicateSections([project.sections[dragFrom]!.id]);
                        if (c[0]) selectSection(c[0]);
                      } else {
                        store().reorderSections(dragFrom, entry.index);
                      }
                    }
                    setDragFrom(null);
                    setDropAt(null);
                  }}
                  onPointerDown={(ev) => {
                    if (ev.button !== 0) return;
                    selectSection(
                      sec.id,
                      ev.ctrlKey || ev.metaKey ? 'toggle' : ev.shiftKey ? 'range' : 'single',
                      orderedIds,
                    );
                  }}
                  onDoubleClick={() => {
                    setIsPlaying(false);
                    setCurrentTime(entry.startTime);
                  }}
                  onContextMenu={(ev) => sectionMenu(ev, sec.id)}
                  onWheel={(ev) => {
                    if (!ev.shiftKey || sec.locked) return;
                    ev.preventDefault();
                    const step = ev.ctrlKey ? 0.01 : 0.1;
                    const dir = ev.deltaY < 0 ? 1 : -1;
                    store().updateSectionDuration(
                      sec.id,
                      snapDuration(sec.duration + dir * step * (ev.altKey ? 10 : 1), def, true),
                    );
                  }}
                  style={{ left: PAD + entry.startTime * zoom, width: w, borderTopColor: accent }}
                  className={`absolute top-2 bottom-2 flex items-stretch overflow-hidden rounded-md border border-t-2 transition-colors ${
                    selected
                      ? 'z-10 border-blue-400 bg-blue-600/25'
                      : worst === 'conflict'
                        ? 'border-red-500/70 bg-red-950/40'
                        : 'border-white/15 bg-[#1B2130]/90 hover:border-white/30'
                  } ${dropAt === entry.index && dragFrom !== entry.index ? 'ring-2 ring-amber-400/70' : ''}`}
                >
                  <div
                    draggable={!sec.locked}
                    title={sec.locked ? undefined : 'Kéo thân khối để đổi vị trí (Ctrl = nhân bản)'}
                    onDragStart={(ev) => {
                      ev.dataTransfer.effectAllowed = 'copyMove';
                      setDragFrom(entry.index);
                    }}
                    onDragEnd={() => {
                      setDragFrom(null);
                      setDropAt(null);
                    }}
                    className={`flex min-w-0 flex-1 flex-col justify-center px-2 ${sec.locked ? '' : 'cursor-grab active:cursor-grabbing'}`}
                  >
                    <div className="flex items-center gap-1">
                      {sec.locked && <Lock className="h-3 w-3 shrink-0 text-amber-300" />}
                      {sec.link && <Link2 className="h-3 w-3 shrink-0 text-sky-300" />}
                      {probs && (
                        <span title={probs.map((p) => p.message).join('\n')}>
                          <AlertTriangle className={`h-3 w-3 shrink-0 ${worst === 'conflict' ? 'text-red-400' : worst === 'warn' ? 'text-amber-300' : 'text-slate-400'}`} />
                        </span>
                      )}
                      <span className="truncate text-[11px] font-medium text-slate-100">
                        {sec.label || def?.label || sec.typeId}
                      </span>
                    </div>
                    <div className="truncate font-mono text-[10px] tabular-nums text-slate-400">
                      {eff.duration.toFixed(eff.duration * 10 % 1 < 0.01 ? 1 : 2)}s
                      {entry.transitionInDuration > 0 ? ` · ${sec.transitionIn.type}` : ''}
                    </div>
                  </div>
                  <div
                    role="slider"
                    aria-label="Độ dài"
                    aria-valuenow={sec.duration}
                    aria-valuemin={def?.minDuration ?? 0.5}
                    aria-valuemax={def?.maxDuration ?? 60}
                    tabIndex={0}
                    draggable={false}
                    onDragStart={(ev) => ev.preventDefault()}
                    title={sec.locked ? 'Đã khoá' : 'Kéo mép phải để đổi độ dài'}
                    onPointerDown={(ev) => {
                      if (sec.locked || ev.button !== 0) return;
                      ev.preventDefault();
                      startResize(ev, sec.id, sec.duration);
                    }}
                    className={`flex w-3 shrink-0 items-center justify-center border-l border-white/15 ${sec.locked ? 'cursor-not-allowed' : 'cursor-ew-resize hover:bg-blue-400/50'} bg-white/10`}
                  >
                    <span className="h-4 w-px bg-white/50" />
                  </div>
                </div>
              );
            })}
          </div>
          <Playhead zoom={zoom} />
        </div>
      </div>
      {audioPanelOpen && <AudioPanel />}
      {pickerOpen && <SectionPicker onClose={() => setPickerOpen(false)} onImportFile={() => fileRef.current?.click()} />}
      {menu && <ContextMenu x={menu.x} y={menu.y} entries={menu.entries} onClose={close} />}
    </section>
  );
});
