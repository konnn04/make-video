import type { AssetMeta, Project, SectionInstance } from '@/engine/types';
import { createId } from '@/lib/ids';

/**
 * Kho section dùng chung giữa mọi dự án (localStorage). Lưu section kèm metadata media đã dùng,
 * nên có thể chèn sang dự án khác chỉ bằng một cú nhấp (blob media nằm chung IndexedDB theo assetId).
 */
const KEY = 'templatestudio.sectionLibrary.v1';

export interface LibraryItem {
  id: string;
  name: string;
  savedAt: number;
  /** Từ dự án nào (chỉ để hiển thị). */
  fromProject: string;
  /** Template sở hữu section (đã chốt, không phụ thuộc dự án nguồn). */
  templateId: string;
  /** Một hoặc nhiều section liên tiếp (giữ nguyên liên kết giữa chúng). */
  sections: SectionInstance[];
  assets: Record<string, AssetMeta>;
}

export function loadLibrary(): LibraryItem[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as LibraryItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persist(items: LibraryItem[]): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(items));
    return true;
  } catch {
    return false;
  }
}

export function saveSectionsToLibrary(project: Project, sectionIds: string[], name?: string): LibraryItem | null {
  const sections = project.sections.filter((s) => sectionIds.includes(s.id));
  if (sections.length === 0) return null;

  const assets: Record<string, AssetMeta> = {};
  const collect = (id: string | null | undefined) => {
    if (id && project.assets[id]) {
      const meta = project.assets[id]!;
      assets[id] = { ...meta };
    }
  };
  for (const s of sections) {
    Object.values(s.slots).forEach(collect);
    Object.values(s.mediaLists ?? {}).forEach((list) => list.forEach(collect));
  }

  const item: LibraryItem = {
    id: createId('lib'),
    name: name?.trim() || sections[0]!.label || sections[0]!.typeId,
    savedAt: Date.now(),
    fromProject: project.name,
    templateId: sections[0]!.templateId ?? project.templateId,
    sections: sections.map((s) => ({ ...JSON.parse(JSON.stringify(s)), templateId: s.templateId ?? project.templateId })),
    assets,
  };
  const next = [item, ...loadLibrary()].slice(0, 200);
  return persist(next) ? item : null;
}

export function removeFromLibrary(id: string): void {
  persist(loadLibrary().filter((i) => i.id !== id));
}
