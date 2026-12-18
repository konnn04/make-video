import type { AssetKind, Project, SectionInstance, SectionTypeDefinition } from '@/engine/types';
import { clamp } from '@/lib/math';
import { activeSlots } from './slots';

export type SectionDefResolver = (section: SectionInstance) => SectionTypeDefinition | undefined;

const RESOLVE_CACHE = new WeakMap<Project, Map<SectionDefResolver, Project>>();

/**
 * Áp dụng ràng buộc giữa các section (media đi theo / độ dài đi theo) và trả về Project "hiệu lực"
 * dùng cho dựng hình & xuất video. Thuần (pure) + cache theo tham chiếu nên rất rẻ khi gọi mỗi frame.
 * Project gốc không bị sửa.
 */
export function resolveProjectLinks(project: Project, defOf: SectionDefResolver): Project {
  if (!project.sections.some((s) => s.link)) return project;

  let perResolver = RESOLVE_CACHE.get(project);
  const cached = perResolver?.get(defOf);
  if (cached) return cached;

  const byId = new Map(project.sections.map((s) => [s.id, s] as const));
  const sections = project.sections.map((s) => ({ ...s }));
  const resolved = new Map<string, SectionInstance>();
  for (const s of sections) resolved.set(s.id, s);

  // Lặp vài lượt để chuỗi liên kết (A -> B -> C) ổn định; giới hạn lượt để chặn vòng lặp.
  for (let pass = 0; pass < 4; pass += 1) {
    let changed = false;
    for (const sec of sections) {
      const link = sec.link;
      if (!link || link.fromSectionId === sec.id || !byId.has(link.fromSectionId)) continue;
      const src = resolved.get(link.fromSectionId)!;
      const def = defOf(sec);

      if (link.duration) {
        const next = clamp(src.duration, def?.minDuration ?? 0.3, def?.maxDuration ?? 120);
        if (Math.abs(next - sec.duration) > 1e-6) {
          sec.duration = next;
          changed = true;
        }
      }

      if (link.media && def) {
        const srcAssets = Object.values(src.slots).filter((v): v is string => Boolean(v));
        const nextSlots = { ...sec.slots };
        for (const slot of def.slots) {
          const direct = src.slots[slot.id];
          const picked =
            direct && project.assets[direct]
              ? direct
              : srcAssets.find((id) => {
                  const kind = project.assets[id]?.kind as AssetKind | undefined;
                  return kind ? slot.accepts.includes(kind) : false;
                });
          if (picked && nextSlots[slot.id] !== picked) {
            nextSlots[slot.id] = picked;
            changed = true;
          }
        }
        sec.slots = nextSlots;
      }
    }
    if (!changed) break;
  }

  const out: Project = { ...project, sections };
  if (!perResolver) {
    perResolver = new Map();
    RESOLVE_CACHE.set(project, perResolver);
  }
  perResolver.set(defOf, out);
  return out;
}

export type IssueSeverity = 'conflict' | 'warn' | 'info';

export interface SectionIssue {
  sectionId: string;
  kind:
    | 'missing-media'
    | 'broken-link'
    | 'role'
    | 'duplicate'
    | 'split-3d'
    | 'bpm-mismatch'
    | 'font-clash'
    | 'audio-short';
  /** conflict = nhiều khả năng sai/vỡ; warn = nên xem lại; info = gợi ý. */
  severity: IssueSeverity;
  message: string;
}

export interface IssueContext {
  defOf: SectionDefResolver;
  templateIdOf: (s: SectionInstance) => string;
}

/** Ràng buộc mềm: media bắt buộc còn trống, liên kết hỏng, vị trí intro/outro, trùng section không lặp được. */
export function validateSections(project: Project, ctx: IssueContext): SectionIssue[] {
  const issues: SectionIssue[] = [];
  const ids = new Set(project.sections.map((s) => s.id));
  const seenNonRepeatable = new Set<string>();

  project.sections.forEach((sec, i) => {
    const def = ctx.defOf(sec);
    if (!def) return;

    for (const slot of activeSlots(def, sec)) {
      if ((slot.required || def.visibleSlots) && !sec.slots[slot.id]) {
        issues.push({
          sectionId: sec.id,
          kind: 'missing-media',
          severity: 'warn',
          message: `Thiếu media: ${slot.label}`,
        });
        break;
      }
    }

    if (sec.link && !ids.has(sec.link.fromSectionId)) {
      issues.push({ sectionId: sec.id, kind: 'broken-link', severity: 'conflict', message: 'Section nguồn đã bị xoá' });
    }

    const tid = ctx.templateIdOf(sec);
    if (!def.repeatable) {
      const key = `${tid}:${sec.typeId}`;
      if (seenNonRepeatable.has(key)) {
        issues.push({ sectionId: sec.id, kind: 'duplicate', severity: 'conflict', message: 'Section này chỉ nên dùng 1 lần' });
      }
      seenNonRepeatable.add(key);
    }

    if (def.role === 'intro') {
      const prev = project.sections[i - 1];
      if (prev && ctx.templateIdOf(prev) === tid) {
        issues.push({ sectionId: sec.id, kind: 'role', severity: 'warn', message: 'Mở đầu nên đứng đầu cụm' });
      }
    }
    if (def.role === 'outro') {
      const next = project.sections[i + 1];
      if (next && ctx.templateIdOf(next) === tid) {
        issues.push({ sectionId: sec.id, kind: 'role', severity: 'warn', message: 'Kết thúc nên đứng cuối cụm' });
      }
    }
  });

  return issues;
}
