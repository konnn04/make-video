import { useCallback, useEffect, useMemo, useRef, useState, useLayoutEffect } from 'react';
import {
  Activity,
  AlertTriangle,
  Gauge,
  Maximize2,
  Pause,
  Play,
  Repeat,
  ShieldCheck,
  SkipBack,
} from 'lucide-react';
import { ContextMenu, useContextMenu } from '@/components/ui/ContextMenu';
import { advancePlaybackClock } from '@/engine/clock/playbackClock';
import type { TemplateRenderSession } from '@/engine/renderer/templateSession';
import type { ThreeRuntimeStats } from '@/engine/three/types';
import { getActiveSectionsAt } from '@/engine/timeline/timeline';
import type { FrameContext } from '@/engine/types';
import { ensureFontsReady } from '@/lib/fonts';
import { t } from '@/lib/i18n';
import { clamp } from '@/lib/math';
import { cn, formatBytes, formatTimecode } from '@/lib/utils';
import { LayerOverlay } from './LayerOverlay';
import { useEffectiveProject } from '@/store/useEffectiveProject';
import { useUiStore, type PreviewScale } from '@/store/uiStore';
import { sessionKeyOf } from '@/templates/mix';
import { createProjectRenderSession } from '@/templates/projectSession';

const SCALES: PreviewScale[] = [0.25, 0.5, 1];

/** Thanh tua + mã thời gian: tách riêng để chỉ phần này re-render mỗi khung hình khi phát. */
function SeekBar({ totalDuration }: { totalDuration: number }) {
  const currentTimeSec = useUiStore((s) => s.currentTimeSec);
  const setCurrentTime = useUiStore((s) => s.setCurrentTime);
  const setIsPlaying = useUiStore((s) => s.setIsPlaying);
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      <span className="w-[46px] shrink-0 font-mono text-[11px] tabular-nums text-slate-200">
        {formatTimecode(currentTimeSec)}
      </span>
      <input
        type="range"
        aria-label="Tua"
        min={0}
        max={totalDuration}
        step={0.02}
        value={Math.min(currentTimeSec, totalDuration)}
        onChange={(ev) => {
          setIsPlaying(false);
          setCurrentTime(Number(ev.target.value));
        }}
        className="h-1 min-w-0 flex-1 cursor-pointer accent-blue-500"
      />
      <span className="w-[46px] shrink-0 text-right font-mono text-[11px] tabular-nums text-slate-500">
        {formatTimecode(totalDuration)}
      </span>
    </div>
  );
}

