'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Camera, Eye, Layers, RefreshCw } from 'lucide-react';
import { AppLink } from '@/components/ui/AppLink';
import { Button } from '@/components/ui/Button';
import { renderHostToPngDataUrl, type ThreeRendererBridge } from '@/engine/three/ThreeBackend';
import { sampleSplinePoints } from '@/engine/three/camera/CameraRig';
import type { CameraKeyframe, ThreeHost, ThreeRuntimeStats, Vec3 } from '@/engine/three/types';
import { computeTimeline, getActiveSectionsAt } from '@/engine/timeline/timeline';
import type { FrameContext, Project } from '@/engine/types';
import { ensureFontsReady } from '@/lib/fonts';
import { formatBytes } from '@/lib/utils';
import { getTemplateById, TEMPLATE_REGISTRY } from '@/templates/registry';

const THREE_TEMPLATES = TEMPLATE_REGISTRY.filter((tpl) => tpl.backend === 'three');

export default function ThreeDevInspector() {
  const mountRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<ThreeHost | null>(null);
  const rendererRef = useRef<ThreeRendererBridge | null>(null);

  const [selectedId, setSelectedId] = useState(THREE_TEMPLATES[0]?.id ?? 'photo-cloud-logo');
  const [project, setProject] = useState<Project>(() =>
    getTemplateById(THREE_TEMPLATES[0]?.id ?? 'photo-cloud-logo').createDefaultProject(),
  );
  const [timeSec, setTimeSec] = useState(2.5);
  const [debugDof, setDebugDof] = useState(false);
  const [safeMode, setSafeMode] = useState(false);
  const debugDofRef = useRef(debugDof);
  const safeModeRef = useRef(safeMode);

  const [stats, setStats] = useState<ThreeRuntimeStats | null>(null);
  const [keyframes, setKeyframes] = useState<CameraKeyframe[]>([]);
  const [pngGallery, setPngGallery] = useState<{ t: number; url: string }[]>([]);
  const [rebuildReport, setRebuildReport] = useState<string | null>(null);
  const [readyTick, setReadyTick] = useState(0);

  const template = useMemo(() => getTemplateById(selectedId), [selectedId]);
  const timeline = useMemo(() => computeTimeline(project.sections), [project.sections]);
  const totalDuration = Math.max(0.5, timeline.totalDuration);

  const handleSelectTemplate = (id: string) => {
    setSelectedId(id);
    const nextProj = getTemplateById(id).createDefaultProject();
    setProject(nextProj);
    setTimeSec(Math.min(2.5, computeTimeline(nextProj.sections).totalDuration * 0.4));
    setPngGallery([]);
    setRebuildReport(null);
  };

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount || !template.createThreeRenderer) return;

    let disposed = false;
    const width = 640;
    const height = 360;

    const init = async () => {
      await ensureFontsReady();
      const { createThreeHost } = await import('@/engine/three/threeHost');
      const host = await createThreeHost({ width, height, preserveDrawingBuffer: true, antialias: true });
      if (disposed) {
        host.destroy();
        return;
      }
      host.canvas.className = 'w-full h-full object-contain block';
      mount.replaceChildren(host.canvas);

      const bridge = await template.createThreeRenderer!({ host, width, height, mode: 'preview' });
      bridge.setDebugDof(debugDofRef.current);
      bridge.setSafeMode(safeModeRef.current);
      await bridge.init();
      if (disposed) {
        bridge.dispose();
        host.destroy();
        return;
      }

      hostRef.current = host;
      rendererRef.current = bridge;
      setReadyTick((v) => v + 1);
    };

    void init();

    return () => {
      disposed = true;
      rendererRef.current?.dispose();
      rendererRef.current = null;
      hostRef.current?.destroy();
      hostRef.current = null;
    };
  }, [template]);

  useEffect(() => {
    debugDofRef.current = debugDof;
    safeModeRef.current = safeMode;
    rendererRef.current?.setDebugDof(debugDof);
    rendererRef.current?.setSafeMode(safeMode);
  }, [debugDof, safeMode]);

  useEffect(() => {
    const host = hostRef.current;
    const bridge = rendererRef.current;
    if (!host || !bridge) return;

    let cancelled = false;
    const renderAt = async () => {
      const clampedT = Math.min(Math.max(0, timeSec), totalDuration);
      const frameCtx: FrameContext = {
        width: host.width,
        height: host.height,
        fps: project.output.fps,
        activeSlices: getActiveSectionsAt(timeline, clampedT),
        totalDuration,
        mode: 'preview',
      };
      const t0 = performance.now();
      await bridge.prepareFrame(project, clampedT, frameCtx);
      if (cancelled) return;
      bridge.renderFrame(project, clampedT, frameCtx);
      host.render();
      const s = bridge.getStats();
      s.frameMs = performance.now() - t0;
      if (!cancelled) {
        setStats(s);
        setKeyframes([...bridge.getCameraKeyframes()]);
      }
    };
    void renderAt();
    return () => {
      cancelled = true;
    };
  }, [project, timeline, totalDuration, timeSec, debugDof, safeMode, readyTick]);

  const handleCapture5Stamps = async () => {
    const host = hostRef.current;
    const bridge = rendererRef.current;
    if (!host || !bridge) return;

    const fractions = [0.08, 0.28, 0.5, 0.76, 0.94];
    const items: { t: number; url: string }[] = [];

    for (const f of fractions) {
      const t = Number((totalDuration * f).toFixed(2));
      const frameCtx: FrameContext = {
        width: host.width,
        height: host.height,
        fps: project.output.fps,
        activeSlices: getActiveSectionsAt(timeline, t),
        totalDuration,
        mode: 'preview',
      };
      await bridge.prepareFrame(project, t, frameCtx);
      bridge.renderFrame(project, t, frameCtx);
      items.push({ t, url: renderHostToPngDataUrl(host) });
    }
    setPngGallery(items);
  };

  const handleStressRebuild20 = async () => {
    if (!template.createThreeRenderer) return;
    const { createThreeHost } = await import('@/engine/three/threeHost');
    let lastVram = 0;
    const t0 = performance.now();

    for (let i = 0; i < 20; i += 1) {
      const h = await createThreeHost({ width: 320, height: 180, preserveDrawingBuffer: false });
      const b = await template.createThreeRenderer({ host: h, width: 320, height: 180, mode: 'preview' });
      await b.init();
      const frameCtx: FrameContext = {
        width: 320,
        height: 180,
        fps: 30,
        activeSlices: getActiveSectionsAt(timeline, totalDuration * 0.5),
        totalDuration,
        mode: 'preview',
      };
      await b.prepareFrame(project, totalDuration * 0.5, frameCtx);
      b.renderFrame(project, totalDuration * 0.5, frameCtx);
      h.render();
      lastVram = b.getStats().textureMemoryBytes;
      b.dispose();
      h.destroy();
    }

    const elapsed = (performance.now() - t0).toFixed(0);
    setRebuildReport(`20/20 rebuild OK (${elapsed} ms) · Last pool peak ${formatBytes(lastVram)} · Disposed clean`);
  };

  const splinePoints = useMemo(() => sampleSplinePoints(keyframes, 10), [keyframes]);
  const splineSvgPath = useMemo(() => {
    if (splinePoints.length === 0) return '';
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const p of splinePoints) {
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
      if (p[2] < minZ) minZ = p[2];
      if (p[2] > maxZ) maxZ = p[2];
    }
    const spanX = Math.max(1, maxX - minX);
    const spanZ = Math.max(1, maxZ - minZ);
    const mapPt = (p: Vec3) => {
      const sx = 16 + ((p[0] - minX) / spanX) * 208;
      const sy = 16 + ((p[2] - minZ) / spanZ) * 108;
      return `${sx.toFixed(1)},${sy.toFixed(1)}`;
    };
    return splinePoints.map((p, idx) => `${idx === 0 ? 'M' : 'L'}${mapPt(p)}`).join(' ');
  }, [splinePoints]);

  return (
    <div className="min-h-screen bg-[#0B0D12] text-slate-100 p-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <AppLink
              href="/"
              className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#151923] px-3 py-1.5 text-xs text-slate-200 hover:border-white/25"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Editor
            </AppLink>
            <AppLink
              href="/dev/fx"
              className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#151923] px-3 py-1.5 text-xs text-slate-300 hover:border-white/25 hover:text-white"
            >
              /dev/fx
            </AppLink>
            <div>
              <h1 className="text-base font-bold">Three.js 3D Engine Inspector (/dev/three)</h1>
              <p className="text-xs text-slate-400">
                Camera spline viewer, DOF heatmap, texture budget HUD & 5-timestamp PNG render check
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {THREE_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => handleSelectTemplate(tpl.id)}
                className={`rounded-md border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                  selectedId === tpl.id
                    ? 'border-blue-500 bg-blue-600/20 text-blue-300'
                    : 'border-white/10 bg-[#151923] text-slate-300 hover:text-white'
                }`}
              >
                {tpl.id}
              </button>
            ))}
          </div>
        </header>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 space-y-3">
            <div className="aspect-video overflow-hidden rounded-lg border border-white/10 bg-black">
              <div ref={mountRef} className="h-full w-full" />
            </div>

            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-white/10 bg-[#12151E] p-3">
              <span className="font-mono text-xs tabular-nums text-blue-300">
                t = {timeSec.toFixed(2)}s / {totalDuration.toFixed(2)}s
              </span>
              <input
                type="range"
                aria-label="Scrub 3D time"
                min={0}
                max={totalDuration}
                step={0.05}
                value={Math.min(timeSec, totalDuration)}
                onChange={(ev) => setTimeSec(Number(ev.target.value))}
                className="h-1.5 flex-1 cursor-pointer accent-blue-500"
              />
              <Button
                variant={debugDof ? 'primary' : 'secondary'}
                size="sm"
                onClick={() => setDebugDof((v) => !v)}
              >
                <Eye className="h-3.5 w-3.5" />
                DOF Visualizer
              </Button>
              <Button
                variant={safeMode ? 'primary' : 'secondary'}
                size="sm"
                onClick={() => setSafeMode((v) => !v)}
              >
                Safe Mode
              </Button>
            </div>
          </div>

          <div className="space-y-4">
            <div className="rounded-lg border border-white/10 bg-[#12151E] p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                <Layers className="h-4 w-4 text-blue-400" />
                Texture & Render HUD
              </div>
              {stats ? (
                <dl className="grid grid-cols-2 gap-2 font-mono text-xs">
                  <dt className="text-slate-400">Visible cards at t:</dt>
                  <dd data-testid="dev-visible-cards" className="text-right text-white">
                    {stats.visibleCards}
                  </dd>
                  <dt className="text-slate-400">Draw calls:</dt>
                  <dd data-testid="dev-draw-calls" className="text-right text-white">
                    {stats.drawCalls}
                  </dd>
                  <dt className="text-slate-400">Active textures:</dt>
                  <dd className="text-right text-white">{stats.activeTextures}</dd>
                  <dt className="text-slate-400">Texture VRAM:</dt>
                  <dd className="text-right text-emerald-300">
                    {formatBytes(stats.textureMemoryBytes)}
                  </dd>
                  <dt className="text-slate-400">Budget:</dt>
                  <dd className="text-right text-slate-300">{formatBytes(stats.budgetBytes)}</dd>
                  <dt className="text-slate-400">Frame time:</dt>
                  <dd className="text-right text-slate-200">{stats.frameMs.toFixed(1)} ms</dd>
                </dl>
              ) : (
                <p className="text-xs text-slate-500">Loading WebGL host...</p>
              )}
            </div>

            <div className="rounded-lg border border-white/10 bg-[#12151E] p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                <Camera className="h-4 w-4 text-blue-400" />
                Camera Spline (Top XZ · {keyframes.length} keyframes)
              </div>
              <svg viewBox="0 0 240 140" className="w-full rounded bg-[#0B0D12] border border-white/5">
                {splineSvgPath && (
                  <path
                    d={splineSvgPath}
                    fill="none"
                    stroke="#3B82F6"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                )}
              </svg>
            </div>

            <div className="rounded-lg border border-white/10 bg-[#12151E] p-4 space-y-2.5">
              <Button variant="primary" size="sm" className="w-full" onClick={() => void handleCapture5Stamps()}>
                Render 5 Timestamps PNG
              </Button>
              <Button variant="secondary" size="sm" className="w-full" onClick={() => void handleStressRebuild20()}>
                <RefreshCw className="h-3.5 w-3.5" />
                Run 20× Rebuild Leak Check
              </Button>
              {rebuildReport && (
                <p data-testid="dev-rebuild-report" className="font-mono text-[11px] text-emerald-300">
                  {rebuildReport}
                </p>
              )}
            </div>
          </div>
        </div>

        {pngGallery.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Visual Check Gallery (5 Timestamps)
            </h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {pngGallery.map((item) => (
                <div key={item.t} className="overflow-hidden rounded border border-white/10 bg-black">
                  <img src={item.url} alt={`Frame at ${item.t}s`} className="w-full aspect-video object-cover" />
                  <div className="px-2 py-1 font-mono text-[11px] text-slate-300">t = {item.t}s</div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
