'use client';

import { useMemo, useState } from 'react';
import { Link2, Lock, Unlock, X } from 'lucide-react';
import { extractSchemaFields, type ExtractedField } from '@/engine/schema/fieldMeta';
import { useProjectStore } from '@/store/projectStore';
import { useUiStore } from '@/store/uiStore';
import { getSectionDef, getSectionTemplate, sectionTemplateId, templateIdsInUse } from '@/templates/mix';
import { getTemplateById } from '@/templates/registry';
import { BrandKitBar, SectionPresetBar } from './PresetBars';
import { SchemaFieldControl } from './SchemaFieldControl';
import { projectPalette, SectionParts } from './SectionParts';

function groupFields(fields: ExtractedField[]): [string, ExtractedField[]][] {
  const map = new Map<string, ExtractedField[]>();
  for (const f of fields) {
    if (f.meta.control === 'hidden') continue;
    const g = f.meta.group ?? 'Chung';
    map.set(g, [...(map.get(g) ?? []), f]);
  }
  return [...map.entries()];
}

export function InspectorPanel() {
  const project = useProjectStore((s) => s.project);
  const updateGlobalParam = useProjectStore((s) => s.updateGlobalParam);
  const updateTemplateParam = useProjectStore((s) => s.updateTemplateParam);
  const toggleLock = useProjectStore((s) => s.toggleSectionLock);
  const selectedSectionId = useUiStore((s) => s.selectedSectionId);
  const selectSection = useUiStore((s) => s.selectSection);
  const [globalTplId, setGlobalTplId] = useState<string | null>(null);

  const used = useMemo(() => templateIdsInUse(project), [project]);
  const section = useMemo(() => project.sections.find((s) => s.id === selectedSectionId) ?? null, [project.sections, selectedSectionId]);
  const def = section ? getSectionDef(project, section) : undefined;
  const palette = useMemo(() => projectPalette(project), [project]);

  const gTpl = getTemplateById(globalTplId && used.includes(globalTplId) ? globalTplId : project.templateId);
  const isPrimary = gTpl.id === project.templateId;
  const gValues: Record<string, unknown> = isPrimary
    ? project.globalParams
    : { ...gTpl.defaultGlobalParams, ...(project.templateParams?.[gTpl.id] ?? {}) };
  const globalGroups = useMemo(() => groupFields(extractSchemaFields(gTpl.globalSchema)), [gTpl.globalSchema]);

  return (
    <aside aria-label="Inspector" className="flex h-full w-80 shrink-0 flex-col border-l border-white/[0.08] bg-[#12151E]">
      <div className="flex h-9 shrink-0 items-center gap-1 border-b border-white/[0.08] px-3">
        <h2 className="min-w-0 flex-1 truncate text-xs font-semibold text-slate-200">
          {section && def ? section.label || def.label : 'Chung'}
        </h2>
        {section && def && (
          <>
            <SectionPresetBar section={section} def={def} templateId={sectionTemplateId(project, section)} />
            <button
              type="button"
              title={section.locked ? 'Mở khoá' : 'Khoá section'}
              aria-label="Khoá"
              onClick={() => toggleLock(section.id)}
              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded text-slate-400 hover:bg-white/10 hover:text-white"
            >
              {section.locked ? <Lock className="h-3.5 w-3.5 text-amber-300" /> : <Unlock className="h-3.5 w-3.5" />}
            </button>
            {section.link && <span title="Đang liên kết"><Link2 className="h-3.5 w-3.5 text-sky-300" /></span>}
            <button type="button" aria-label="Về cài đặt chung" title="Về cài đặt chung" onClick={() => selectSection(null)} className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded text-slate-400 hover:bg-white/10 hover:text-white">
              <X className="h-3.5 w-3.5" />
            </button>
          </>
        )}
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-3">
        {!section || !def ? (
          <>
            {used.length > 1 && (
              <div className="flex flex-wrap gap-1">
                {used.map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setGlobalTplId(id)}
                    className={`cursor-pointer rounded px-2 py-1 text-[11px] ${id === gTpl.id ? 'bg-blue-600 text-white' : 'bg-white/5 text-slate-300 hover:bg-white/10'}`}
                  >
                    {getTemplateById(id).name}
                  </button>
                ))}
              </div>
            )}
            <BrandKitBar project={project} />
            {globalGroups.map(([name, fields]) => (
              <div key={name} className="space-y-2.5 border-b border-white/[0.06] pb-3 last:border-b-0">
                <h3 className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">{name}</h3>
                {fields.map((f) => (
                  <SchemaFieldControl
                    key={f.key}
                    field={f}
                    value={gValues[f.key]}
                    palette={palette}
                    onChange={(v) => (isPrimary ? updateGlobalParam(f.key, v) : updateTemplateParam(gTpl.id, f.key, v))}
                  />
                ))}
              </div>
            ))}
          </>
        ) : (
          <SectionParts project={project} section={section} def={def} templateId={getSectionTemplate(project, section).id} />
        )}
      </div>
    </aside>
  );
}
