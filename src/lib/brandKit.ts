import { extractSchemaFields } from '@/engine/schema/fieldMeta';
import type { Project } from '@/engine/types';
import { createId } from '@/lib/ids';
import { getSectionTemplate, templateIdsInUse } from '@/templates/mix';
import { getTemplateById } from '@/templates/registry';

/**
 * Bộ nhận diện dùng chung (màu + phông) và preset tham số section — lưu localStorage nên dùng được ở mọi dự án.
 * Mỗi tham số màu của template được gán một "vai" (nền / chữ / nhấn / phụ) theo tên khoá, nhờ đó
 * một bộ màu áp được cho mọi template mà không cần biết tên từng tham số.
 */
export type ColorRole = 'bg' | 'text' | 'accent' | 'accent2';

export interface BrandKit {
  id: string;
  name: string;
  bg: string;
  text: string;
  accent: string;
  accent2: string;
  font: string;
  savedAt: number;
}

export function roleOfKey(key: string): ColorRole | null {
  const k = key.toLowerCase();
  if (/(bg|background|backdrop|nen)/.test(k)) return 'bg';
  if (/(text|title|fg|caption|label|font.?color)/.test(k)) return 'text';
  if (/(secondary|second|alt|circle|shadow|accent2)/.test(k)) return 'accent2';
  if (/(accent|highlight|brand|primary|main|color)/.test(k)) return 'accent';
  return null;
}

const KIT_KEY = 'templatestudio.brandKits.v1';
const PRESET_KEY = 'templatestudio.sectionPresets.v1';

function read<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? (JSON.parse(raw) as T[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
function write(key: string, items: unknown[]): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(items));
    return true;
  } catch {
    return false;
  }
}

export const loadKits = () => read<BrandKit>(KIT_KEY);
export function saveKit(kit: Omit<BrandKit, 'id' | 'savedAt'>): BrandKit {
  const full: BrandKit = { ...kit, id: createId('kit'), savedAt: Date.now() };
  write(KIT_KEY, [full, ...loadKits()].slice(0, 30));
  return full;
}
export function removeKit(id: string): void {
  write(KIT_KEY, loadKits().filter((k) => k.id !== id));
}

/** Lấy bộ màu/phông hiện đang dùng từ tham số chung của template chính. */
export function captureKit(project: Project, name: string): Omit<BrandKit, 'id' | 'savedAt'> {
  const tpl = getTemplateById(project.templateId);
  const kit: Omit<BrandKit, 'id' | 'savedAt'> = {
    name,
    bg: '#111111',
    text: '#FFFFFF',
    accent: '#3B82F6',
    accent2: '#F59E0B',
    font: 'Plus Jakarta Sans',
  };
  const seen = new Set<ColorRole>();
  for (const f of extractSchemaFields(tpl.globalSchema)) {
    const v = project.globalParams[f.key] ?? f.defaultValue;
    if (f.meta.control === 'font' && typeof v === 'string') kit.font = v;
    if (f.meta.control === 'color' && typeof v === 'string') {
      const role = roleOfKey(f.key);
      if (role && !seen.has(role)) {
        seen.add(role);
        kit[role] = v;
      }
    }
  }
  return kit;
}

function patchValues(
  schemaFields: ReturnType<typeof extractSchemaFields>,
  target: Record<string, unknown>,
  kit: BrandKit,
): void {
  for (const f of schemaFields) {
    if (f.meta.control === 'font') target[f.key] = kit.font;
    else if (f.meta.control === 'color') {
      const role = roleOfKey(f.key);
      if (role) target[f.key] = kit[role];
    }
  }
}

/** Áp bộ nhận diện: tham số chung của mọi template đang dùng; `includeSections` áp luôn cho từng section. */
export function applyBrandKit(draft: Project, kit: BrandKit, includeSections: boolean): Project {
  for (const tid of templateIdsInUse(draft)) {
    const tpl = getTemplateById(tid);
    const fields = extractSchemaFields(tpl.globalSchema);
    if (tid === draft.templateId) patchValues(fields, draft.globalParams, kit);
    else {
      const target = { ...(draft.templateParams?.[tid] ?? tpl.defaultGlobalParams) };
      patchValues(fields, target, kit);
      draft.templateParams = { ...(draft.templateParams ?? {}), [tid]: target };
    }
  }
  if (includeSections) {
    for (const sec of draft.sections) {
      const def = getSectionTemplate(draft, sec).sectionTypes[sec.typeId];
      if (def) patchValues(extractSchemaFields(def.schema), sec.params, kit);
    }
  }
  return draft;
}

export interface SectionPreset {
  id: string;
  name: string;
  templateId: string;
  typeId: string;
  params: Record<string, unknown>;
  savedAt: number;
}

export const loadSectionPresets = (templateId: string, typeId: string) =>
  read<SectionPreset>(PRESET_KEY).filter((p) => p.templateId === templateId && p.typeId === typeId);

export function saveSectionPreset(templateId: string, typeId: string, name: string, params: Record<string, unknown>): SectionPreset {
  const preset: SectionPreset = {
    id: createId('pre'),
    name,
    templateId,
    typeId,
    params: JSON.parse(JSON.stringify(params)) as Record<string, unknown>,
    savedAt: Date.now(),
  };
  write(PRESET_KEY, [preset, ...read<SectionPreset>(PRESET_KEY)].slice(0, 200));
  return preset;
}

export function removeSectionPreset(id: string): void {
  write(PRESET_KEY, read<SectionPreset>(PRESET_KEY).filter((p) => p.id !== id));
}
