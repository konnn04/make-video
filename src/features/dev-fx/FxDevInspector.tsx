import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Cpu, Gauge, Layers, SplitSquareHorizontal } from 'lucide-react';
import { Container, Graphics, Sprite, Text, TextStyle, Texture } from 'pixi.js';
import { AppLink } from '@/components/ui/AppLink';
import { Button } from '@/components/ui/Button';
import {
  comparePreviewVsExportFrame,
  renderFrameToPng,
  type FrameComparisonResult,
} from '@/engine/export/compareFrame';
import {
  computeSteppedIndex,
  FIXED_FX_CLOCK_HZ,
  FxStack,
  type FxLayerSpec,
  type FxQuality,
} from '@/engine/fx';
import { createStageHost, type StageHost } from '@/engine/renderer/stageHost';
import { benchmarkWorstTransition, type TransitionBenchmarkResult } from '@/engine/transitions';
import { resolveFontFamily } from '@/lib/fonts';
import { getTemplateById } from '@/templates/registry';

type EffectTab = FxLayerSpec['kind'];

const EFFECT_TABS: { id: EffectTab; label: string }[] = [
  { id: 'sliceDisplace', label: '1. Slice Displace' },
  { id: 'rgbSplit', label: '2. RGB Split' },
  { id: 'radialZoomBlur', label: '3. Radial Zoom Blur' },
  { id: 'directionalBlur', label: '4. Directional Blur' },
  { id: 'mirrorTile', label: '5. Mirror Tile 3x3' },
  { id: 'duotone', label: '6. Duotone / Multiply' },
  { id: 'vignetteGrain', label: '7. Vignette & Grain' },
  { id: 'blockGlitch', label: '8. Block Glitch 30Hz' },
];

function drawStudioTestPattern(root: Container, w: number, h: number): void {
  root.removeChildren();
  const g = new Graphics();

  // Base slate & color calibration bars
  g.rect(0, 0, w, h).fill(0x131722);
  const barColors = [0xf7e800, 0x00e5ff, 0x22c55e, 0xd90b31, 0x3b82f6, 0xffffff];
  const barW = w / barColors.length;
  for (let i = 0; i < barColors.length; i += 1) {
    g.rect(i * barW, 0, barW, h * 0.16).fill({ color: barColors[i]!, alpha: 0.88 });
    g.rect(i * barW, h * 0.84, barW, h * 0.16).fill({
      color: barColors[barColors.length - 1 - i]!,
      alpha: 0.72,
    });
  }

  // Crisp grid lines & concentric target rings to expose any UV seam or black edge
  const cols = 12;
  const rows = 7;
  for (let c = 1; c < cols; c += 1) {
    const x = Math.round((w * c) / cols);
    g.moveTo(x, 0).lineTo(x, h).stroke({ color: 0xffffff, width: 1, alpha: 0.16 });
  }
  for (let r = 1; r < rows; r += 1) {
    const y = Math.round((h * r) / rows);
    g.moveTo(0, y).lineTo(w, y).stroke({ color: 0xffffff, width: 1, alpha: 0.16 });
  }

  g.circle(w * 0.5, h * 0.5, h * 0.28).stroke({ color: 0xf7e800, width: 3, alpha: 0.9 });
  g.circle(w * 0.5, h * 0.5, h * 0.18).stroke({ color: 0x00e5ff, width: 2, alpha: 0.8 });
  g.rect(6, 6, w - 12, h - 12).stroke({ color: 0xffffff, width: 2, alpha: 0.75 });

  const label = new Text({
    text: 'FX TOOLKIT // 30HZ',
    style: new TextStyle({
      fontFamily: resolveFontFamily('Montserrat'),
      fontSize: Math.round(h * 0.095),
      fontWeight: '900',
      fill: '#FFFFFF',
      letterSpacing: 4,
    }),
  });
  label.anchor.set(0.5);
  label.position.set(w * 0.5, h * 0.5);

  root.addChild(g, label);
}

