'use client';

import { useMemo, useRef, useState, type DragEvent } from 'react';
import { AlertTriangle, Film, Image as ImageIcon, Sparkles, Trash2, Upload, Wand2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { getDemoAssetsMetadata } from '@/engine/media/demoAssets';
import { estimateProjectMemoryMb, ingestMediaFile } from '@/engine/media/ingestMedia';
import { t } from '@/lib/i18n';
import { formatBytes, formatTimecode } from '@/lib/utils';
import { useProjectStore } from '@/store/projectStore';
import { useUiStore } from '@/store/uiStore';
import { activeSlots } from '@/engine/timeline/slots';
import { getSectionDef } from '@/templates/mix';

export function MediaLibraryPanel() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const project = useProjectStore((s) => s.project);
  const addAsset = useProjectStore((s) => s.addAsset);
  const removeAsset = useProjectStore((s) => s.removeAsset);
  const assignSlot = useProjectStore((s) => s.assignSlot);
  const autoFillSlots = useProjectStore((s) => s.autoFillSlots);

  const locale = useUiStore((s) => s.locale);
  const selectedSectionId = useUiStore((s) => s.selectedSectionId);
  const activeSlotTarget = useUiStore((s) => s.activeSlotTarget);
  const setActiveSlotTarget = useUiStore((s) => s.setActiveSlotTarget);
  const previewScale = useUiStore((s) => s.previewScale);
  const setPreviewScale = useUiStore((s) => s.setPreviewScale);

  const hasAnySlots = useMemo(
    () => project.sections.some((sec) => (getSectionDef(project, sec)?.slots.length ?? 0) > 0),
    [project],
  );
  const assets = useMemo(() => Object.values(project.assets), [project.assets]);
  const estimatedMb = useMemo(() => estimateProjectMemoryMb(project), [project]);
  const highMemory = estimatedMb > 450;

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploadError(null);
    setIsUploading(true);
    try {
      for (const file of Array.from(fileList)) {
        const meta = await ingestMediaFile(file);
        addAsset(meta);
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Không thể nạp tệp media.');
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSeedDemos = () => {
    const demos = getDemoAssetsMetadata();
    for (const meta of Object.values(demos)) {
      addAsset(meta);
    }
  };

  const handleAssetClickAssign = (assetId: string, kind: 'image' | 'video') => {
    if (activeSlotTarget) {
      assignSlot(activeSlotTarget.sectionId, activeSlotTarget.slotId, assetId);
      setActiveSlotTarget(null);
      return;
    }

    const targetSecId = selectedSectionId ?? project.sections[0]?.id;
    if (!targetSecId) return;
    const section = project.sections.find((s) => s.id === targetSecId);
    if (!section) return;

    const def = getSectionDef(project, section);
    if (!def) return;

    const pool = activeSlots(def, section);
    const compatible =
      pool.find((slot) => slot.accepts.includes(kind) && !section.slots[slot.id]) ??
      pool.find((slot) => slot.accepts.includes(kind));

    if (compatible) {
      assignSlot(section.id, compatible.id, assetId);
    }
  };

  const onDropZone = (ev: DragEvent<HTMLDivElement>) => {
    ev.preventDefault();
    setIsDraggingOver(false);
    void handleFiles(ev.dataTransfer.files);
  };

  return (
    <aside
      aria-label={t(locale, 'mediaTitle')}
      className="flex h-full w-64 shrink-0 flex-col border-r border-white/[0.08] bg-[#12151E]"
    >
      <div className="flex items-center justify-between border-b border-white/[0.08] px-3.5 py-2.5">
        <h2 className="text-xs font-semibold tracking-tight text-slate-200">
          {t(locale, 'mediaTitle')}
        </h2>
        <span className="font-mono text-[11px] tabular-nums text-slate-400">{assets.length}</span>
      </div>

      <div className="flex flex-col gap-2 border-b border-white/[0.08] p-3">
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/*,video/*"
          className="hidden"
          onChange={(ev) => void handleFiles(ev.target.files)}
        />
        <div
          onDragOver={(ev) => {
            ev.preventDefault();
            setIsDraggingOver(true);
          }}
          onDragLeave={() => setIsDraggingOver(false)}
          onDrop={onDropZone}
          className={`flex flex-col items-center justify-center gap-2 rounded-md border border-dashed p-3 text-center transition-colors ${
            isDraggingOver
              ? 'border-blue-500 bg-blue-500/10'
              : 'border-white/15 bg-[#0E1118]'
          }`}
        >
          <Button
            variant="primary"
            size="sm"
            className="w-full"
            disabled={isUploading}
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="h-3.5 w-3.5" />
            {isUploading ? 'Đang xử lý...' : t(locale, 'mediaUpload')}
          </Button>
          <p className="text-[11px] leading-snug text-slate-400">{t(locale, 'mediaDragHint')}</p>
        </div>

        <div className="flex flex-col gap-1.5">
          <Button variant="ghost" size="sm" className="w-full justify-start text-slate-300" onClick={handleSeedDemos}>
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-blue-400" />
            <span className="truncate">{t(locale, 'mediaGenerateDemo')}</span>
          </Button>
          {hasAnySlots && assets.length > 0 && (
            <Button
              variant="secondary"
              size="sm"
              className="w-full justify-start"
              onClick={autoFillSlots}
              title={t(locale, 'autoFillSlots')}
            >
              <Wand2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span className="truncate">{t(locale, 'autoFillSlots')}</span>
            </Button>
          )}
        </div>

        {uploadError && (
          <div className="rounded-md border border-red-500/30 bg-red-500/10 p-2 text-[11px] text-red-300">
            {uploadError}
          </div>
        )}

        {highMemory && (
          <div className="flex flex-col gap-1.5 rounded-md border border-amber-500/30 bg-amber-500/10 p-2 text-[11px] text-amber-200">
            <div className="flex items-start gap-1.5">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span>{t(locale, 'mediaMemoryWarn', { mb: estimatedMb })}</span>
            </div>
            {previewScale !== 0.25 && (
              <button
                type="button"
                onClick={() => setPreviewScale(0.25)}
                className="self-start text-[11px] font-medium text-amber-300 underline hover:text-white cursor-pointer"
              >
                {t(locale, 'mediaDownscaleHint')}
              </button>
            )}
          </div>
        )}

        {activeSlotTarget && (
          <div className="flex items-center justify-between rounded-md border border-blue-500/40 bg-blue-500/15 px-2.5 py-1.5 text-[11px] text-blue-200">
            <span>
              {t(locale, 'mediaSlotTarget')}: <strong>{activeSlotTarget.slotId}</strong>
            </span>
            <button
              type="button"
              onClick={() => setActiveSlotTarget(null)}
              className="text-blue-300 hover:text-white cursor-pointer"
            >
              {t(locale, 'close')}
            </button>
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
        {assets.length === 0 ? (
          <p className="px-2 py-8 text-center text-xs text-slate-500">{t(locale, 'mediaEmpty')}</p>
        ) : (
          assets.map((asset) => (
            <div
              key={asset.id}
              draggable
              onDragStart={(ev) => {
                ev.dataTransfer.setData('text/templatestudio-asset', asset.id);
                ev.dataTransfer.effectAllowed = 'copy';
              }}
              className="group flex items-center gap-2.5 rounded-md border border-white/[0.06] bg-[#171B26] p-2 hover:border-blue-500/50 transition-colors"
            >
              <button
                type="button"
                onClick={() => handleAssetClickAssign(asset.id, asset.kind)}
                className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-500 rounded"
                title={t(locale, 'mediaDragHint')}
              >
                <div className="relative h-11 w-16 shrink-0 overflow-hidden rounded bg-[#0B0D12] border border-white/[0.06]">
                  {asset.thumbnailDataUrl ? (
                    <img
                      src={asset.thumbnailDataUrl}
                      alt={asset.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-slate-500">
                      {asset.kind === 'video' ? (
                        <Film className="h-4 w-4" />
                      ) : (
                        <ImageIcon className="h-4 w-4" />
                      )}
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-medium text-slate-100">{asset.name}</div>
                  <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] tabular-nums text-slate-400">
                    <span>
                      {asset.width}×{asset.height}
                    </span>
                    {asset.kind === 'video' && asset.duration !== undefined && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{formatTimecode(asset.duration)}</span>
                      </>
                    )}
                    {!asset.isDemo && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{formatBytes(asset.sizeBytes)}</span>
                      </>
                    )}
                  </div>
                </div>
              </button>

              <button
                type="button"
                aria-label={`${t(locale, 'mediaRemove')} ${asset.name}`}
                onClick={() => removeAsset(asset.id)}
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-slate-500 opacity-70 hover:bg-red-500/15 hover:text-red-300 hover:opacity-100 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))
        )}
      </div>
    </aside>
  );
}
