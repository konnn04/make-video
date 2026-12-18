'use client';

import { useMemo, useState } from 'react';
import { Check, Film, Sparkles } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { resolveRenderBackend } from '@/engine/renderer/templateSession';
import type { AspectRatio, Project } from '@/engine/types';
import { t } from '@/lib/i18n';
import { useProjectStore } from '@/store/projectStore';
import { useUiStore } from '@/store/uiStore';
import { getTemplateById, TEMPLATE_REGISTRY } from '@/templates/registry';

function createHipHopCrimsonSample(): Project {
  const tpl = getTemplateById('urban-opener');
  const proj = tpl.createDefaultProject();
  proj.name = 'Hip-Hop Crimson 96 BPM (Sample)';
  tpl.onGlobalParamChange?.(proj, 'theme', 'hiphop-crimson');
  const lastIdx = proj.sections.length - 1;
  if (lastIdx >= 0) {
    proj.sections[lastIdx] = {
      ...proj.sections[lastIdx]!,
      typeId: 'outro_logo_wash',
      duration: 5.0,
      params: { wordBeforeLogo: 'WITH', tagline: 'YOURSTUDIO.TV' },
      slots: {
        media: proj.sections[0]?.slots.media ?? null,
        logo: 'urban_logo_badge',
      },
    };
  }
  return proj;
}

const SAMPLE_PROJECTS: { id: string; label: string; tag: string; build: () => Project }[] = [
  {
    id: 'sample-urban-street',
    label: 'Urban Street Yellow (128 BPM)',
    tag: '2D FX · 14 cảnh',
    build: () => getTemplateById('urban-opener').createDefaultProject(),
  },
  {
    id: 'sample-urban-crimson',
    label: 'Hip-Hop Crimson Wash (96 BPM)',
    tag: '2D FX · Outro Wash',
    build: createHipHopCrimsonSample,
  },
  {
    id: 'sample-split-film',
    label: 'Editorial Warm Film Grid (40s)',
    tag: '2D Grid · 13 cảnh',
    build: () => getTemplateById('split-grid-slideshow').createDefaultProject(),
  },
  {
    id: 'sample-kinetic-beat',
    label: 'Kinetic Beat Cards (120 BPM)',
    tag: '2D Typography · 23s',
    build: () => getTemplateById('kinetic-typography').createDefaultProject(),
  },
  {
    id: 'sample-3d-cloud',
    label: '3D Photo Cloud & Logo Flip',
    tag: '3D Three.js · 24 ảnh',
    build: () => getTemplateById('photo-cloud-logo').createDefaultProject(),
  },
  {
    id: 'sample-3d-mosaic',
    label: 'Studio 76-Tile Circle Wall',
    tag: '3D Three.js · 76 ô',
    build: () => getTemplateById('mosaic-wall').createDefaultProject(),
  },
  {
    id: 'sample-3d-cinematic',
    label: 'Dark Rack-Focus Card Wall',
    tag: '3D Three.js · Bokeh',
    build: () => getTemplateById('cinematic-card-wall').createDefaultProject(),
  },
];

