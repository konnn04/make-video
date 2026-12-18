'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, Cpu, XCircle } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { runSystemCheck, type SystemCapabilitiesReport } from '@/engine/capabilities/systemCheck';
import { estimateProjectMemoryMb } from '@/engine/media/ingestMedia';
import { t } from '@/lib/i18n';
import { useProjectStore } from '@/store/projectStore';
import { useUiStore } from '@/store/uiStore';

export function SystemCheckModal() {
  const open = useUiStore((s) => s.systemCheckOpen);
  const setOpen = useUiStore((s) => s.setSystemCheckOpen);
  const locale = useUiStore((s) => s.locale);
  const project = useProjectStore((s) => s.project);

  const [report, setReport] = useState<SystemCapabilitiesReport | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    runSystemCheck(project.output.width, project.output.height)
      .then((res) => {
        if (active) setReport(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, project.output.width, project.output.height]);

  const memMb = estimateProjectMemoryMb(project);

  return (
    <Modal
      open={open}
      onClose={() => setOpen(false)}
      title={t(locale, 'systemTitle')}
      maxWidthClass="max-w-xl"
    >
      {!report ? (
        <div className="py-8 text-center text-xs text-slate-400">Đang kiểm tra phần cứng trình duyệt...</div>
      ) : (
        <div className="space-y-4 text-xs">
          <div className="divide-y divide-white/[0.06] rounded-md border border-white/10 bg-[#171B26]">
            <StatusRow
              label={t(locale, 'systemWebgl2')}
              ok={report.webgl2Supported}
              text={report.webgl2Supported ? t(locale, 'systemSupported') : t(locale, 'systemUnsupported')}
            />
            <StatusRow
              label={t(locale, 'systemWebgpu')}
              ok={report.webgpuAvailable}
              text={report.webgpuAvailable ? t(locale, 'systemAvailable') : t(locale, 'systemUnavailable')}
            />
            <StatusRow
              label={t(locale, 'systemWebcodecs')}
              ok={report.webcodecsSupported}
              text={report.webcodecsSupported ? t(locale, 'systemSupported') : t(locale, 'systemUnsupported')}
            />
            <StatusRow
              label={t(locale, 'systemHardwareAccel')}
              ok={report.hardwareEncodeAvailable}
              text={
                report.hardwareEncodeAvailable
                  ? t(locale, 'systemAvailable')
                  : t(locale, 'systemUnavailable')
              }
            />
            <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
              <span className="text-slate-400">{t(locale, 'systemRenderer')}</span>
              <span className="flex items-center gap-1.5 font-mono text-[11px] text-slate-100 text-right">
                <Cpu className="h-3.5 w-3.5 shrink-0 text-blue-400" />
                {report.rendererString}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
              <span className="text-slate-400">{t(locale, 'systemEstimatedMemory')}</span>
              <span className="font-mono tabular-nums text-slate-100">{memMb} MB</span>
            </div>
          </div>

          <div>
            <h3 className="mb-2 text-xs font-semibold text-slate-300">{t(locale, 'systemPresets')}</h3>
            <div className="divide-y divide-white/[0.06] rounded-md border border-white/10 bg-[#171B26]">
              {report.presets.map((p) => (
                <div key={p.preset.id} className="flex items-center justify-between px-3.5 py-2">
                  <div>
                    <div className="font-medium text-slate-100">{p.preset.label}</div>
                    <div className="font-mono text-[10px] text-slate-400">
                      {p.targetWidth}×{p.targetHeight}
                      {p.probe ? ` · ${p.probe.codecString}` : ''}
                    </div>
                  </div>
                  <span
                    className={`flex items-center gap-1 font-medium ${
                      p.supported ? 'text-emerald-400' : 'text-slate-500'
                    }`}
                  >
                    {p.supported ? (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5" />
                    )}
                    {p.supported ? t(locale, 'systemSupported') : t(locale, 'systemUnsupported')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}

function StatusRow({ label, ok, text }: { label: string; ok: boolean; text: string }) {
  return (
    <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
      <span className="text-slate-400">{label}</span>
      <span className={`flex items-center gap-1.5 font-medium ${ok ? 'text-emerald-400' : 'text-amber-400'}`}>
        {ok ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
        {text}
      </span>
    </div>
  );
}
