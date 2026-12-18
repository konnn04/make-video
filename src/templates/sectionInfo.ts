import { extractSchemaFields } from '@/engine/schema/fieldMeta';
import type { IssueSeverity } from '@/engine/timeline/links';
import type { Project } from '@/engine/types';
import { sectionTemplateId, templateIdsInUse } from './mix';
import { getTemplateById } from './registry';

export interface SectionInfo {
  /** Điều kiện / yêu cầu để dùng (hiện ở khung chi tiết khi rê chuột). */
  facts: string[];
  issues: { severity: IssueSeverity; message: string }[];
  /** Không thể thêm (vd. section chỉ dùng 1 lần đã có). */
  blocked: boolean;
  is3d: boolean;
  worst: IssueSeverity | null;
}

/** Mô tả điều kiện dùng một loại section và các xung đột nếu chèn nó sau `afterSectionId`. */
export function describeSection(
  project: Project,
  templateId: string,
  typeId: string,
  afterSectionId: string | null,
): SectionInfo {
  const tpl = getTemplateById(templateId);
  const def = tpl.sectionTypes[typeId];
  const facts: string[] = [];
  const issues: SectionInfo['issues'] = [];
  if (!def) return { facts, issues, blocked: true, is3d: false, worst: 'conflict' };

  const is3d = (tpl.renderBackend ?? tpl.backend ?? 'pixi') === 'three';

  // --- yêu cầu
  if (def.visibleSlots) facts.push('Ảnh/video: tuỳ số layer ảnh bạn thêm (tối đa 6)');
  else if (def.slots.length === 0 && !def.listSlots?.length) facts.push('Không cần ảnh/video');
  else {
    const req = def.slots.filter((s) => s.required).length;
    const list = def.listSlots?.[0];
    facts.push(
      list
        ? `Danh sách ảnh: ${list.minCount}–${list.maxCount}`
        : `Ảnh/video: ${req > 0 ? `${req} bắt buộc` : 'không bắt buộc'} / ${def.slots.length} ô`,
    );
  }
  const fields = extractSchemaFields(def.schema).filter((f) => f.meta.control !== 'hidden');
  const texts = fields.filter((f) => f.meta.control === 'text' || f.meta.control === 'textarea').length;
  const colors = fields.filter((f) => f.meta.control === 'color').length;
  const parts = [texts ? `${texts} ô chữ` : '', colors ? `${colors} màu` : '', `${fields.length} tuỳ chọn`].filter(Boolean);
  facts.push(`Chỉnh được: ${parts.join(' · ')}`);
  facts.push(`Thời lượng: ${def.minDuration}–${def.maxDuration}s (mặc định ${def.defaultDuration}s)`);
  facts.push(def.repeatable ? 'Dùng được nhiều lần' : 'Chỉ dùng 1 lần trong dự án');
  if (def.role === 'intro') facts.push('Vai trò: mở đầu — nên đứng đầu cụm');
  if (def.role === 'outro') facts.push('Vai trò: kết — nên đứng cuối cụm');
  if (is3d) facts.push('Mẫu 3D: cấu trúc cố định, các section 3D phải nằm liền nhau');

  // --- vị trí chèn
  const afterIdx = afterSectionId ? project.sections.findIndex((s) => s.id === afterSectionId) : -1;
  const at = afterIdx >= 0 ? afterIdx + 1 : project.sections.length;
  const prev = project.sections[at - 1];
  const next = project.sections[at];
  const same = (s: typeof prev) => Boolean(s && sectionTemplateId(project, s) === templateId);
  const ownCount = project.sections.filter((s) => sectionTemplateId(project, s) === templateId).length;

  let blocked = false;
  if (!def.repeatable && project.sections.some((s) => s.typeId === typeId && sectionTemplateId(project, s) === templateId)) {
    blocked = true;
    issues.push({ severity: 'conflict', message: 'Đã có section này trong dự án (chỉ dùng 1 lần).' });
  }
  if (is3d && ownCount > 0 && !same(prev) && !same(next)) {
    issues.push({ severity: 'conflict', message: 'Sẽ tách mẫu 3D thành nhiều đoạn → cảnh 3D dựng lại, mở đầu/kết bị lặp.' });
  }
  if (def.role === 'intro' && same(prev)) issues.push({ severity: 'warn', message: 'Mở đầu nhưng phía trước là section cùng mẫu.' });
  if (def.role === 'outro' && same(next)) issues.push({ severity: 'warn', message: 'Kết thúc nhưng phía sau còn section cùng mẫu.' });

  const used = templateIdsInUse(project);
  if (!used.includes(templateId)) {
    issues.push({ severity: 'info', message: `Thêm mẫu mới “${tpl.name}”: có bộ tham số chung riêng (tab riêng ở Cài đặt chung).` });
  }
  const tplBpm = (tpl.defaultGlobalParams as Record<string, unknown>).bpm;
  const refBpm = project.audio?.bpm ?? (typeof project.globalParams.bpm === 'number' ? project.globalParams.bpm : null);
  if (typeof tplBpm === 'number' && refBpm !== null && !used.includes(templateId) && Math.abs(tplBpm - refBpm) > 0.6) {
    issues.push({ severity: 'warn', message: `Mẫu mặc định ${tplBpm} BPM, dự án đang ${refBpm} BPM — dùng “Khớp BPM” sau khi thêm.` });
  }
  const needsMedia = def.slots.some((s) => s.required) || Boolean(def.listSlots?.length);
  if (needsMedia && Object.keys(project.assets).length === 0) {
    issues.push({ severity: 'warn', message: 'Thư viện chưa có ảnh/video để điền.' });
  }

  const order = { conflict: 0, warn: 1, info: 2 } as const;
  const worst = issues.length ? issues.reduce((a, b) => (order[b.severity] < order[a.severity] ? b : a)).severity : null;
  return { facts, issues, blocked, is3d, worst };
}
