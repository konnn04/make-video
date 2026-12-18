'use client';

import { create } from 'zustand';
import { getDemoAssetsMetadata } from '@/engine/media/demoAssets';
import { validateProjectJson } from '@/engine/schema/projectSchema';
import { quantizeToHalfBeat } from '@/engine/timeline/beatGrid';
import { clampSectionDuration, createSectionFromType } from '@/engine/timeline/timeline';
import type {
  AssetMeta,
  Project,
  ProjectAudio,
  SectionInstance,
  SectionLink,
  TransitionIn,
} from '@/engine/types';
import { activeSlots } from '@/engine/timeline/slots';
import { applyBrandKit, type BrandKit } from '@/lib/brandKit';
import { deleteAssetBlob, loadProjectFromIdb, saveProjectToIdb } from '@/lib/idb';
import { createId } from '@/lib/ids';
import { getSectionDef, isMixedProject, sectionTemplateId } from '@/templates/mix';
import { getTemplateById, TEMPLATE_REGISTRY } from '@/templates/registry';

const MAX_HISTORY = 60;
const COALESCE_MS = 700;
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let lastCoalesceKey: string | null = null;
let lastCoalesceAt = 0;

function scheduleIdbPersist(project: Project): void {
  if (typeof window === 'undefined') return;
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    saveProjectToIdb(JSON.stringify(project)).catch(() => {
      // Bỏ qua lỗi quota IndexedDB khi tự lưu nền
    });
  }, 350);
}

/**
 * Sao chép dự án để sửa. `assets` được chia sẻ tham chiếu (chỉ addAsset/removeAsset mới thay đổi,
 * và chúng luôn tạo object mới) để kéo slider không phải sao chép hàng MB thumbnail mỗi tick.
 */
function cloneProject(project: Project): Project {
  const { assets, ...rest } = project;
  const copy = JSON.parse(JSON.stringify(rest)) as Omit<Project, 'assets'>;
  return { ...copy, assets };
}

interface ProjectState {
  project: Project;
  past: Project[];
  future: Project[];
  hydrated: boolean;

  initFromStorage: () => Promise<void>;
  /** Thay toàn bộ dự án bằng mẫu mới. */
  selectTemplate: (templateId: string) => void;
  /** Nối toàn bộ section mặc định của một template vào cuối timeline (trộn template). */
  appendTemplate: (templateId: string) => void;
  loadProjectObject: (project: Project) => void;
  renameProject: (name: string) => void;
  updateGlobalParam: (key: string, value: unknown) => void;
  updateTemplateParam: (templateId: string, key: string, value: unknown) => void;
  updateSectionParam: (sectionId: string, key: string, value: unknown) => void;
  updateSectionDuration: (sectionId: string, duration: number) => void;
  updateSectionTransition: (sectionId: string, patch: Partial<TransitionIn>) => void;
  applyTransitionToAll: (sectionId: string) => void;
  updateSectionVideoOptions: (
    sectionId: string,
    patch: Partial<{ trimStart: number; endBehavior: 'loop' | 'freeze'; speed: number }>,
  ) => void;
  updateSlotVideoOptions: (
    sectionId: string,
    slotId: string,
    patch: Partial<{ trimStart: number; endBehavior: 'loop' | 'freeze'; speed: number }>,
  ) => void;
  assignSlot: (sectionId: string, slotId: string, assetId: string | null) => void;
  updateSectionMediaList: (sectionId: string, listId: string, assetIds: string[]) => void;
  autoFillSlots: () => void;
  addSection: (typeId: string, opts?: { templateId?: string; afterSectionId?: string | null }) => string | null;
  /** Chèn các section làm sẵn (từ thư viện / dự án khác). Trả về id mới. */
  insertSections: (
    sections: SectionInstance[],
    assets: Record<string, AssetMeta>,
    afterSectionId?: string | null,
  ) => string[];
  duplicateSection: (sectionId: string) => string | null;
  duplicateSections: (sectionIds: string[]) => string[];
  deleteSection: (sectionId: string) => void;
  deleteSections: (sectionIds: string[]) => void;
  reorderSections: (fromIndex: number, toIndex: number) => void;
  moveSectionBy: (sectionId: string, delta: number) => void;
  setSectionLabel: (sectionId: string, label: string) => void;
  toggleSectionLock: (sectionId: string) => void;
  setSectionLink: (sectionId: string, link: SectionLink | null) => void;
  addAsset: (asset: AssetMeta) => void;
  removeAsset: (assetId: string) => void;
  /** Áp một tham số cho nhiều section (cùng loại / mọi section có khoá này). */
  applyParamToSections: (key: string, value: unknown, scope: { typeId?: string; templateId?: string }) => number;
  /** Gộp tham số (preset) vào section; bỏ qua khoá không thuộc section. */
  applyParamsToSections: (sectionIds: string[], params: Record<string, unknown>) => void;
  applyBrandKit: (kit: BrandKit, includeSections: boolean) => void;
  setAudio: (audio: ProjectAudio | null) => void;
  updateAudio: (patch: Partial<ProjectAudio>) => void;
  /** Đặt BPM cho mọi template đang dùng (+ bật bám nhịp); `fit` làm tròn độ dài section theo nhịp. */
  applyBpm: (bpm: number, fit: boolean) => void;
  undo: () => void;
  redo: () => void;
}

