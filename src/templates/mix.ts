import { computeTimeline } from '@/engine/timeline/timeline';
import { resolveProjectLinks, validateSections, type SectionIssue } from '@/engine/timeline/links';
import type {
  Project,
  SectionInstance,
  SectionTypeDefinition,
  TemplateDefinition,
} from '@/engine/types';
import { getTemplateById, TEMPLATE_REGISTRY } from './registry';

/** Template sở hữu một section (section cũ không có templateId => template chính của dự án). */
export function sectionTemplateId(project: Pick<Project, 'templateId'>, sec: SectionInstance): string {
  return sec.templateId ?? project.templateId;
}

export function getSectionTemplate(
  project: Pick<Project, 'templateId'>,
  sec: SectionInstance,
): TemplateDefinition {
  return getTemplateById(sectionTemplateId(project, sec));
}

export function getSectionDef(
  project: Pick<Project, 'templateId'>,
  sec: SectionInstance,
): SectionTypeDefinition | undefined {
  return getSectionTemplate(project, sec).sectionTypes[sec.typeId];
}

/** Danh sách templateId đang dùng, theo thứ tự xuất hiện đầu tiên trên timeline. */
export function templateIdsInUse(project: Project): string[] {
  const out: string[] = [];
  for (const s of project.sections) {
    const id = sectionTemplateId(project, s);
    if (!out.includes(id)) out.push(id);
  }
  if (out.length === 0) out.push(project.templateId);
  return out;
}

export function isMixedProject(project: Project): boolean {
  return templateIdsInUse(project).length > 1;
}

/** Khoá phiên dựng: đổi khi tập template thay đổi (đơn lẻ = id template, trộn = "mix:a+b"). */
export function sessionKeyOf(project: Project): string {
  const ids = templateIdsInUse(project);
  return ids.length > 1 ? `mix:${[...ids].sort().join('+')}` : ids[0]!;
}

/** Tham số chung của một template trong dự án (template chính dùng project.globalParams). */
export function getTemplateGlobalParams(project: Project, templateId: string): Record<string, unknown> {
  if (templateId === project.templateId) return project.globalParams;
  const tpl = getTemplateById(templateId);
  return { ...tpl.defaultGlobalParams, ...(project.templateParams?.[templateId] ?? {}) };
}

/** Project "hiệu lực" sau khi áp ràng buộc liên kết giữa các section. */
export function resolveProject(project: Project): Project {
  return resolveProjectLinks(project, (s) => getSectionDef(project, s));
}

/**
 * Kiểm tra tương thích khi trộn: lỗi dữ liệu (thiếu media, liên kết hỏng...) + xung đột giữa các template
 * (template 3D bị cắt đôi, lệch BPM, quá nhiều phông chữ, nhạc ngắn hơn video).
 */
export function validateProject(project: Project): SectionIssue[] {
  const issues = validateSections(project, {
    defOf: (s) => getSectionDef(project, s),
    templateIdOf: (s) => sectionTemplateId(project, s),
  });
  const secs = project.sections;
  if (secs.length === 0) return issues;
  const tids = secs.map((s) => sectionTemplateId(project, s));

  // 1) Template 3D có cấu trúc cố định: phải nằm liền một cụm
  const runs = new Map<string, number[]>();
  tids.forEach((tid, i) => {
    if (i === 0 || tids[i - 1] !== tid) runs.set(tid, [...(runs.get(tid) ?? []), i]);
  });
  for (const [tid, starts] of runs) {
    const tpl = getTemplateById(tid);
    if ((tpl.renderBackend ?? tpl.backend ?? 'pixi') !== 'three' || starts.length < 2) continue;
    for (const idx of starts.slice(1)) {
      issues.push({
        sectionId: secs[idx]!.id,
        kind: 'split-3d',
        severity: 'conflict',
        message: `Mẫu 3D “${tpl.name}” bị cắt thành ${starts.length} đoạn: mỗi đoạn dựng lại cảnh 3D (mở đầu/kết lặp). Hãy gom các section 3D liền nhau.`,
      });
    }
  }

  // 2) BPM: các template đang dùng (và nhạc) nên cùng nhịp
  const used = templateIdsInUse(project);
  const bpmOf = (tid: string): number | null => {
    const g: Record<string, unknown> =
      tid === project.templateId
        ? project.globalParams
        : { ...getTemplateById(tid).defaultGlobalParams, ...(project.templateParams?.[tid] ?? {}) };
    return typeof g.bpm === 'number' ? g.bpm : null;
  };
  const ref = project.audio?.bpm ?? null;
  const bpms = used.flatMap((tid) => {
    const v = bpmOf(tid);
    return v === null ? [] : [[tid, v] as const];
  });
  const target = ref ?? bpms[0]?.[1] ?? null;
  if (target !== null) {
    for (const [tid, bpm] of bpms) {
      if (Math.abs(bpm - target) <= 0.6) continue;
      issues.push({
        sectionId: secs[tids.indexOf(tid)]!.id,
        kind: 'bpm-mismatch',
        severity: 'warn',
        message: `${getTemplateById(tid).name}: ${bpm} BPM ≠ ${ref !== null ? 'nhạc' : 'mẫu đầu'} (${target}). Dùng nút “Khớp BPM” ở thanh nhạc.`,
      });
    }
  }

  // 3) Quá nhiều phông chữ
  const fonts = new Set<string>();
  for (const tid of used) {
    const g: Record<string, unknown> =
      tid === project.templateId ? project.globalParams : (project.templateParams?.[tid] ?? {});
    for (const [k, v] of Object.entries(g)) if (/font/i.test(k) && typeof v === 'string') fonts.add(v);
  }
  if (fonts.size > 3) {
    issues.push({
      sectionId: secs[0]!.id,
      kind: 'font-clash',
      severity: 'info',
      message: `Đang dùng ${fonts.size} phông khác nhau (${[...fonts].join(', ')}) — nên gom về ≤ 3 để đồng bộ.`,
    });
  }

  // 4) Nhạc ngắn hơn video
  if (project.audio) {
    const total = computeTimeline(secs).totalDuration;
    const audioEnd = project.audio.start + project.audio.duration - project.audio.trimStart;
    if (audioEnd < total - 0.25) {
      issues.push({
        sectionId: secs[secs.length - 1]!.id,
        kind: 'audio-short',
        severity: 'warn',
        message: `Nhạc hết ở ${audioEnd.toFixed(1)}s, video dài ${total.toFixed(1)}s.`,
      });
    }
  }
  return issues;
}

/** Mọi loại section có thể thêm vào dự án, nhóm theo template. */
export function listAddableSections(): {
  template: TemplateDefinition;
  items: { typeId: string; def: SectionTypeDefinition }[];
}[] {
  return TEMPLATE_REGISTRY.map((template) => ({
    template,
    items: Object.entries(template.sectionTypes).map(([typeId, def]) => ({ typeId, def })),
  }));
}
