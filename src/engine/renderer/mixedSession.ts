import { Container, Sprite, Texture } from 'pixi.js';
import { FxStack } from '@/engine/fx';
import { MediaRuntime } from '@/engine/media/mediaRuntime';
import type { ThreeRuntimeStats } from '@/engine/three/types';
import { computeTimeline, getActiveSectionsAt, type ComputedTimeline } from '@/engine/timeline/timeline';
import { TransitionComposer } from '@/engine/transitions/TransitionComposer';
import type {
  FrameContext,
  Project,
  SectionInstance,
  TemplateDefinition,
  TemplateRenderer,
  TransitionIn,
} from '@/engine/types';
import { hashString } from '@/lib/math';
import { createStageHost } from './stageHost';
import { resolveRenderBackend, type CreateTemplateSessionOptions, type TemplateRenderSession } from './templateSession';

/** Một cụm section liên tiếp thuộc cùng 1 template. */
export interface MixSegment {
  index: number;
  templateId: string;
  startTime: number;
  endTime: number;
  sectionIds: string[];
  firstTransition: TransitionIn;
}

export interface MixPlan {
  timeline: ComputedTimeline;
  segments: MixSegment[];
  /** Project con theo từng segment (section đầu bị ép thành "cut"; chuyển cảnh giữa cụm do bộ trộn xử lý). */
  subProjects: Project[];
  subTimelines: ComputedTimeline[];
}

const CUT: TransitionIn = { type: 'cut', duration: 0, easing: 'linear' };

/**
 * Chia timeline toàn cục thành các cụm liên tiếp cùng template.
 * Thuần & xác định => dùng được cho cả preview lẫn export, và test được.
 */
export function buildMixPlan(
  project: Project,
  templateIdOf: (s: SectionInstance) => string,
  paramsOf: (templateId: string) => Record<string, unknown>,
): MixPlan {
  const timeline = computeTimeline(project.sections);
  const segments: MixSegment[] = [];
  const groups: SectionInstance[][] = [];

  for (const entry of timeline.entries) {
    const tid = templateIdOf(entry.section);
    const last = segments[segments.length - 1];
    if (last && last.templateId === tid) {
      last.endTime = entry.endTime;
      last.sectionIds.push(entry.section.id);
      groups[groups.length - 1]!.push(entry.section);
    } else {
      segments.push({
        index: segments.length,
        templateId: tid,
        startTime: entry.startTime,
        endTime: entry.endTime,
        sectionIds: [entry.section.id],
        firstTransition: entry.section.transitionIn,
      });
      groups.push([entry.section]);
    }
  }

  const subProjects = segments.map((seg, i) => {
    const sections = groups[i]!.map((s, k) =>
      k === 0 ? { ...s, transitionIn: { ...CUT } } : s,
    );
    return {
      ...project,
      templateId: seg.templateId,
      globalParams: paramsOf(seg.templateId),
      templateParams: undefined,
      sections,
    } satisfies Project;
  });
  const subTimelines = subProjects.map((p) => computeTimeline(p.sections));

  return { timeline, segments, subProjects, subTimelines };
}

interface SegmentChild {
  root: Container;
  prepare(sub: Project, localT: number, ctx: FrameContext): Promise<void>;
  render(sub: Project, localT: number, ctx: FrameContext): void;
  stats(): ThreeRuntimeStats | null;
  setSafeMode?(enabled: boolean): void;
  dispose(): void;
}

export interface MixedSessionOptions extends CreateTemplateSessionOptions {
  getTemplate: (id: string) => TemplateDefinition;
  templateIdOf: (s: SectionInstance) => string;
  paramsOf: (project: Project, templateId: string) => Record<string, unknown>;
}

/**
 * Phiên dựng trộn nhiều template: mỗi cụm section chạy trong renderer gốc của template đó
 * (2D PixiJS hoặc 3D Three.js, cả hai đều được đưa về 1 Container), rồi bộ trộn chuyển cảnh
 * GLSL dùng chung ghép 2 cụm khi chúng chồng nhau.
 */