function createInitialProject(): Project {
  return TEMPLATE_REGISTRY[0]!.createDefaultProject();
}

/** Mọi template của section đều còn tồn tại trong registry. */
function projectTemplatesExist(project: Project): boolean {
  const known = new Set(TEMPLATE_REGISTRY.map((t) => t.id));
  if (!known.has(project.templateId)) return false;
  return project.sections.every((s) => !s.templateId || known.has(s.templateId));
}

function cloneSectionFresh(source: SectionInstance): SectionInstance {
  const copy = JSON.parse(JSON.stringify(source)) as SectionInstance;
  copy.id = createId('sec');
  copy.locked = false;
  return copy;
}

export const useProjectStore = create<ProjectState>((set, get) => {
  /**
   * @param coalesceKey cùng khoá trong 700ms => gộp 1 bước hoàn tác (kéo slider / lăn chuột không làm tràn lịch sử).
   */
  const commit = (
    updater: (draft: Project) => Project,
    pushHistory = true,
    coalesceKey?: string,
  ) => {
    const current = get().project;
    const next = updater(cloneProject(current));
    scheduleIdbPersist(next);

    if (!pushHistory) {
      set({ project: next });
      return;
    }

    const now = performance.now();
    const coalesce =
      coalesceKey !== undefined && coalesceKey === lastCoalesceKey && now - lastCoalesceAt < COALESCE_MS;
    lastCoalesceKey = coalesceKey ?? null;
    lastCoalesceAt = now;

    if (coalesce) {
      set({ project: next, future: [] });
      return;
    }
    const past = [...get().past.slice(-(MAX_HISTORY - 1)), current];
    set({ project: next, past, future: [] });
  };

  const findIndex = (project: Project, id: string | null | undefined) =>
    id ? project.sections.findIndex((s) => s.id === id) : -1;

  const pickAssetsForNewSection = (project: Project, sec: SectionInstance) => {
    const def = getSectionDef(project, sec);
    const assetList = Object.values(project.assets);
    if (!def || assetList.length === 0 || def.slots.length === 0) return;
    const used = new Set<string>();
    for (const s of project.sections) {
      for (const aid of Object.values(s.slots)) if (aid) used.add(aid);
    }
    let rr = 0;
    for (const slot of activeSlots(def, sec)) {
      const candidates = assetList.filter((a) => slot.accepts.includes(a.kind));
      if (candidates.length === 0) continue;
      const unused = candidates.find((a) => !used.has(a.id));
      const chosen = unused ?? candidates[rr++ % candidates.length]!;
      used.add(chosen.id);
      sec.slots[slot.id] = chosen.id;
    }
  };

  /**
   * Chọn vị trí chèn: sau `afterSectionId` nếu có; mở đầu => đầu timeline, kết thúc => cuối timeline
   * (chỉ khi dự án 1 template; dự án trộn thì chèn ngay sau section đang chọn / cuối).
   */
  const insertIndexFor = (
    project: Project,
    role: 'intro' | 'outro' | undefined,
    afterSectionId?: string | null,
  ): number => {
    const afterIdx = findIndex(project, afterSectionId);
    const mixed = isMixedProject(project);
    if (afterIdx >= 0 && (mixed || !role)) return afterIdx + 1;
    if (role === 'intro' && !project.sections[0]?.locked) return 0;
    if (role === 'outro') return project.sections.length;
    // Không phải intro/outro: chèn trước outro cuối nếu là dự án 1 template
    const last = project.sections[project.sections.length - 1];
    if (last && !mixed) {
      const lastDef = getSectionDef(project, last);
      if (lastDef?.role === 'outro') return project.sections.length - 1;
    }
    return project.sections.length;
  };

  return {
    project: createInitialProject(),
    past: [],
    future: [],
    hydrated: false,

    async initFromStorage() {
      if (get().hydrated) return;
      try {
        const raw = await loadProjectFromIdb();
        if (raw) {
          const parsed = validateProjectJson(JSON.parse(raw));
          if (parsed.ok && projectTemplatesExist(parsed.project)) {
            const demoAssets = getDemoAssetsMetadata();
            set({
              project: {
                ...parsed.project,
                assets: { ...demoAssets, ...parsed.project.assets },
              },
              hydrated: true,
            });
            return;
          }
        }
      } catch {
        // Quay về dự án mặc định
      }
      set({ hydrated: true });
    },

    selectTemplate(templateId) {
      const tpl = getTemplateById(templateId);
      const currentAssets = get().project.assets;
      const fresh = tpl.createDefaultProject();
      commit(() => ({ ...fresh, assets: { ...currentAssets, ...fresh.assets } }));
    },

    appendTemplate(templateId) {
      const tpl = getTemplateById(templateId);
      const fresh = tpl.createDefaultProject();
      commit((draft) => {
        const added = fresh.sections.map((s) => ({ ...cloneSectionFresh(s), templateId }));
        // Dự án mới chỉ có template chính => đảm bảo section cũ cũng mang templateId rõ ràng
        for (const s of draft.sections) s.templateId = s.templateId ?? draft.templateId;
        if (templateId !== draft.templateId) {
          draft.templateParams = {
            ...(draft.templateParams ?? {}),
            [templateId]: { ...(draft.templateParams?.[templateId] ?? tpl.defaultGlobalParams) },
          };
        }
        draft.sections.push(...added);
        draft.assets = { ...draft.assets, ...fresh.assets };
        return draft;
      });
    },

    loadProjectObject(loaded) {
      const demoAssets = getDemoAssetsMetadata();
      commit(() => ({
        ...loaded,
        assets: { ...demoAssets, ...loaded.assets },
      }));
    },

    renameProject(name) {
      commit((draft) => {
        draft.name = name.trim() || 'Dự án không tên';
        return draft;
      });
    },

    updateGlobalParam(key, value) {
      const tpl = getTemplateById(get().project.templateId);
      commit((draft) => {
        draft.globalParams[key] = value;
        tpl.onGlobalParamChange?.(draft, key, value);
        return draft;
      }, true, `g:${key}`);
    },

    updateTemplateParam(templateId, key, value) {
      if (templateId === get().project.templateId) {
        get().updateGlobalParam(key, value);
        return;
      }
      commit((draft) => {
        const tpl = getTemplateById(templateId);
        const cur = draft.templateParams?.[templateId] ?? { ...tpl.defaultGlobalParams };
        draft.templateParams = { ...(draft.templateParams ?? {}), [templateId]: { ...cur, [key]: value } };
        return draft;
      }, true, `tp:${templateId}:${key}`);
    },

    updateSectionParam(sectionId, key, value) {
      commit((draft) => {
        const sec = draft.sections.find((s) => s.id === sectionId);
        if (sec) sec.params[key] = value;
        return draft;
      }, true, `p:${sectionId}:${key}`);
    },

    updateSectionDuration(sectionId, duration) {
      commit((draft) => {
        const sec = draft.sections.find((s) => s.id === sectionId);
        if (!sec || sec.locked || sec.link?.duration) return draft;
        sec.duration = clampSectionDuration(duration, getSectionDef(draft, sec));
        return draft;
      }, true, `d:${sectionId}`);
    },

    updateSectionTransition(sectionId, patch) {
      commit((draft) => {
        const sec = draft.sections.find((s) => s.id === sectionId);
        if (!sec) return draft;
        sec.transitionIn = { ...sec.transitionIn, ...patch };
        return draft;
      }, true, `t:${sectionId}`);
    },

    applyTransitionToAll(sectionId) {
      commit((draft) => {
        const src = draft.sections.find((s) => s.id === sectionId);
        if (!src) return draft;
        for (const s of draft.sections) {
          if (s.id !== sectionId && !s.locked) s.transitionIn = { ...src.transitionIn };
        }
        return draft;
      });
    },

    updateSectionVideoOptions(sectionId, patch) {
      commit((draft) => {
        const sec = draft.sections.find((s) => s.id === sectionId);
        if (!sec) return draft;
        sec.videoOptions = {
          trimStart: sec.videoOptions?.trimStart ?? 0,
          endBehavior: sec.videoOptions?.endBehavior ?? 'loop',
          speed: sec.videoOptions?.speed ?? 1,
          ...patch,
        };
        return draft;
      }, true, `vo:${sectionId}`);
    },

    updateSlotVideoOptions(sectionId, slotId, patch) {
      commit((draft) => {
        const sec = draft.sections.find((s) => s.id === sectionId);
        if (!sec) return draft;
        const current = sec.slotVideoOptions?.[slotId] ?? sec.videoOptions;
        sec.slotVideoOptions = {
          ...(sec.slotVideoOptions ?? {}),
          [slotId]: {
            trimStart: current?.trimStart ?? 0,
            endBehavior: current?.endBehavior ?? 'loop',
            speed: current?.speed ?? 1,
            ...patch,
          },
        };
        return draft;
      }, true, `svo:${sectionId}:${slotId}`);
    },

    assignSlot(sectionId, slotId, assetId) {
      commit((draft) => {
        const sec = draft.sections.find((s) => s.id === sectionId);
        if (!sec) return draft;
        sec.slots[slotId] = assetId;
        return draft;
      });
    },

    updateSectionMediaList(sectionId, listId, assetIds) {
      commit((draft) => {
        const sec = draft.sections.find((s) => s.id === sectionId);
        if (!sec) return draft;
        sec.mediaLists = { ...(sec.mediaLists ?? {}), [listId]: assetIds };
        return draft;
      });
    },

    autoFillSlots() {
      const current = get().project;
      const assetList = Object.values(current.assets);
      if (assetList.length === 0) return;

      commit((draft) => {
        const usedIds = new Set<string>();
        for (const sec of draft.sections) {
          for (const val of Object.values(sec.slots)) {
            if (val && draft.assets[val]) usedIds.add(val);
          }
        }

        let roundRobinIdx = 0;
        const pickAssetFor = (accepts: ('image' | 'video')[]): string | null => {
          const candidates = assetList.filter((a) => accepts.includes(a.kind));
          if (candidates.length === 0) return null;
          const unused = candidates.find((a) => !usedIds.has(a.id));
          if (unused) {
            usedIds.add(unused.id);
            return unused.id;
          }
          const picked = candidates[roundRobinIdx % candidates.length]!;
          roundRobinIdx += 1;
          return picked.id;
        };

        // Lượt 1: slot bắt buộc trước; lượt 2: slot phụ
        for (const requiredOnly of [true, false]) {
          for (const sec of draft.sections) {
            const def = getSectionDef(draft, sec);
            if (!def || sec.link?.media) continue;
            for (const slot of activeSlots(def, sec)) {
              if (Boolean(slot.required) !== requiredOnly) continue;
              const existingId = sec.slots[slot.id];
              if (existingId && draft.assets[existingId]) continue;
              const chosen = pickAssetFor(slot.accepts);
              if (chosen) sec.slots[slot.id] = chosen;
            }
          }
        }
        return draft;
      });
    },

    addSection(typeId, opts) {
      const current = get().project;
      const templateId = opts?.templateId ?? current.templateId;
      const tpl = getTemplateById(templateId);
      const def = tpl.sectionTypes[typeId];
      if (!def) return null;

      if (
        !def.repeatable &&
        current.sections.some((s) => s.typeId === typeId && sectionTemplateId(current, s) === templateId)
      ) {
        return null;
      }

      const nextSec = createSectionFromType(typeId, def);
      nextSec.templateId = templateId;
      const snapToBeat = Boolean(current.globalParams.snapToBeat);
      const bpm = Number(current.globalParams.bpm ?? 120);
      if (snapToBeat && bpm > 0) nextSec.duration = quantizeToHalfBeat(nextSec.duration, bpm, def);
      pickAssetsForNewSection(current, nextSec);

      commit((draft) => {
        for (const s of draft.sections) s.templateId = s.templateId ?? draft.templateId;
        if (templateId !== draft.templateId && !draft.templateParams?.[templateId]) {
          draft.templateParams = {
            ...(draft.templateParams ?? {}),
            [templateId]: { ...tpl.defaultGlobalParams },
          };
        }
        const idx = insertIndexFor(draft, def.role, opts?.afterSectionId);
        draft.sections.splice(idx, 0, nextSec);
        return draft;
      });
      return nextSec.id;
    },

    insertSections(sections, assets, afterSectionId) {
      if (sections.length === 0) return [];
      const idMap = new Map<string, string>();
      const fresh = sections.map((s) => {
        const copy = cloneSectionFresh(s);
        idMap.set(s.id, copy.id);
        return copy;
      });
      // Giữ liên kết giữa các section được chèn cùng nhau; liên kết ra ngoài bị bỏ
      for (const s of fresh) {
        if (s.link) {
          const mapped = idMap.get(s.link.fromSectionId);
          s.link = mapped ? { ...s.link, fromSectionId: mapped } : undefined;
        }
      }
      commit((draft) => {
        for (const s of draft.sections) s.templateId = s.templateId ?? draft.templateId;
        for (const s of fresh) {
          const tid = s.templateId ?? draft.templateId;
          s.templateId = tid;
          if (tid !== draft.templateId && !draft.templateParams?.[tid]) {
            draft.templateParams = {
              ...(draft.templateParams ?? {}),
              [tid]: { ...getTemplateById(tid).defaultGlobalParams },
            };
          }
        }
        const afterIdx = findIndex(draft, afterSectionId);
        const idx = afterIdx >= 0 ? afterIdx + 1 : draft.sections.length;
        draft.sections.splice(idx, 0, ...fresh);
        draft.assets = { ...assets, ...draft.assets };
        return draft;
      });
      return fresh.map((s) => s.id);
    },

    duplicateSection(sectionId) {
      return get().duplicateSections([sectionId])[0] ?? null;
    },

    duplicateSections(sectionIds) {
      const current = get().project;
      const picked = current.sections.filter((s) => sectionIds.includes(s.id));
      const allowed = picked.filter((s) => getSectionDef(current, s)?.repeatable !== false);
      if (allowed.length === 0) return [];
      const copies = allowed.map(cloneSectionFresh);
      const lastIdx = Math.max(...allowed.map((s) => findIndex(current, s.id)));
      commit((draft) => {
        draft.sections.splice(lastIdx + 1, 0, ...copies);
        return draft;
      });
      return copies.map((c) => c.id);
    },

    deleteSection(sectionId) {
      get().deleteSections([sectionId]);
    },

    deleteSections(sectionIds) {
      const cur = get().project;
      const removable = cur.sections.filter((s) => sectionIds.includes(s.id) && !s.locked);
      if (removable.length === 0 || removable.length >= cur.sections.length) return;
      const gone = new Set(removable.map((s) => s.id));
      commit((draft) => {
        draft.sections = draft.sections.filter((s) => !gone.has(s.id));
        for (const s of draft.sections) {
          if (s.link && gone.has(s.link.fromSectionId)) s.link = undefined;
        }
        return draft;
      });
    },

    reorderSections(fromIndex, toIndex) {
      if (fromIndex === toIndex) return;
      const cur = get().project;
      if (cur.sections[fromIndex]?.locked) return;
      commit((draft) => {
        const list = draft.sections;
        if (fromIndex < 0 || fromIndex >= list.length || toIndex < 0 || toIndex >= list.length) {
          return draft;
        }
        const [moved] = list.splice(fromIndex, 1);
        if (moved) list.splice(toIndex, 0, moved);
        return draft;
      });
    },

    moveSectionBy(sectionId, delta) {
      const idx = findIndex(get().project, sectionId);
      if (idx < 0) return;
      get().reorderSections(idx, Math.max(0, Math.min(get().project.sections.length - 1, idx + delta)));
    },

    setSectionLabel(sectionId, label) {
      commit((draft) => {
        const sec = draft.sections.find((s) => s.id === sectionId);
        if (sec) sec.label = label.trim() ? label.trim().slice(0, 80) : undefined;
        return draft;
      }, true, `lbl:${sectionId}`);
    },

    toggleSectionLock(sectionId) {
      commit((draft) => {
        const sec = draft.sections.find((s) => s.id === sectionId);
        if (sec) sec.locked = !sec.locked;
        return draft;
      });
    },

    setSectionLink(sectionId, link) {
      commit((draft) => {
        const sec = draft.sections.find((s) => s.id === sectionId);
        if (!sec) return draft;
        if (!link || link.fromSectionId === sectionId) {
          sec.link = undefined;
          return draft;
        }
        // Chặn vòng lặp: nguồn không được (gián tiếp) liên kết ngược về section này
        let cursor: SectionInstance | undefined = draft.sections.find((s) => s.id === link.fromSectionId);
        for (let hop = 0; cursor && hop < 16; hop += 1) {
          if (cursor.id === sectionId) return draft;
          cursor = cursor.link ? draft.sections.find((s) => s.id === cursor!.link!.fromSectionId) : undefined;
        }
        sec.link = link.media || link.duration ? link : undefined;
        return draft;
      });
    },

    addAsset(asset) {
      commit(
        (draft) => {
          draft.assets = { ...draft.assets, [asset.id]: asset };
          return draft;
        },
        false,
      );
    },

    removeAsset(assetId) {
      const asset = get().project.assets[assetId];
      if (asset && !asset.isDemo) {
        deleteAssetBlob(assetId).catch(() => {});
      }
      commit((draft) => {
        const nextAssets = { ...draft.assets };
        delete nextAssets[assetId];
        draft.assets = nextAssets;
        for (const sec of draft.sections) {
          for (const [slotKey, val] of Object.entries(sec.slots)) {
            if (val === assetId) sec.slots[slotKey] = null;
          }
          if (sec.mediaLists) {
            for (const [listKey, list] of Object.entries(sec.mediaLists)) {
              sec.mediaLists[listKey] = list.filter((id) => id !== assetId);
            }
          }
        }
        return draft;
      });
    },

    applyParamToSections(key, value, scope) {
      let count = 0;
      commit((draft) => {
        for (const sec of draft.sections) {
          if (scope.typeId && sec.typeId !== scope.typeId) continue;
          if (scope.templateId && sectionTemplateId(draft, sec) !== scope.templateId) continue;
          if (!(key in sec.params)) continue;
          sec.params[key] = value;
          count += 1;
        }
        return draft;
      });
      return count;
    },

    applyParamsToSections(sectionIds, params) {
      commit((draft) => {
        for (const sec of draft.sections) {
          if (!sectionIds.includes(sec.id)) continue;
          for (const [k, v] of Object.entries(params)) if (k in sec.params) sec.params[k] = JSON.parse(JSON.stringify(v));
        }
        return draft;
      });
    },

    applyBrandKit(kit, includeSections) {
      commit((draft) => applyBrandKit(draft, kit, includeSections));
    },

    setAudio(audio) {
      commit((draft) => {
        if (audio) draft.audio = audio;
        else delete draft.audio;
        return draft;
      });
    },

    updateAudio(patch) {
      commit((draft) => {
        if (draft.audio) draft.audio = { ...draft.audio, ...patch };
        return draft;
      }, true, 'audio');
    },

    applyBpm(bpm, fit) {
      commit((draft) => {
        const apply = (tid: string, target: Record<string, unknown>) => {
          const defaults = getTemplateById(tid).defaultGlobalParams as Record<string, unknown>;
          if ('bpm' in defaults) target.bpm = bpm;
          if ('snapToBeat' in defaults) target.snapToBeat = true;
        };
        apply(draft.templateId, draft.globalParams);
        for (const [tid, params] of Object.entries(draft.templateParams ?? {})) apply(tid, params);
        if (fit) {
          for (const sec of draft.sections) {
            if (sec.locked || sec.link?.duration) continue;
            sec.duration = quantizeToHalfBeat(sec.duration, bpm, getSectionDef(draft, sec));
          }
        }
        return draft;
      });
    },

    undo() {
      const { past, project, future } = get();
      if (past.length === 0) return;
      lastCoalesceKey = null;
      const previous = past[past.length - 1]!;
      scheduleIdbPersist(previous);
      set({
        project: previous,
        past: past.slice(0, -1),
        future: [project, ...future],
      });
    },

    redo() {
      const { past, project, future } = get();
      if (future.length === 0) return;
      lastCoalesceKey = null;
      const next = future[0]!;
      scheduleIdbPersist(next);
      set({
        project: next,
        past: [...past, project],
        future: future.slice(1),
      });
    },
  };
});
