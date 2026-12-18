'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, Download, Info, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import {
  EXPORT_PRESETS,
  runSystemCheck,
  type ExportPresetSpec,
  type SystemCapabilitiesReport,
} from '@/engine/capabilities/systemCheck';
import { comparePreviewVsExportFrame, type FrameComparisonResult } from '@/engine/export/compareFrame';
import { exportProjectToMp4, type ExportProgress, type ExportResult } from '@/engine/export/exportMp4';
import { resolveRenderBackend } from '@/engine/renderer/templateSession';
import { DEFAULT_THREE_TEXTURE_BUDGET_BYTES, estimateThreeProjectGpuBytes } from '@/engine/three/textures/TexturePool';
import { t } from '@/lib/i18n';
import { formatBytes } from '@/lib/utils';
import { useProjectStore } from '@/store/projectStore';
import { useUiStore } from '@/store/uiStore';
import { getTemplateById } from '@/templates/registry';
import { templateIdsInUse } from '@/templates/mix';

export function ExportDialog() {
  const open = useUiStore((s) => s.exportOpen);
  const setOpen = useUiStore((s) => s.setExportOpen);
  const locale = useUiStore((s) => s.locale);
  const isExporting = useUiStore((s) => s.isExporting);
  const project = useProjectStore((s) => s.project);

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!isExporting) setOpen(false);
      }}
      title={t(locale, 'exportTitle')}
      subtitle={`${project.name} · ${project.output.width}×${project.output.height}`}
      maxWidthClass="max-w-2xl"
    >
      {open && <ExportDialogBody />}
    </Modal>
  );
}

