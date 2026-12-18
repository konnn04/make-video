'use client';

import { create } from 'zustand';
import type { Locale } from '@/lib/i18n';

export type PreviewScale = 0.25 | 0.5 | 1;

interface UiState {
  locale: Locale;
  selectedSectionId: string | null;
  /** Chọn nhiều section (Ctrl/Shift + nhấp). Luôn chứa selectedSectionId nếu có. */
  selectedSectionIds: string[];
  /** Số pixel / giây của timeline (Ctrl + cuộn để thu phóng). */
  timelineZoom: number;
  activeSlotTarget: { sectionId: string; slotId: string } | null;
  /** Ô thành phần đang mở trong Inspector (vd. 'slot:m1', 'layer:title', 'timing'). */
  activePart: string | null;
  audioPanelOpen: boolean;
  currentTimeSec: number;
  isPlaying: boolean;
  isLooping: boolean;
  previewScale: PreviewScale;
  isExporting: boolean;
  galleryOpen: boolean;
  exportOpen: boolean;
  systemCheckOpen: boolean;
  threeSafeMode: boolean;
  threeHudOpen: boolean;
  statusBanner: { kind: 'error' | 'warning' | 'info'; message: string } | null;

  setLocale: (locale: Locale) => void;
  toggleLocale: () => void;
  selectSection: (sectionId: string | null, mode?: 'single' | 'toggle' | 'range', orderedIds?: string[]) => void;
  setTimelineZoom: (pxPerSec: number) => void;
  setActivePart: (part: string | null) => void;
  setAudioPanelOpen: (open: boolean) => void;
  setActiveSlotTarget: (target: { sectionId: string; slotId: string } | null) => void;
  setCurrentTime: (timeSec: number) => void;
  setIsPlaying: (playing: boolean) => void;
  togglePlay: () => void;
  setIsLooping: (loop: boolean) => void;
  setPreviewScale: (scale: PreviewScale) => void;
  setIsExporting: (exporting: boolean) => void;
  setGalleryOpen: (open: boolean) => void;
  setExportOpen: (open: boolean) => void;
  setSystemCheckOpen: (open: boolean) => void;
  setThreeSafeMode: (safe: boolean) => void;
  setThreeHudOpen: (open: boolean) => void;
  setStatusBanner: (banner: { kind: 'error' | 'warning' | 'info'; message: string } | null) => void;
}

export const useUiStore = create<UiState>((set) => ({
  locale: 'vi',
  selectedSectionId: null,
  selectedSectionIds: [],
  timelineZoom: 64,
  activeSlotTarget: null,
  activePart: null,
  audioPanelOpen: false,
  currentTimeSec: 0,
  isPlaying: false,
  isLooping: true,
  previewScale: 0.5,
  isExporting: false,
  galleryOpen: false,
  exportOpen: false,
  systemCheckOpen: false,
  threeSafeMode: false,
  threeHudOpen: true,
  statusBanner: null,

  setLocale: (locale) => set({ locale }),
  toggleLocale: () => set((s) => ({ locale: s.locale === 'vi' ? 'en' : 'vi' })),
  selectSection: (id, mode = 'single', orderedIds = []) =>
    set((s) => {
      if (id === null) return { selectedSectionId: null, selectedSectionIds: [], activeSlotTarget: null, activePart: null };
      if (mode === 'toggle') {
        const has = s.selectedSectionIds.includes(id);
        const ids = has ? s.selectedSectionIds.filter((x) => x !== id) : [...s.selectedSectionIds, id];
        return {
          selectedSectionIds: ids,
          selectedSectionId: has ? (ids[ids.length - 1] ?? null) : id,
          activeSlotTarget: null,
          activePart: null,
        };
      }
      if (mode === 'range' && s.selectedSectionId && orderedIds.length > 0) {
        const a = orderedIds.indexOf(s.selectedSectionId);
        const b = orderedIds.indexOf(id);
        if (a >= 0 && b >= 0) {
          const [lo, hi] = a < b ? [a, b] : [b, a];
          return { selectedSectionIds: orderedIds.slice(lo, hi + 1), selectedSectionId: id, activeSlotTarget: null, activePart: null };
        }
      }
      return s.selectedSectionId === id && s.selectedSectionIds.length === 1
        ? {}
        : { selectedSectionId: id, selectedSectionIds: [id], activeSlotTarget: null, activePart: null };
    }),
  setTimelineZoom: (timelineZoom) => set({ timelineZoom: Math.min(400, Math.max(12, timelineZoom)) }),
  setActiveSlotTarget: (activeSlotTarget) => set({ activeSlotTarget }),
  setActivePart: (activePart) => set({ activePart }),
  setAudioPanelOpen: (audioPanelOpen) => set({ audioPanelOpen }),
  setCurrentTime: (currentTimeSec) => set({ currentTimeSec }),
  setIsPlaying: (isPlaying) => set({ isPlaying }),
  togglePlay: () => set((s) => ({ isPlaying: s.isExporting ? false : !s.isPlaying })),
  setIsLooping: (isLooping) => set({ isLooping }),
  setPreviewScale: (previewScale) => set({ previewScale }),
  setIsExporting: (isExporting) =>
    set((s) => ({ isExporting, isPlaying: isExporting ? false : s.isPlaying })),
  setGalleryOpen: (galleryOpen) => set({ galleryOpen }),
  setExportOpen: (exportOpen) => set({ exportOpen }),
  setSystemCheckOpen: (systemCheckOpen) => set({ systemCheckOpen }),
  setThreeSafeMode: (threeSafeMode) => set({ threeSafeMode }),
  setThreeHudOpen: (threeHudOpen) => set({ threeHudOpen }),
  setStatusBanner: (statusBanner) => set({ statusBanner }),
}));