export function PreviewCanvas() {
  const mountRef = useRef<HTMLDivElement>(null);
  const sessionRef = useRef<TemplateRenderSession | null>(null);
  const rollingFrameMsRef = useRef(8);
  const previewDegradedRef = useRef(false);

  const [rendererReady, setRendererReady] = useState(0);
  const [rebuildNonce, setRebuildNonce] = useState(0);
  const [contextLostMsg, setContextLostMsg] = useState<string | null>(null);
  const [runtimeStats, setRuntimeStats] = useState<ThreeRuntimeStats | null>(null);
  const [autoQosActive, setAutoQosActive] = useState(false);
  const { menu, open, close } = useContextMenu();

  const { project, effective, timeline } = useEffectiveProject();
  const locale = useUiStore((s) => s.locale);
  const isPlaying = useUiStore((s) => s.isPlaying);
  const isLooping = useUiStore((s) => s.isLooping);
  const previewScale = useUiStore((s) => s.previewScale);
  const isExporting = useUiStore((s) => s.isExporting);
  const threeSafeMode = useUiStore((s) => s.threeSafeMode);
  const threeHudOpen = useUiStore((s) => s.threeHudOpen);

  const setIsLooping = useUiStore((s) => s.setIsLooping);
  const setPreviewScale = useUiStore((s) => s.setPreviewScale);
  const setThreeSafeMode = useUiStore((s) => s.setThreeSafeMode);
  const setThreeHudOpen = useUiStore((s) => s.setThreeHudOpen);
  const togglePlay = useUiStore((s) => s.togglePlay);

  const sessionKey = useMemo(() => sessionKeyOf(effective), [effective]);
  const totalDuration = Math.max(0.1, timeline.totalDuration);
  const renderWidth = Math.max(2, Math.round(project.output.width * previewScale));
  const renderHeight = Math.max(2, Math.round(project.output.height * previewScale));

  // Trạng thái mới nhất cho bộ dựng (đọc qua ref => không bao giờ bị huỷ giữa chừng)
  const latestRef = useRef({ effective, timeline, totalDuration, renderWidth, renderHeight });
  const projectForSessionRef = useRef(effective);
  useLayoutEffect(() => {
    latestRef.current = { effective, timeline, totalDuration, renderWidth, renderHeight };
    projectForSessionRef.current = effective;
  });

  const hasThree = runtimeStats !== null;

  // Khởi tạo / dựng lại phiên (đổi tập template, kích thước, chất lượng)
  useEffect(() => {
    const mountEl = mountRef.current;
    if (!mountEl) return;
    let disposed = false;

    const setup = async () => {
      try {
        await ensureFontsReady();
        const session = await createProjectRenderSession({
          project: projectForSessionRef.current,
          width: renderWidth,
          height: renderHeight,
          mode: 'preview',
          antialias: previewScale >= 0.5,
          safeMode: useUiStore.getState().threeSafeMode,
          onContextLost: () => {
            if (!disposed) {
              setContextLostMsg(t(useUiStore.getState().locale, 'webglLost'));
              setRebuildNonce((n) => n + 1);
            }
          },
        });
        if (disposed) {
          session.dispose();
          return;
        }
        session.canvas.dataset.testid = 'preview-canvas';
        session.canvas.className = 'h-full w-full object-contain block';
        mountEl.replaceChildren(session.canvas);

        sessionRef.current = session;
        rollingFrameMsRef.current = 8;
        previewDegradedRef.current = false;
        setAutoQosActive(false);
        setRuntimeStats(session.getRuntimeStats());
        setContextLostMsg(null);
        setRendererReady((v) => v + 1);
      } catch (err) {
        if (!disposed) {
          setContextLostMsg(
            err instanceof Error ? err.message : t(useUiStore.getState().locale, 'unsupportedWebgl'),
          );
        }
      }
    };
    void setup();

    return () => {
      disposed = true;
      sessionRef.current?.dispose();
      sessionRef.current = null;
    };
  }, [sessionKey, renderWidth, renderHeight, previewScale, rebuildNonce]);

  useEffect(() => {
    sessionRef.current?.setSafeMode(threeSafeMode);
  }, [threeSafeMode]);

  /**
   * Bộ dựng "mới nhất thắng": mỗi lúc chỉ 1 khung đang dựng; mọi yêu cầu đến trong lúc đó chỉ đánh dấu
   * dirty và được gộp thành 1 lần dựng kế tiếp với thời gian hiện tại. Không còn việc huỷ khung đang
   * chuẩn bị (nguyên nhân gây khựng/đứng hình ở mẫu 3D nặng).
   */
  const busyRef = useRef(false);
  const dirtyRef = useRef(false);
  const lastStatsAtRef = useRef(0);

  const pump = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    try {
      while (dirtyRef.current) {
        dirtyRef.current = false;
        const session = sessionRef.current;
        if (!session) break;
        const st = latestRef.current;
        const clampedT = clamp(useUiStore.getState().currentTimeSec, 0, st.totalDuration);
        const frameCtx: FrameContext = {
          width: st.renderWidth,
          height: st.renderHeight,
          fps: st.effective.output.fps,
          activeSlices: getActiveSectionsAt(st.timeline, clampedT),
          totalDuration: st.totalDuration,
          mode: 'preview',
          previewDegraded: previewDegradedRef.current,
        };

        const t0 = performance.now();
        try {
          await session.prepareFrame(st.effective, clampedT, frameCtx);
          // Thời gian có thể đã trôi khi chờ giải mã/nạp texture => dựng đúng thời điểm mới nhất
          const t1 = clamp(useUiStore.getState().currentTimeSec, 0, st.totalDuration);
          const ctx2 =
            Math.abs(t1 - clampedT) > 1e-4
              ? { ...frameCtx, activeSlices: getActiveSectionsAt(st.timeline, t1) }
              : frameCtx;
          session.renderFrame(st.effective, t1, ctx2);
        } catch (err) {
          console.error('[preview] frame failed', err);
        }
        const elapsed = performance.now() - t0;

        rollingFrameMsRef.current = rollingFrameMsRef.current * 0.8 + elapsed * 0.2;
        const budgetMs = 1000 / Math.max(15, st.effective.output.fps || 30);
        if (rollingFrameMsRef.current > budgetMs * 1.5 && !previewDegradedRef.current) {
          previewDegradedRef.current = true;
          setAutoQosActive(true);
        } else if (rollingFrameMsRef.current < budgetMs * 0.85 && previewDegradedRef.current) {
          previewDegradedRef.current = false;
          session.setSafeMode(useUiStore.getState().threeSafeMode);
          setAutoQosActive(false);
        }

        // Chỉ cập nhật HUD ~3 lần/giây để không bắt React re-render mỗi khung
        const now = performance.now();
        if (now - lastStatsAtRef.current > 330) {
          lastStatsAtRef.current = now;
          const stats = session.getRuntimeStats();
          setRuntimeStats(stats ? { ...stats, frameMs: elapsed } : null);
        }
      }
    } finally {
      busyRef.current = false;
    }
  }, []);

  const requestRender = useCallback(() => {
    dirtyRef.current = true;
    void pump();
  }, [pump]);

  // Dựng lại khi dự án / phiên thay đổi
  useEffect(() => {
    requestRender();
  }, [effective, timeline, rendererReady, threeSafeMode, requestRender]);

  // Dựng lại khi playhead đổi (không qua React render)
  useEffect(() => {
    let prev = useUiStore.getState().currentTimeSec;
    return useUiStore.subscribe((s) => {
      if (s.currentTimeSec !== prev) {
        prev = s.currentTimeSec;
        requestRender();
      }
    });
  }, [requestRender]);

  // Đồng hồ phát (tạm dừng khi đang xuất)
  useEffect(() => {
    if (!isPlaying || isExporting) return;
    let rafId = 0;
    let lastTs = performance.now();
    const step = (now: number) => {
      const rawDt = Math.min(0.25, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;
      const state = useUiStore.getState();
      if (!state.isPlaying || state.isExporting) return;
      const tick = advancePlaybackClock({
        currentTimeSec: state.currentTimeSec,
        deltaSec: rawDt,
        totalDurationSec: totalDuration,
        loop: state.isLooping,
      });
      state.setCurrentTime(tick.nextTimeSec);
      if (!tick.stillPlaying) {
        state.setIsPlaying(false);
        return;
      }
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, isExporting, totalDuration]);

  const seekBy = useCallback(
    (delta: number) => {
      const s = useUiStore.getState();
      s.setIsPlaying(false);
      s.setCurrentTime(clamp(s.currentTimeSec + delta, 0, totalDuration));
    },
    [totalDuration],
  );

  // Cuộn chuột trên preview = tua (Shift ×10, Ctrl = từng khung)
  const stageRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const onWheel = (ev: WheelEvent) => {
      ev.preventDefault();
      const fps = latestRef.current.effective.output.fps || 30;
      const unit = ev.ctrlKey ? 1 / fps : ev.shiftKey ? 1 : 0.1;
      const dir = (ev.deltaY || ev.deltaX) > 0 ? 1 : -1;
      seekBy(dir * unit);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [seekBy]);

  const aspectRatio = `${project.output.width} / ${project.output.height}`;
  const showThree = hasThree && runtimeStats && threeHudOpen;

  return (
    <section aria-label="Preview Canvas" className="flex min-w-0 flex-1 flex-col bg-[#0B0D12]">
      <div ref={stageRef} className="relative flex min-h-0 flex-1 items-center justify-center p-3" style={{ containerType: 'size' }}>
        <div
          onDoubleClick={togglePlay}
          onContextMenu={(ev) =>
            open(ev, [
              {
                label: isPlaying ? 'Tạm dừng' : 'Phát',
                hint: 'Space',
                icon: isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />,
                onSelect: togglePlay,
              },
              {
                label: 'Về đầu',
                hint: 'Home',
                icon: <SkipBack className="h-3.5 w-3.5" />,
                onSelect: () => useUiStore.getState().setCurrentTime(0),
              },
              { label: 'Lặp lại', checked: isLooping, onSelect: () => setIsLooping(!isLooping) },
              { kind: 'separator' },
              { kind: 'title', label: 'Chất lượng xem trước' },
              ...SCALES.map((sc) => ({
                label: `${Math.round(sc * 100)}%`,
                checked: previewScale === sc,
                onSelect: () => setPreviewScale(sc),
              })),
              { kind: 'separator' as const },
              {
                label: 'Toàn màn hình',
                icon: <Maximize2 className="h-3.5 w-3.5" />,
                onSelect: () => void mountRef.current?.requestFullscreen?.(),
              },
            ])
          }
          title="Cuộn: tua 0.1s · Shift: 1s · Ctrl: 1 khung · Nhấp đúp: phát/dừng · Chuột phải: menu"
          className="relative flex items-center justify-center overflow-hidden rounded border border-white/10 bg-black shadow-2xl"
          style={{
            aspectRatio,
            width: `min(calc(100cqw - 24px), calc((100cqh - 24px) * ${project.output.width / project.output.height}))`,
          }}
        >
          <div ref={mountRef} className="h-full w-full" />
          <LayerOverlay />

          {showThree && runtimeStats && (
            <div
              data-testid="three-stats-hud"
              className="pointer-events-none absolute top-2 left-2 z-10 flex flex-wrap items-center gap-1.5 rounded border border-white/15 bg-black/70 px-2 py-0.5 font-mono text-[10px] tabular-nums text-slate-200 backdrop-blur-sm"
            >
              <span>{runtimeStats.visibleCards} thẻ</span>
              <span>·</span>
              <span>{runtimeStats.drawCalls} draw</span>
              <span>·</span>
              <span>{formatBytes(runtimeStats.textureMemoryBytes)}</span>
              <span>·</span>
              <span>{runtimeStats.frameMs.toFixed(1)} ms</span>
              {runtimeStats.isSoftwareGl && (
                <span className="rounded bg-amber-500/20 px-1 text-amber-300">SW GL</span>
              )}
            </div>
          )}

          {autoQosActive && (
            <div
              title="Tự giảm chất lượng xem trước để phát mượt. Xuất video luôn ở chất lượng 100%."
              className="pointer-events-none absolute top-2 right-2 z-10 flex items-center gap-1 rounded border border-blue-500/35 bg-black/75 px-1.5 py-0.5 font-mono text-[10px] text-blue-300"
            >
              <Gauge className="h-3 w-3" />
              Auto
            </div>
          )}

          {hasThree && runtimeStats && runtimeStats.videoFallbackCount > 0 && (
            <div className="pointer-events-none absolute bottom-2 left-2 z-10 flex items-center gap-1.5 rounded border border-amber-500/35 bg-black/80 px-2 py-0.5 text-[10px] text-amber-200">
              <AlertTriangle className="h-3 w-3 shrink-0 text-amber-400" />
              <span>{t(locale, 'threeVideoNotice', { count: runtimeStats.videoFallbackCount })}</span>
            </div>
          )}

          {contextLostMsg && (
            <div
              role="alert"
              className="absolute inset-0 flex items-center justify-center bg-black/80 p-4 text-center text-xs text-amber-300"
            >
              {contextLostMsg}
            </div>
          )}
        </div>
      </div>

      <div className="flex h-9 shrink-0 items-center gap-2 border-t border-white/[0.08] bg-[#12151E] px-3">
        <button
          type="button"
          onClick={togglePlay}
          disabled={isExporting}
          aria-label={isPlaying ? t(locale, 'pause') : t(locale, 'play')}
          title="Phát / dừng (Space)"
          className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded bg-blue-600 text-white hover:bg-blue-500 disabled:opacity-40"
        >
          {isPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
        </button>
        <button
          type="button"
          onClick={() => setIsLooping(!isLooping)}
          aria-pressed={isLooping}
          title="Lặp lại"
          className={cn(
            'inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded border',
            isLooping
              ? 'border-blue-500/40 bg-blue-600/20 text-blue-300'
              : 'border-white/10 text-slate-500 hover:text-white',
          )}
        >
          <Repeat className="h-3 w-3" />
        </button>

        <SeekBar totalDuration={totalDuration} />

        {hasThree && (
          <>
            <button
              type="button"
              onClick={() => setThreeHudOpen(!threeHudOpen)}
              aria-pressed={threeHudOpen}
              title="Chỉ số 3D"
              className={cn(
                'inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded border',
                threeHudOpen
                  ? 'border-blue-500/40 bg-blue-600/15 text-blue-300'
                  : 'border-white/10 text-slate-500 hover:text-white',
              )}
            >
              <Activity className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => setThreeSafeMode(!threeSafeMode)}
              aria-pressed={threeSafeMode}
              title={t(locale, 'threeSafeModeToggle')}
              className={cn(
                'inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded border',
                threeSafeMode
                  ? 'border-emerald-500/45 bg-emerald-600/20 text-emerald-300'
                  : 'border-white/10 text-slate-500 hover:text-white',
              )}
            >
              <ShieldCheck className="h-3 w-3" />
            </button>
          </>
        )}

        <div className="flex shrink-0 items-center rounded border border-white/10 bg-[#0B0D12] p-px" title="Chất lượng xem trước">
          {SCALES.map((scale) => (
            <button
              key={scale}
              type="button"
              aria-pressed={previewScale === scale}
              onClick={() => setPreviewScale(scale)}
              className={cn(
                'cursor-pointer rounded-sm px-1.5 py-0.5 font-mono text-[10px] tabular-nums',
                previewScale === scale ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white',
              )}
            >
              {Math.round(scale * 100)}
            </button>
          ))}
        </div>
      </div>

      {menu && <ContextMenu x={menu.x} y={menu.y} entries={menu.entries} onClose={close} />}
    </section>
  );
}

