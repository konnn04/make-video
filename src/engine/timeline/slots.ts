import type { SectionInstance, SectionTypeDefinition, SlotDefinition } from '@/engine/types';

/** Các slot đang thực sự dùng của section (mẫu thường: tất cả; mẫu tự do: chỉ slot có layer ảnh). */
export function activeSlots(
  def: Pick<SectionTypeDefinition, 'slots' | 'visibleSlots'> | undefined,
  section: Pick<SectionInstance, 'params'>,
): SlotDefinition[] {
  if (!def) return [];
  if (!def.visibleSlots) return def.slots;
  const ids = new Set(def.visibleSlots(section.params));
  return def.slots.filter((s) => ids.has(s.id));
}