function TemplateThumbnail({
  templateId,
  name,
  accentColors,
}: {
  templateId: string;
  name: string;
  accentColors: [string, string];
}) {
  if (templateId === 'urban-opener') {
    return (
      <div className="relative flex h-36 w-full flex-col justify-center overflow-hidden border-b border-white/[0.08] bg-[#111317] px-5">
        <div className="absolute inset-0 bg-[linear-gradient(115deg,rgba(247,232,0,0.16)_0%,transparent_48%,rgba(217,11,49,0.22)_100%)]" />
        <div className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full border border-white/20 bg-black/60 px-1 py-2 text-[7px] font-bold tracking-widest text-white [writing-mode:vertical-rl]">
          @YOURHANDLE
        </div>
        <div className="absolute left-5 top-4 h-1 w-10 bg-[#F7E800]" />
        <div className="relative z-10 flex flex-col items-start">
          <span className="text-[9px] font-bold tracking-[0.22em] text-[#F7E800]">
            128 BPM · GLITCH WHIP
          </span>
          <span className="mt-1 bg-[#F7E800] px-2 py-0.5 text-xl font-black tracking-tight text-[#111317]">
            URBAN OPENER
          </span>
          <span className="mt-1 text-[10px] font-semibold tracking-[0.28em] text-white/80">
            2 THEMES · 30HZ FX
          </span>
        </div>
      </div>
    );
  }

  if (templateId === 'kinetic-typography') {
    return (
      <div className="relative flex h-36 w-full flex-col justify-center overflow-hidden border-b border-white/[0.08] bg-[#1E1B1C] px-5">
        <div className="absolute right-0 top-0 bottom-0 w-1/3 bg-[#C6282B]" />
        <div className="absolute left-3 top-3 grid grid-cols-4 gap-1 opacity-25">
          {Array.from({ length: 12 }).map((_, idx) => (
            <span key={idx} className="h-1 w-1 rounded-full bg-[#E8E3E3]" />
          ))}
        </div>
        <div className="relative z-10 flex flex-col leading-none">
          <span className="text-[10px] font-bold tracking-[0.2em] text-[#E8E3E3]/70">
            120 BPM · KINETIC
          </span>
          <span className="mt-1 text-2xl font-black tracking-tight text-white">CREATE</span>
          <span
            className="text-xl font-black tracking-tight text-transparent"
            style={{ WebkitTextStroke: '1px #E8E3E3' }}
          >
            PERSONAL
          </span>
        </div>
      </div>
    );
  }

  if (templateId === 'split-grid-slideshow') {
    return (
      <div className="relative flex h-36 w-full overflow-hidden border-b border-white/[0.08] bg-[#22142B]">
        {/* Left companion 25% desaturated pane */}
        <div className="h-full w-1/4 bg-gradient-to-b from-slate-700 via-slate-600 to-slate-800 grayscale contrast-125" />
        {/* Crisp white 2px divider */}
        <div className="h-full w-[2px] shrink-0 bg-white/95" />
        {/* Right hero 75% warm film pane */}
        <div className="relative flex flex-1 items-center justify-center bg-gradient-to-br from-[#2B1B2E] via-[#8F4D37] to-[#D49762]">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_80%_25%,rgba(255,214,160,0.35),transparent_55%)]" />
          <div className="relative z-10 text-center">
            <div className="text-sm font-light tracking-[0.22em] text-white uppercase drop-shadow">
              TIMELESS FRAMES
            </div>
            <div className="mt-1 text-[9px] tracking-[0.24em] text-white/80 uppercase">
              WARM FILM · 75 / 25 GRID
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (templateId === 'photo-cloud-logo') {
    return (
      <div className="relative flex h-36 w-full items-center justify-center overflow-hidden border-b border-white/[0.08] bg-[radial-gradient(circle_at_center,#252A32_0%,#0B0C0E_85%)]">
        <div className="absolute inset-x-0 top-1/2 h-[2px] -translate-y-1/2 bg-gradient-to-r from-transparent via-[#4D7EC7] to-transparent opacity-80 blur-[1px]" />
        <div className="absolute left-6 top-5 h-10 w-14 -rotate-6 rounded-[2px] border-2 border-white/80 bg-slate-700/70 blur-[0.5px]" />
        <div className="absolute right-7 bottom-4 h-11 w-16 rotate-6 rounded-[2px] border-2 border-white/80 bg-blue-900/60 blur-[0.5px]" />
        <div className="relative z-10 flex h-16 w-16 items-center justify-center rounded-full border-2 border-white/90 bg-slate-800/90 shadow-lg">
          <span className="text-[9px] font-bold tracking-[0.18em] text-white">LOGO</span>
        </div>
      </div>
    );
  }

  if (templateId === 'mosaic-wall') {
    return (
      <div className="relative flex h-36 w-full items-center justify-center overflow-hidden border-b border-white/[0.08] bg-[#F7F8FA]">
        <div className="grid grid-cols-6 gap-[2px] opacity-85">
          {Array.from({ length: 18 }).map((_, idx) => (
            <span
              key={idx}
              className="h-4 w-4 rounded-[1px]"
              style={{
                background: idx % 3 === 0 ? '#64748B' : idx % 2 === 0 ? '#94A3B8' : '#CBD5E1',
              }}
            />
          ))}
        </div>
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="flex h-20 w-20 items-center justify-center rounded-full border-[12px] border-slate-500/30 bg-[#F7F8FA]/95 shadow-inner">
            <span className="text-[10px] font-semibold tracking-widest text-[#64748B]">
              THE CIRCLE
            </span>
          </div>
        </div>
      </div>
    );
  }

  if (templateId === 'cinematic-card-wall') {
    return (
      <div className="relative flex h-36 w-full items-center justify-center overflow-hidden border-b border-white/[0.08] bg-[#090A0E]">
        <div className="absolute -left-4 top-2 h-24 w-20 rotate-6 rounded-md bg-slate-800/70 blur-[2px] grayscale" />
        <div className="absolute -right-2 bottom-2 h-24 w-20 -rotate-6 rounded-md bg-slate-800/70 blur-[2px] grayscale" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_85%_20%,rgba(242,153,56,0.38),transparent_50%)]" />
        <div className="relative z-10 h-20 w-32 -rotate-3 rounded-lg border border-amber-400/50 bg-gradient-to-br from-amber-700/70 via-slate-700 to-slate-900 shadow-2xl flex items-end p-2">
          <span className="text-[9px] font-semibold tracking-[0.2em] text-amber-200 uppercase">
            3D CINEMATIC
          </span>
        </div>
      </div>
    );
  }

  if (templateId === 'stomp-opener') {
    return (
      <div className="relative flex h-36 w-full items-center justify-center overflow-hidden border-b border-white/[0.08] bg-[#0A0A0C]">
        <div className="absolute inset-3 grid grid-cols-3 gap-1 opacity-60">
          {Array.from({ length: 9 }).map((_, i) => (
            <div key={i} className="rounded-sm" style={{ background: i % 4 === 0 ? '#E11D48' : '#27272A' }} />
          ))}
        </div>
        <span className="relative z-10 bg-black/70 px-3 py-1 text-2xl font-black tracking-tight text-white">STOMP</span>
      </div>
    );
  }

  if (templateId === 'orange-toggle') {
    return (
      <div className="relative flex h-36 w-full items-center overflow-hidden border-b border-white/[0.08] bg-[#FF5500] px-5">
        <div className="absolute -right-6 top-1/2 h-32 w-32 -translate-y-1/2 rounded-full bg-[#FF7315] ring-8 ring-[#FF7315]/50" />
        <div className="absolute right-4 top-3 flex h-4 w-10 items-center justify-end rounded-full bg-[#FFCE00] pr-0.5">
          <span className="h-3 w-3 rounded-full bg-white" />
        </div>
        <span className="relative z-10 text-lg font-bold leading-tight text-white">
          Orange
          <br />
          Toggle
        </span>
      </div>
    );
  }

  const [c1, c2] = accentColors;
  return (
    <div
      className="relative flex h-36 items-center justify-center overflow-hidden border-b border-white/[0.08]"
      style={{
        background: `linear-gradient(135deg, ${c1} 0%, ${c2} 100%)`,
      }}
    >
      <div className="flex flex-col items-center gap-2 text-center px-4">
        <Film className="h-6 w-6 text-white/85" />
        <span className="text-sm font-semibold tracking-tight text-white drop-shadow">{name}</span>
      </div>
    </div>
  );
}

