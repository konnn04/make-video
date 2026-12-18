import { useEffect } from 'react';
import { X } from 'lucide-react';
import { ExportDialog } from '@/features/export-dialog/ExportDialog';
import { TemplateGalleryModal } from '@/features/gallery/TemplateGalleryModal';
import { InspectorPanel } from '@/features/inspector/InspectorPanel';
import { MediaLibraryPanel } from '@/features/media-library/MediaLibraryPanel';
import { PreviewCanvas } from '@/features/preview/PreviewCanvas';
import { SystemCheckModal } from '@/features/system-check/SystemCheckModal';
import { TimelinePanel } from '@/features/timeline-editor/TimelinePanel';
import { computeTimeline } from '@/engine/timeline/timeline';
import { startAudioSync } from '@/engine/audio/audioSync';
import { useProjectStore } from '@/store/projectStore';
import { useUiStore } from '@/store/uiStore';
import { TopBar } from './TopBar';

export default function EditorWorkspace() {
  const initFromStorage = useProjectStore((s) => s.initFromStorage);

  const statusBanner = useUiStore((s) => s.statusBanner);
  const setStatusBanner = useUiStore((s) => s.setStatusBanner);

  useEffect(() => {
    void initFromStorage();
  }, [initFromStorage]);

  // Phát nhạc nền đồng bộ với playhead
  useEffect(() => startAudioSync(), []);

  // Playhead không được vượt tổng thời lượng (vd. khi đổi sang dự án ngắn hơn)
  useEffect(() => {
    const clampTime = () => {
      const total = computeTimeline(useProjectStore.getState().project.sections).totalDuration;
      const ui = useUiStore.getState();
      if (ui.currentTimeSec > total) ui.setCurrentTime(Math.max(0, total));
    };
    clampTime();
    return useProjectStore.subscribe(clampTime);
  }, []);

  // Thông báo thông tin tự tắt sau 3.5s
  useEffect(() => {
    if (statusBanner?.kind !== 'info') return;
    const id = window.setTimeout(() => setStatusBanner(null), 3500);
    return () => window.clearTimeout(id);
  }, [statusBanner, setStatusBanner]);

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      const inEditable =
        !!target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (inEditable) return;
      const ps = useProjectStore.getState();
      const ui = useUiStore.getState();
      const mod = ev.metaKey || ev.ctrlKey;
      const key = ev.key.toLowerCase();
      const total = computeTimeline(ps.project.sections).totalDuration;
      const seek = (t: number) => {
        ui.setIsPlaying(false);
        ui.setCurrentTime(Math.min(total, Math.max(0, t)));
      };
      const ids = ui.selectedSectionIds.length ? ui.selectedSectionIds : ui.selectedSectionId ? [ui.selectedSectionId] : [];

      if (mod && key === 'z') { ev.preventDefault(); if (ev.shiftKey) ps.redo(); else ps.undo(); return; }
      if (mod && key === 'y') { ev.preventDefault(); ps.redo(); return; }
      if (mod && key === 'a') { ev.preventDefault(); const all = ps.project.sections.map((x) => x.id); useUiStore.setState({ selectedSectionIds: all, selectedSectionId: all[0] ?? null }); return; }
      if (mod && key === 'd') {
        ev.preventDefault();
        if (ids.length) { const c = ps.duplicateSections(ids); if (c[0]) ui.selectSection(c[0]); }
        return;
      }
      if (mod) return;
      if (ev.key === ' ') { ev.preventDefault(); ui.togglePlay(); return; }
      if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
        ev.preventDefault();
        const fps = ps.project.output.fps || 30;
        const step = ev.shiftKey ? 1 : 1 / fps;
        seek(ui.currentTimeSec + (ev.key === 'ArrowLeft' ? -step : step));
        return;
      }
      if (ev.key === 'Home') { ev.preventDefault(); seek(0); return; }
      if (ev.key === 'End') { ev.preventDefault(); seek(total); return; }
      if (ev.key === '[' || ev.key === ']') {
        if (ui.selectedSectionId) { ev.preventDefault(); ps.moveSectionBy(ui.selectedSectionId, ev.key === '[' ? -1 : 1); }
        return;
      }
      if (ev.key === 'Delete' || ev.key === 'Backspace') {
        if (ids.length && ps.project.sections.length > ids.length) {
          ev.preventDefault();
          ps.deleteSections(ids);
          ui.selectSection(null);
        }
        return;
      }
      if (ev.key === 'Escape') ui.selectSection(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#0B0D12] text-slate-100 select-none">
      <TopBar />

      {statusBanner && (
        <div
          role="alert"
          aria-live="polite"
          className={`flex items-center justify-between gap-4 border-b px-4 py-1.5 text-xs ${
            statusBanner.kind === 'error'
              ? 'border-red-500/30 bg-red-500/15 text-red-200'
              : statusBanner.kind === 'warning'
                ? 'border-amber-500/30 bg-amber-500/15 text-amber-200'
                : 'border-blue-500/30 bg-blue-500/15 text-blue-200'
          }`}
        >
          <span>{statusBanner.message}</span>
          <button
            type="button"
            aria-label="Đóng thông báo"
            onClick={() => setStatusBanner(null)}
            className="rounded p-0.5 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-blue-400 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <main className="flex min-h-0 flex-1 overflow-hidden">
        <MediaLibraryPanel />
        <PreviewCanvas />
        <InspectorPanel />
      </main>

      <TimelinePanel />

      <TemplateGalleryModal />
      <ExportDialog />
      <SystemCheckModal />
    </div>
  );
}