export default function FxDevInspector() {
  const mountRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<StageHost | null>(null);
  const fxStackRef = useRef<FxStack | null>(null);
  const patternRef = useRef<Container | null>(null);
  const outSpriteRef = useRef<Sprite | null>(null);

  const [readyTick, setReadyTick] = useState(0);
  const [activeEffect, setActiveEffect] = useState<EffectTab>('sliceDisplace');
  const [quality, setQuality] = useState<FxQuality>('export');
  const [timeSec, setTimeSec] = useState(0.45);
  const [strength, setStrength] = useState(0.75);
  const [secondaryParam, setSecondaryParam] = useState(7);
  const [angleDeg, setAngleDeg] = useState(25);
  const [seed, setSeed] = useState(404);

  const [benchmarks, setBenchmarks] = useState<{
    p1080: TransitionBenchmarkResult;
    p1440: TransitionBenchmarkResult;
  } | null>(null);
  const [runningBench, setRunningBench] = useState(false);

  const [compareT, setCompareT] = useState(2.2);
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareState, setCompareState] = useState<{
    previewUrl: string;
    exportUrl: string;
    diff: FrameComparisonResult;
  } | null>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    let disposed = false;
    const width = 768;
    const height = 432;

    const setup = async () => {
      const host = await createStageHost({
        width,
        height,
        preserveDrawingBuffer: true,
      });
      if (disposed) {
        host.destroy();
        return;
      }

      host.canvas.className = 'h-full w-full object-contain block';
      mount.replaceChildren(host.canvas);

      const pattern = new Container();
      drawStudioTestPattern(pattern, width, height);

      const outSprite = new Sprite(Texture.EMPTY);
      host.root.addChild(outSprite);

      hostRef.current = host;
      fxStackRef.current = new FxStack();
      patternRef.current = pattern;
      outSpriteRef.current = outSprite;
      setReadyTick((v) => v + 1);
    };

    void setup();
    return () => {
      disposed = true;
      fxStackRef.current?.dispose();
      fxStackRef.current = null;
      patternRef.current?.destroy({ children: true });
      patternRef.current = null;
      hostRef.current?.destroy();
      hostRef.current = null;
      outSpriteRef.current = null;
    };
  }, []);

  const currentSpec = useMemo<FxLayerSpec>(() => {
    switch (activeEffect) {
      case 'sliceDisplace':
        return {
          kind: 'sliceDisplace',
          params: {
            orientation: angleDeg > 120 ? 'block' : angleDeg > 60 ? 'vertical' : 'horizontal',
            count: Math.round(Math.max(3, Math.min(12, secondaryParam))),
            maxOffsetPct: 0.22 * strength,
            stepHz: 15,
          },
        };
      case 'rgbSplit':
        return {
          kind: 'rgbSplit',
          params: {
            amountPx: 36 * strength,
            angleDeg,
          },
        };
      case 'radialZoomBlur':
        return {
          kind: 'radialZoomBlur',
          params: {
            strengthPx: 48 * strength,
            center: [0.5, 0.5],
          },
        };
      case 'directionalBlur':
        return {
          kind: 'directionalBlur',
          params: {
            strengthPx: 54 * strength,
            angleDeg,
          },
        };
      case 'mirrorTile':
        return {
          kind: 'mirrorTile',
          params: {
            tiles: Math.max(1, Math.min(5, Math.round(secondaryParam / 2))),
            scale: Math.max(0.33, 1.25 - strength * 0.65),
            rotationDeg: angleDeg,
          },
        };
      case 'duotone':
        return {
          kind: 'duotone',
          params: {
            shadowColor: '#111317',
            highlightColor: angleDeg > 180 ? '#D90B31' : '#F7E800',
            strength,
            mode: secondaryParam > 6 ? 'multiply' : 'duotone',
          },
        };
      case 'vignetteGrain':
        return {
          kind: 'vignetteGrain',
          params: {
            vignette: strength,
            grain: Math.min(1, secondaryParam / 12),
          },
        };
      case 'blockGlitch':
        return {
          kind: 'blockGlitch',
          params: {
            intensity: strength,
            blockCount: Math.max(1, Math.min(6, Math.round(secondaryParam / 2))),
            flashChance: 0.25,
            rgbSplitPx: 10 * strength,
          },
        };
    }
  }, [activeEffect, strength, secondaryParam, angleDeg]);

  useEffect(() => {
    const host = hostRef.current;
    const fxStack = fxStackRef.current;
    const pattern = patternRef.current;
    const outSprite = outSpriteRef.current;
    if (!host || !fxStack || !pattern || !outSprite) return;

    const rt = fxStack.renderToTexture(host.renderer, pattern, [currentSpec], {
      timeSec,
      seed,
      width: host.canvas.width,
      height: host.canvas.height,
      quality,
    });
    outSprite.texture = rt;
    outSprite.width = host.canvas.width;
    outSprite.height = host.canvas.height;
    host.renderer.render(host.root);
  }, [currentSpec, timeSec, seed, quality, readyTick]);

  const handleRunBenchmark = () => {
    const host = hostRef.current;
    const fxStack = fxStackRef.current;
    if (!host || !fxStack) return;

    setRunningBench(true);
    requestAnimationFrame(() => {
      const p1080 = benchmarkWorstTransition(host.renderer, fxStack, 1920, 1080, 20);
      const p1440 = benchmarkWorstTransition(host.renderer, fxStack, 2560, 1440, 20);
      setBenchmarks({ p1080, p1440 });
      setRunningBench(false);
    });
  };

  const handleCompareUrbanFrame = async () => {
    setCompareLoading(true);
    try {
      const tpl = getTemplateById('urban-opener');
      const proj = tpl.createDefaultProject();
      const [previewUrl, exportUrl, diff] = await Promise.all([
        renderFrameToPng(proj, tpl, compareT, { mode: 'preview', width: 640, height: 360 }),
        renderFrameToPng(proj, tpl, compareT, { mode: 'export', width: 640, height: 360 }),
        comparePreviewVsExportFrame(proj, tpl, compareT, 640, 360),
      ]);
      setCompareState({ previewUrl, exportUrl, diff });
    } finally {
      setCompareLoading(false);
    }
  };

  const step30 = computeSteppedIndex(timeSec, FIXED_FX_CLOCK_HZ);

  return (
    <div className="min-h-screen bg-[#0B0D12] p-6 text-slate-100">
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
            <div>
              <h1 className="text-base font-bold">PixiJS v8 FX & Transition Lab (/dev/fx)</h1>
              <p className="text-xs text-slate-400">
                Deterministic 30 Hz shader testbench, 1080p/1440p spin-whip benchmark & preview/export PNG comparator
              </p>
            </div>
          </div>

          <AppLink
            href="/dev/three"
            className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#151923] px-3 py-1.5 text-xs text-slate-300 hover:text-white"
          >
            <Layers className="h-3.5 w-3.5" />
            /dev/three
          </AppLink>
        </header>

        <div className="flex flex-wrap gap-2">
          {EFFECT_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveEffect(tab.id)}
              className={`rounded-md border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                activeEffect === tab.id
                  ? 'border-blue-500 bg-blue-600/20 text-blue-300'
                  : 'border-white/10 bg-[#151923] text-slate-300 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 space-y-3">
            <div className="aspect-video w-full overflow-hidden rounded-lg border border-white/10 bg-black shadow-xl">
              <div ref={mountRef} className="h-full w-full" />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-white/10 bg-[#121621] px-4 py-2.5 text-xs">
              <span className="font-mono text-slate-300">
                t = {timeSec.toFixed(3)}s · 30Hz stepIndex = {step30}
              </span>
              <span className="font-mono text-slate-400">
                Quality: {quality.toUpperCase()} ({quality === 'export' ? '32 taps' : '12 taps'})
              </span>
            </div>
          </div>

          <div className="space-y-4 rounded-lg border border-white/10 bg-[#121621] p-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Shader Controls
            </h2>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span>Time Scrubber (s)</span>
                <span className="font-mono">{timeSec.toFixed(2)}s</span>
              </div>
              <input
                type="range"
                min={0}
                max={3}
                step={1 / 60}
                value={timeSec}
                onChange={(ev) => setTimeSec(Number(ev.target.value))}
                className="w-full accent-blue-500"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span>Strength / Intensity</span>
                <span className="font-mono">{strength.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={strength}
                onChange={(ev) => setStrength(Number(ev.target.value))}
                className="w-full accent-blue-500"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span>Count / Tiles / Grain</span>
                <span className="font-mono">{secondaryParam}</span>
              </div>
              <input
                type="range"
                min={2}
                max={12}
                step={1}
                value={secondaryParam}
                onChange={(ev) => setSecondaryParam(Number(ev.target.value))}
                className="w-full accent-blue-500"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span>Angle / Orientation (°)</span>
                <span className="font-mono">{angleDeg}°</span>
              </div>
              <input
                type="range"
                min={0}
                max={360}
                step={5}
                value={angleDeg}
                onChange={(ev) => setAngleDeg(Number(ev.target.value))}
                className="w-full accent-blue-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => setQuality('preview')}
                className={`rounded border py-1.5 text-xs font-medium cursor-pointer ${
                  quality === 'preview'
                    ? 'border-blue-500 bg-blue-600/20 text-blue-300'
                    : 'border-white/10 bg-[#0B0D12] text-slate-400'
                }`}
              >
                Preview (12-tap)
              </button>
              <button
                type="button"
                onClick={() => setQuality('export')}
                className={`rounded border py-1.5 text-xs font-medium cursor-pointer ${
                  quality === 'export'
                    ? 'border-blue-500 bg-blue-600/20 text-blue-300'
                    : 'border-white/10 bg-[#0B0D12] text-slate-400'
                }`}
              >
                Export (32-tap)
              </button>
            </div>

            <div className="space-y-1">
              <label htmlFor="fx-seed" className="text-xs text-slate-300">
                Deterministic Seed
              </label>
              <input
                id="fx-seed"
                type="number"
                value={seed}
                onChange={(ev) => setSeed(Number(ev.target.value) || 0)}
                className="h-8 w-full rounded border border-white/10 bg-[#0B0D12] px-2.5 font-mono text-xs"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <section className="space-y-3 rounded-lg border border-white/10 bg-[#121621] p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold">Worst-Section GPU Benchmark</h2>
                <p className="text-xs text-slate-400">
                  SpinZoomWhip (32-tap blur) + RGB Split + Vignette/Grain at 1080p & 1440p
                </p>
              </div>
              <Button variant="primary" size="sm" disabled={runningBench} onClick={handleRunBenchmark}>
                <Gauge className="h-3.5 w-3.5" />
                {runningBench ? 'Running...' : 'Benchmark'}
              </Button>
            </div>

            {benchmarks && (
              <div className="grid grid-cols-2 gap-3 pt-2 font-mono text-xs">
                <div className="rounded border border-white/10 bg-[#0B0D12] p-3">
                  <div className="text-slate-400">1920x1080 (32-tap)</div>
                  <div className="mt-1 text-base font-bold text-emerald-300">
                    {benchmarks.p1080.avgMsPerFrame} ms/frame
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">
                    Peak RTs: {benchmarks.p1080.peakLiveTextures} / 3 max
                  </div>
                </div>
                <div className="rounded border border-white/10 bg-[#0B0D12] p-3">
                  <div className="text-slate-400">2560x1440 (32-tap)</div>
                  <div className="mt-1 text-base font-bold text-blue-300">
                    {benchmarks.p1440.avgMsPerFrame} ms/frame
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">
                    Peak RTs: {benchmarks.p1440.peakLiveTextures} / 3 max
                  </div>
                </div>
              </div>
            )}
          </section>

          <section className="space-y-3 rounded-lg border border-white/10 bg-[#121621] p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold">Preview vs Export Frame Diff (`renderFrameToPng`)</h2>
                <p className="text-xs text-slate-400">
                  Verifies `urban-opener` determinism at identical timestamp t
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={25}
                  step={0.25}
                  value={compareT}
                  onChange={(ev) => setCompareT(Number(ev.target.value))}
                  className="h-8 w-20 rounded border border-white/10 bg-[#0B0D12] px-2 font-mono text-xs"
                />
                <Button
                  variant="primary"
                  size="sm"
                  disabled={compareLoading}
                  onClick={() => void handleCompareUrbanFrame()}
                >
                  <SplitSquareHorizontal className="h-3.5 w-3.5" />
                  {compareLoading ? 'Rendering...' : 'Compare t'}
                </Button>
              </div>
            </div>

            {compareState && (
              <div className="space-y-2 pt-1">
                <div className="grid grid-cols-2 gap-2">
                  <div className="overflow-hidden rounded border border-white/10 bg-black">
                    <img
                      src={compareState.previewUrl}
                      alt="Preview path PNG"
                      className="aspect-video w-full object-cover"
                    />
                    <div className="px-2 py-1 font-mono text-[10px] text-slate-300">Preview Path</div>
                  </div>
                  <div className="overflow-hidden rounded border border-white/10 bg-black">
                    <img
                      src={compareState.exportUrl}
                      alt="Export path PNG"
                      className="aspect-video w-full object-cover"
                    />
                    <div className="px-2 py-1 font-mono text-[10px] text-slate-300">Export Path</div>
                  </div>
                </div>
                <div className="flex items-center gap-2 font-mono text-[11px] text-slate-300">
                  <Cpu className="h-3.5 w-3.5 text-blue-400" />
                  <span>
                    Mismatch pixels (&gt;2/255): {compareState.diff.mismatchPixels} /{' '}
                    {compareState.diff.totalPixels} · Max channel diff:{' '}
                    {compareState.diff.maxChannelDiff}
                  </span>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