export function TemplateGalleryModal() {
  const open = useUiStore((s) => s.galleryOpen);
  const setOpen = useUiStore((s) => s.setGalleryOpen);
  const locale = useUiStore((s) => s.locale);
  const selectSection = useUiStore((s) => s.selectSection);
  const setCurrentTime = useUiStore((s) => s.setCurrentTime);

  const currentTemplateId = useProjectStore((s) => s.project.templateId);
  const selectTemplate = useProjectStore((s) => s.selectTemplate);
  const loadProjectObject = useProjectStore((s) => s.loadProjectObject);

  const [aspectFilter, setAspectFilter] = useState<'all' | AspectRatio>('all');

  const filtered = useMemo(() => {
    if (aspectFilter === 'all') return TEMPLATE_REGISTRY;
    return TEMPLATE_REGISTRY.filter((tpl) => tpl.aspectRatio === aspectFilter);
  }, [aspectFilter]);

  const handleUseTemplate = (templateId: string) => {
    selectTemplate(templateId);
    selectSection(null);
    setCurrentTime(0);
    setOpen(false);
  };

  const handleLoadSample = (build: () => Project) => {
    loadProjectObject(build());
    selectSection(null);
    setCurrentTime(0);
    setOpen(false);
  };

  return (
    <Modal
      open={open}
      onClose={() => setOpen(false)}
      title={t(locale, 'galleryTitle')}
      subtitle={t(locale, 'gallerySubtitle')}
      maxWidthClass="max-w-4xl"
    >
      <div className="mb-4 space-y-3">
        <div className="rounded-lg border border-white/[0.08] bg-[#0B0D12] p-3">
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
            <Sparkles className="h-3.5 w-3.5 text-blue-400" />
            <span>Dự án mẫu mở nhanh (Sample Projects)</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {SAMPLE_PROJECTS.map((sample) => (
              <button
                key={sample.id}
                type="button"
                onClick={() => handleLoadSample(sample.build)}
                className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#151924] px-2.5 py-1 text-[11px] text-slate-200 hover:border-blue-500/50 hover:text-white focus-visible:outline-2 focus-visible:outline-blue-500 cursor-pointer"
              >
                <span className="font-medium">{sample.label}</span>
                <span className="rounded bg-white/5 px-1 py-0.2 font-mono text-[9px] text-slate-400">
                  {sample.tag}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-1.5 rounded-lg bg-[#0B0D12] p-1 w-fit border border-white/[0.06]">
        {(['all', '16:9', '9:16'] as const).map((ratio) => (
          <button
            key={ratio}
            type="button"
            onClick={() => setAspectFilter(ratio)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              aspectFilter === ratio
                ? 'bg-blue-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {ratio === 'all' ? t(locale, 'filterAll') : ratio}
          </button>
        ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {filtered.map((tpl) => {
          const isCurrent = tpl.id === currentTemplateId;
          return (
            <div
              key={tpl.id}
              className="flex flex-col overflow-hidden rounded-lg border border-white/10 bg-[#171B26]"
            >
              <TemplateThumbnail
                templateId={tpl.id}
                name={tpl.name}
                accentColors={tpl.accentColors}
              />

              <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                <div>
                  <div className="flex items-center gap-2 text-xs text-slate-400">
                    <span>{tpl.category}</span>
                    {resolveRenderBackend(tpl) === 'three' && (
                      <span className="rounded bg-blue-500/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-blue-300">
                        3D WebGL
                      </span>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{tpl.aspectRatio}</span>
                    <span aria-hidden="true">·</span>
                    <span>{Object.keys(tpl.sectionTypes).length} loại đoạn</span>
                  </div>
                  <h3 className="mt-1.5 text-sm font-semibold text-white">{tpl.name}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-400">{tpl.description}</p>
                </div>

                <div className="flex items-center justify-end pt-1">
                  <Button
                    variant={isCurrent ? 'secondary' : 'primary'}
                    onClick={() => handleUseTemplate(tpl.id)}
                  >
                    {isCurrent && <Check className="h-3.5 w-3.5 text-emerald-400" />}
                    {t(locale, 'useTemplate')}
                  </Button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </Modal>
  );
}
