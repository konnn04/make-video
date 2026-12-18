'use client';

import { useRef } from 'react';
import {
  Cpu,
  Download,
  FolderOpen,
  LayoutTemplate,
  Redo2,
  Save,
  Undo2,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { validateProjectJson } from '@/engine/schema/projectSchema';
import { t } from '@/lib/i18n';
import { useProjectStore } from '@/store/projectStore';
import { useUiStore } from '@/store/uiStore';

export function TopBar() {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const project = useProjectStore((s) => s.project);
  const pastCount = useProjectStore((s) => s.past.length);
  const futureCount = useProjectStore((s) => s.future.length);
  const renameProject = useProjectStore((s) => s.renameProject);
  const loadProjectObject = useProjectStore((s) => s.loadProjectObject);
  const undo = useProjectStore((s) => s.undo);
  const redo = useProjectStore((s) => s.redo);

  const locale = useUiStore((s) => s.locale);
  const toggleLocale = useUiStore((s) => s.toggleLocale);
  const setGalleryOpen = useUiStore((s) => s.setGalleryOpen);
  const setExportOpen = useUiStore((s) => s.setExportOpen);
  const setSystemCheckOpen = useUiStore((s) => s.setSystemCheckOpen);
  const selectSection = useUiStore((s) => s.selectSection);
  const setCurrentTime = useUiStore((s) => s.setCurrentTime);
  const setStatusBanner = useUiStore((s) => s.setStatusBanner);

  const handleSaveJson = () => {
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.name.replace(/[^a-zA-Z0-9_-]+/g, '_') || 'project'}.templatestudio.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const handleOpenJson = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = validateProjectJson(JSON.parse(text));
      if (!parsed.ok) {
        setStatusBanner({ kind: 'error', message: parsed.error });
        return;
      }
      loadProjectObject(parsed.project);
      selectSection(null);
      setCurrentTime(0);
      setStatusBanner(null);
    } catch {
      setStatusBanner({
        kind: 'error',
        message: 'Không thể đọc tệp dự án .json. Hãy kiểm tra định dạng tệp.',
      });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <header className="flex h-13 shrink-0 items-center justify-between gap-4 border-b border-white/[0.08] bg-[#12151E] px-4">
      <div className="flex items-center gap-3 min-w-0">
        <span className="text-sm font-bold tracking-tight text-white whitespace-nowrap shrink-0">
          {t(locale, 'appName')}
        </span>

        <span className="text-white/20" aria-hidden="true">
          /
        </span>

        <input
          type="text"
          aria-label={t(locale, 'projectNameLabel')}
          value={project.name}
          onChange={(ev) => renameProject(ev.target.value)}
          className="h-7 w-44 rounded border border-transparent bg-transparent px-2 text-xs font-medium text-slate-200 hover:border-white/10 focus:border-blue-500 focus:bg-[#0B0D12] focus:outline-none"
        />
      </div>

      <nav className="flex items-center gap-1.5 overflow-x-auto">
        <Button variant="ghost" size="sm" onClick={() => setGalleryOpen(true)}>
          <LayoutTemplate className="h-3.5 w-3.5" />
          {t(locale, 'templatesBtn')}
        </Button>

        <Button variant="ghost" size="sm" onClick={() => setSystemCheckOpen(true)}>
          <Cpu className="h-3.5 w-3.5" />
          {t(locale, 'systemCheckBtn')}
        </Button>

        <div className="mx-1 h-4 w-px bg-white/10" aria-hidden="true" />

        <Button
          variant="ghost"
          size="sm"
          disabled={pastCount === 0}
          aria-label={t(locale, 'undo')}
          title={t(locale, 'undo')}
          onClick={undo}
        >
          <Undo2 className="h-3.5 w-3.5" />
        </Button>

        <Button
          variant="ghost"
          size="sm"
          disabled={futureCount === 0}
          aria-label={t(locale, 'redo')}
          title={t(locale, 'redo')}
          onClick={redo}
        >
          <Redo2 className="h-3.5 w-3.5" />
        </Button>

        <div className="mx-1 h-4 w-px bg-white/10" aria-hidden="true" />

        <Button variant="ghost" size="sm" onClick={handleSaveJson}>
          <Save className="h-3.5 w-3.5" />
          {t(locale, 'saveJson')}
        </Button>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(ev) => void handleOpenJson(ev.target.files?.[0])}
        />
        <Button variant="ghost" size="sm" onClick={() => fileInputRef.current?.click()}>
          <FolderOpen className="h-3.5 w-3.5" />
          {t(locale, 'openJson')}
        </Button>

        <Button
          variant="ghost"
          size="sm"
          onClick={toggleLocale}
          aria-label="Chuyển ngôn ngữ / Switch language"
          className="font-mono text-[11px]"
        >
          {t(locale, 'languageToggle')}
        </Button>
      </nav>

      <div className="flex items-center shrink-0">
        <Button variant="primary" size="md" onClick={() => setExportOpen(true)}>
          <Download className="h-3.5 w-3.5" />
          {t(locale, 'exportMp4')}
        </Button>
      </div>
    </header>
  );
}