export async function createMixedRenderSession(options: MixedSessionOptions): Promise<TemplateRenderSession> {
  const { width, height, mode } = options;
  const host = await createStageHost({
    width,
    height,
    preserveDrawingBuffer: options.preserveDrawingBuffer,
    onContextLost: options.onContextLost,
  });
  const media = new MediaRuntime(mode);
  const fxStack = new FxStack();
  const composer = new TransitionComposer();
  const outputSprite = new Sprite(Texture.EMPTY);
  host.root.addChild(outputSprite);

  const pixiChildren = new Map<string, SegmentChild>();
  const threeChildren = new Map<number, SegmentChild>();
  const pending = new Map<string, Promise<SegmentChild>>();
  let safeMode = Boolean(options.safeMode);
  let lastProject: Project | null = null;
  let plan: MixPlan | null = null;

  const getPlan = (project: Project): MixPlan => {
    if (plan && lastProject === project) return plan;
    lastProject = project;
    plan = buildMixPlan(
      project,
      options.templateIdOf,
      (tid) => options.paramsOf(project, tid),
    );
    return plan;
  };

  const makeChildCtx = (p: MixPlan, seg: MixSegment, localT: number, base: FrameContext): FrameContext => {
    const tl = p.subTimelines[seg.index]!;
    return {
      ...base,
      width,
      height,
      activeSlices: getActiveSectionsAt(tl, localT),
      totalDuration: tl.totalDuration,
    };
  };

  const createPixiChild = async (tpl: TemplateDefinition): Promise<SegmentChild> => {
    const root = new Container();
    if (!tpl.createRenderer) throw new Error(`Template "${tpl.id}" không có renderer 2D.`);
    const r: TemplateRenderer = tpl.createRenderer({
      root,
      renderer: host.renderer,
      width,
      height,
      media,
      mode,
    });
    await r.init();
    return {
      root,
      prepare: async () => {},
      render: (sub, localT, ctx) => r.renderFrame(sub, localT, ctx),
      stats: () => null,
      dispose: () => {
        r.dispose();
        root.destroy({ children: true });
      },
    };
  };

  const createThreeChild = async (tpl: TemplateDefinition): Promise<SegmentChild> => {
    const [{ createThreeHost }, { ThreeBackend }] = await Promise.all([
      import('@/engine/three/threeHost'),
      import('@/engine/three/ThreeBackend'),
    ]);
    if (!tpl.createThreeRenderer) throw new Error(`Template "${tpl.id}" không có renderer 3D.`);
    const threeHost = await createThreeHost({
      width,
      height,
      // Cần giữ buffer để Pixi đọc canvas WebGL thứ hai làm texture.
      preserveDrawingBuffer: true,
      antialias: options.antialias ?? true,
    });
    const bridge = await tpl.createThreeRenderer({ host: threeHost, width, height, mode });
    const backend = new ThreeBackend(threeHost, bridge);
    backend.setSafeMode(safeMode);
    await backend.init();

    const root = new Container();
    const texture = Texture.from(threeHost.canvas);
    const sprite = new Sprite(texture);
    sprite.width = width;
    sprite.height = height;
    root.addChild(sprite);

    return {
      root,
      prepare: (sub, localT, ctx) => backend.prepareFrame(sub, localT, ctx),
      render: (sub, localT, ctx) => {
        backend.renderFrame(sub, localT, ctx);
        texture.source.update();
        sprite.width = width;
        sprite.height = height;
      },
      stats: () => backend.getStats(),
      setSafeMode: (en) => backend.setSafeMode(en),
      dispose: () => {
        sprite.texture = Texture.EMPTY;
        texture.destroy(true);
        root.destroy({ children: true });
        backend.dispose();
      },
    };
  };

  const ensureChild = async (seg: MixSegment): Promise<SegmentChild> => {
    const tpl = options.getTemplate(seg.templateId);
    const is3d = resolveRenderBackend(tpl) === 'three';
    if (is3d) {
      const hit = threeChildren.get(seg.index);
      if (hit) return hit;
    } else {
      const hit = pixiChildren.get(seg.templateId);
      if (hit) return hit;
    }
    const key = is3d ? `3d:${seg.index}` : `2d:${seg.templateId}`;
    let job = pending.get(key);
    if (!job) {
      job = (is3d ? createThreeChild(tpl) : createPixiChild(tpl)).then((child) => {
        if (is3d) threeChildren.set(seg.index, child);
        else pixiChildren.set(seg.templateId, child);
        pending.delete(key);
        return child;
      });
      job.catch(() => pending.delete(key));
      pending.set(key, job);
    }
    return job;
  };

  const childIfReady = (seg: MixSegment): SegmentChild | undefined => {
    const tpl = options.getTemplate(seg.templateId);
    return resolveRenderBackend(tpl) === 'three'
      ? threeChildren.get(seg.index)
      : pixiChildren.get(seg.templateId);
  };

  const activeSegments = (p: MixPlan, t: number): MixSegment[] => {
    const total = p.timeline.totalDuration;
    const tt = Math.min(Math.max(0, t), total);
    const out = p.segments.filter(
      (s) => tt >= s.startTime && (tt < s.endTime || (s.index === p.segments.length - 1 && tt <= s.endTime)),
    );
    return out.length > 0 ? out : [p.segments[p.segments.length - 1]!];
  };

  const releaseFarThreeChildren = (p: MixPlan, t: number) => {
    for (const [idx, child] of threeChildren) {
      const seg = p.segments[idx];
      const keep = seg && t >= seg.startTime - 2.5 && t <= seg.endTime + 1.0;
      if (!keep) {
        child.dispose();
        threeChildren.delete(idx);
      }
    }
  };

  const session: TemplateRenderSession = {
    renderBackend: 'pixi',
    canvas: host.canvas,
    async init() {},

    async prepareFrame(project, timeSec, _frameCtx) {
      const p = getPlan(project);
      const active = activeSegments(p, timeSec);
      const wanted = new Map<number, MixSegment>();
      for (const s of active) wanted.set(s.index, s);
      // Khởi động trước cụm kế tiếp (đặc biệt 3D) để tránh giật khi vào cảnh.
      for (const s of p.segments) {
        if (s.startTime > timeSec && s.startTime - timeSec < 2.0) wanted.set(s.index, s);
      }
      const children = await Promise.all([...wanted.values()].map((s) => ensureChild(s)));
      await media.prepareFrameMedia(project, timeSec);

      const jobs: Promise<void>[] = [];
      [...wanted.values()].forEach((seg, i) => {
        if (!active.includes(seg)) return;
        const localT = Math.max(0, timeSec - seg.startTime);
        const sub = p.subProjects[seg.index]!;
        jobs.push(children[i]!.prepare(sub, localT, makeChildCtx(p, seg, localT, _frameCtx)));
      });
      await Promise.all(jobs);
      releaseFarThreeChildren(p, timeSec);
    },

    renderFrame(project, timeSec, frameCtx) {
      const p = getPlan(project);
      const active = activeSegments(p, timeSec);
      const a = active[0]!;
      const b = active.length > 1 ? active[active.length - 1]! : null;
      const quality = mode === 'export' ? 'export' : 'preview';
      const degraded = quality === 'preview' && Boolean(frameCtx.previewDegraded);

      const renderSeg = (seg: MixSegment): { child: SegmentChild; localT: number } | null => {
        const child = childIfReady(seg);
        if (!child) return null;
        const localT = Math.max(0, timeSec - seg.startTime);
        child.render(p.subProjects[seg.index]!, localT, makeChildCtx(p, seg, localT, frameCtx));
        return { child, localT };
      };

      const ra = renderSeg(a);
      const rb = b ? renderSeg(b) : null;
      if (!ra) {
        host.renderer.render(host.root);
        return;
      }

      let rawProgress = 1;
      let transition: TransitionIn | undefined;
      if (b && rb) {
        const slices = getActiveSectionsAt(p.timeline, timeSec);
        const firstId = b.sectionIds[0];
        const slice = slices.find((s) => s.section.id === firstId);
        transition = b.firstTransition;
        rawProgress = slice ? slice.transitionInProgress : 1;
      }

      composer.renderFrame({
        renderer: host.renderer,
        outputSprite,
        sceneA: { container: ra.child.root, localTime: ra.localT, fxSeed: hashString(a.sectionIds[0]!) },
        sceneB: rb ? { container: rb.child.root, localTime: rb.localT, fxSeed: hashString(b!.sectionIds[0]!) } : undefined,
        transition,
        rawProgress,
        timeSec,
        seed: hashString(`${(b ?? a).sectionIds[0]}:mix`),
        width,
        height,
        quality,
        degraded,
        fxStack,
      });
      host.renderer.render(host.root);
    },

    setSafeMode(enabled) {
      safeMode = enabled;
      for (const c of threeChildren.values()) c.setSafeMode?.(enabled);
    },

    getRuntimeStats() {
      for (const c of threeChildren.values()) {
        const s = c.stats();
        if (s) return s;
      }
      return null;
    },

    dispose() {
      for (const c of pixiChildren.values()) c.dispose();
      for (const c of threeChildren.values()) c.dispose();
      pixiChildren.clear();
      threeChildren.clear();
      composer.dispose();
      fxStack.dispose();
      media.dispose();
      outputSprite.destroy();
      host.destroy();
    },
  };

  return session;
}