function ExportDialogBody() {
  const setOpen = useUiStore((s) => s.setExportOpen);
  const locale = useUiStore((s) => s.locale);
  const isExporting = useUiStore((s) => s.isExporting);
  const setIsExporting = useUiStore((s) => s.setIsExporting);
  const threeSafeMode = useUiStore((s) => s.threeSafeMode);
  const setThreeSafeMode = useUiStore((s) => s.setThreeSafeMode);

  const project = useProjectStore((s) => s.project);
  const template = useMemo(() => getTemplateById(project.templateId), [project.templateId]);
  const isThree = useMemo(
    () => templateIdsInUse(project).some((id) => resolveRenderBackend(getTemplateById(id)) === 'three'),
    [project],
  );
  const estimatedThreeBytes = useMemo(
    () => (isThree ? estimateThreeProjectGpuBytes(project, threeSafeMode ? 1024 : 2048) : 0),
    [isThree, project, threeSafeMode],
  );
  const exceedsThreeBudget = isThree && estimatedThreeBytes > DEFAULT_THREE_TEXTURE_BUDGET_BYTES;

  const [report, setReport] = useState<SystemCapabilitiesReport | null>(null);
  const [selectedPresetId, setSelectedPresetId] = useState<ExportPresetSpec['id']>('1080p30');
  const [bitrateMbps, setBitrateMbps] = useState<number>(8);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [result, setResult] = useState<ExportResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [gpuGuideOpen, setGpuGuideOpen] = useState(false);
  const [frameCheck, setFrameCheck] = useState<FrameComparisonResult | null>(null);
  const [checkingFrame, setCheckingFrame] = useState(false);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let active = true;
    runSystemCheck(project.output.width, project.output.height)
      .then((rep) => {
        if (!active) return;
        setReport(rep);
        const firstSupported = rep.presets.find((p) => p.supported);
        if (firstSupported) {
          setSelectedPresetId(firstSupported.preset.id);
          setBitrateMbps(firstSupported.preset.defaultBitrateMbps);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [project.output.width, project.output.height]);

  const selectedCapability = report?.presets.find((p) => p.preset.id === selectedPresetId) ?? null;

  const handleSelectPreset = (presetId: ExportPresetSpec['id']) => {
    setSelectedPresetId(presetId);
    const spec = EXPORT_PRESETS.find((p) => p.id === presetId);
    if (spec) setBitrateMbps(spec.defaultBitrateMbps);
  };

  const handleSafeMode = () => {
    setSelectedPresetId('1080p30');
    setBitrateMbps(8);
    if (isThree) {
      setThreeSafeMode(true);
    }
    setErrorMsg(null);
  };

  const handleStartExport = async () => {
    if (!selectedCapability || !selectedCapability.supported) return;
    const controller = new AbortController();
    abortRef.current = controller;

    setIsExporting(true);
    setErrorMsg(null);
    setResult(null);
    setProgress({ framesDone: 0, totalFrames: 1, elapsedMs: 0, etaMs: 0 });

    try {
      const res = await exportProjectToMp4({
        project,
        width: selectedCapability.targetWidth,
        height: selectedCapability.targetHeight,
        fps: selectedCapability.preset.fps,
        bitrateMbps,
        safeMode: threeSafeMode,
        signal: controller.signal,
        onProgress: (prog) => setProgress(prog),
      });
      setResult(res);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setErrorMsg('Đã hủy quá trình xuất video.');
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Xuất video thất bại.');
      }
    } finally {
      abortRef.current = null;
      setIsExporting(false);
    }
  };

  const handleDownload = () => {
    if (!result) return;
    const url = URL.createObjectURL(result.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.name.replace(/[^a-zA-Z0-9_-]+/g, '_') || 'templatestudio'}.mp4`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const handleCompareFrame = async () => {
    setCheckingFrame(true);
    try {
      const currentT = useUiStore.getState().currentTimeSec;
      const cmp = await comparePreviewVsExportFrame(project, template, currentT);
      setFrameCheck(cmp);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Frame comparison failed.');
    } finally {
      setCheckingFrame(false);
    }
  };

  const pct = progress
    ? Math.min(100, Math.round((progress.framesDone / Math.max(1, progress.totalFrames)) * 100))
    : 0;

  return (
    <div className="space-y-4">
        {report && !report.webcodecsSupported && (
          <div className="flex items-start gap-2.5 rounded-md border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
            <span>{t(locale, 'exportNoWebCodecs')}</span>
          </div>
        )}

        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-medium text-slate-300">{t(locale, 'exportPreset')}</span>
            <button
              type="button"
              onClick={handleSafeMode}
              className="text-[11px] font-medium text-blue-400 hover:text-blue-300 cursor-pointer"
            >
              {t(locale, 'exportSafeModeBtn')}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {(report?.presets ?? []).map((item) => {
              const active = item.preset.id === selectedPresetId;
              return (
                <button
                  key={item.preset.id}
                  type="button"
                  disabled={!item.supported || isExporting}
                  onClick={() => handleSelectPreset(item.preset.id)}
                  className={`flex flex-col items-start rounded-md border p-2.5 text-left transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    active
                      ? 'border-blue-500 bg-blue-600/20'
                      : 'border-white/10 bg-[#171B26] hover:border-white/25'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white">{item.preset.label}</span>
                    <span className="font-mono text-[10px] tabular-nums text-slate-400">
                      {item.targetWidth}×{item.targetHeight}
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] text-slate-400">
                    {item.supported && item.probe
                      ? `${item.probe.muxerCodec.toUpperCase()} (${item.probe.codecString}) · ${
                          item.probe.isHardware ? 'Hardware' : 'Software'
                        }`
                      : item.reason ?? t(locale, 'systemUnsupported')}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5 rounded-md border border-white/10 bg-[#171B26] p-3">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="export-bitrate" className="text-slate-300">
              {t(locale, 'exportBitrate')}
            </label>
            <span className="font-mono text-xs tabular-nums text-blue-300">{bitrateMbps} Mbps</span>
          </div>
          <input
            id="export-bitrate"
            type="range"
            min={4}
            max={50}
            step={1}
            disabled={isExporting}
            value={bitrateMbps}
            onChange={(ev) => setBitrateMbps(Number(ev.target.value))}
            className="h-1.5 w-full cursor-pointer accent-blue-500"
          />
        </div>

        <div className="flex items-start gap-2 rounded-md border border-white/[0.08] bg-[#0B0D12] p-2.5 text-[11px] text-slate-400">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
          <span>{t(locale, 'exportAudioNote')}</span>
        </div>

        {isThree && (
          <div
            className={`flex flex-wrap items-center justify-between gap-2 rounded-md border p-2.5 text-xs ${
              exceedsThreeBudget
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                : 'border-white/10 bg-[#171B26] text-slate-300'
            }`}
          >
            <div>
              <div className="font-medium">
                {exceedsThreeBudget
                  ? t(locale, 'threeVramWarn', {
                      mb: Math.round(estimatedThreeBytes / (1024 * 1024)),
                    })
                  : `${t(locale, 'threeHudVram')}: ~${formatBytes(estimatedThreeBytes)} / 1.0 GB`}
              </div>
            </div>
            <label className="flex items-center gap-2 text-[11px] cursor-pointer">
              <input
                type="checkbox"
                checked={threeSafeMode}
                disabled={isExporting}
                onChange={(ev) => setThreeSafeMode(ev.target.checked)}
                className="h-3.5 w-3.5 accent-emerald-500"
              />
              <span>{t(locale, 'threeSafeModeToggle')}</span>
            </label>
          </div>
        )}

        {errorMsg && (
          <div className="space-y-2 rounded-md border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <span>{errorMsg}</span>
            </div>
            <Button variant="secondary" size="sm" onClick={handleSafeMode}>
              {t(locale, 'exportSafeModeBtn')}
            </Button>
          </div>
        )}

        {isExporting && progress && (
          <div className="flex items-center gap-4 rounded-md border border-white/10 bg-[#171B26] p-3">
            {progress.previewDataUrl && (
              <img
                src={progress.previewDataUrl}
                alt="Frame being exported"
                className="h-16 w-28 shrink-0 rounded border border-white/10 object-cover bg-black"
              />
            )}
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-white">{t(locale, 'exportProgress')}</span>
                <span className="font-mono tabular-nums text-blue-300">{pct}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#0B0D12]">
                <div
                  className="h-full bg-blue-500 transition-all duration-150"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] tabular-nums text-slate-400">
                <span>
                  {t(locale, 'exportFrames')}: {progress.framesDone}/{progress.totalFrames}
                </span>
                <span>
                  {t(locale, 'exportElapsed')}: {(progress.elapsedMs / 1000).toFixed(1)}s
                </span>
                <span>
                  {t(locale, 'exportEta')}: {(progress.etaMs / 1000).toFixed(1)}s
                </span>
              </div>
            </div>
          </div>
        )}

        {result && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-emerald-500/35 bg-emerald-500/10 p-3">
            <div className="flex items-center gap-2 text-xs text-emerald-200">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              <span>
                {t(locale, 'exportDone')} · {t(locale, 'exportFileSize')}:{' '}
                <strong className="font-mono tabular-nums">{formatBytes(result.blob.size)}</strong>
              </span>
            </div>
            <Button variant="primary" size="md" onClick={handleDownload}>
              <Download className="h-4 w-4" />
              {t(locale, 'exportDownload')}
            </Button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-white/[0.08] bg-[#0B0D12] px-3 py-2">
          <Button
            variant="ghost"
            size="sm"
            disabled={isExporting || checkingFrame}
            onClick={() => void handleCompareFrame()}
          >
            {checkingFrame ? '...' : t(locale, 'compareFrameBtn')}
          </Button>
          {frameCheck && (
            <span
              data-testid="frame-compare-result"
              className={`font-mono text-[11px] tabular-nums ${
                frameCheck.exactMatch ? 'text-emerald-400' : 'text-amber-300'
              }`}
            >
              {frameCheck.exactMatch
                ? t(locale, 'compareFramePass', { time: frameCheck.timeSec.toFixed(2) })
                : t(locale, 'compareFrameFail', {
                    mismatch: frameCheck.mismatchPixels,
                    total: frameCheck.totalPixels,
                  })}
            </span>
          )}
        </div>

        <div className="rounded-md border border-white/[0.08] bg-[#0B0D12]">
          <button
            type="button"
            onClick={() => setGpuGuideOpen((v) => !v)}
            aria-expanded={gpuGuideOpen}
            className="flex w-full items-center justify-between px-3 py-2 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
          >
            <span>{t(locale, 'exportGpuGuideTitle')}</span>
            <ChevronDown
              className={`h-4 w-4 transition-transform ${gpuGuideOpen ? 'rotate-180' : ''}`}
            />
          </button>
          {gpuGuideOpen && (
            <div className="space-y-1.5 border-t border-white/[0.08] px-3 py-2.5 text-[11px] leading-relaxed text-slate-400">
              {report && (
                <p className="font-mono text-slate-200">
                  GPU: {report.rendererString} · Hardware Encode:{' '}
                  {report.hardwareEncodeAvailable ? 'Có' : 'Fallback Software'}
                </p>
              )}
              <p>1. {t(locale, 'exportGpuStep1')}</p>
              <p>2. {t(locale, 'exportGpuStep2')}</p>
              <p>3. {t(locale, 'exportGpuStep3')}</p>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          {isExporting ? (
            <Button variant="danger" size="md" onClick={() => abortRef.current?.abort()}>
              {t(locale, 'exportCancel')}
            </Button>
          ) : (
            <>
              <Button variant="secondary" size="md" onClick={() => setOpen(false)}>
                {t(locale, 'close')}
              </Button>
              <Button
                variant="primary"
                size="md"
                disabled={!selectedCapability?.supported}
                onClick={() => void handleStartExport()}
              >
                {t(locale, 'exportStart')}
              </Button>
            </>
          )}
        </div>
      </div>
  );
}
