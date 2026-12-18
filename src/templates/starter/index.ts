import { Container, Graphics, Text } from 'pixi.js';
import { z } from 'zod';
import { field } from '@/engine/schema/fieldMeta';
import { createTemplateTextStyle } from '@/engine/renderer/layoutHelpers';
import { applyTransitionIn, createTransitionRig } from '@/engine/renderer/transitions';
import type {
  FrameContext,
  Project,
  RendererContext,
  TemplateDefinition,
  TemplateRenderer,
} from '@/engine/types';
import { applyEasing } from '@/lib/easing';
import { clamp, hexToNumber } from '@/lib/math';

/**
 * 1. DEFINE GLOBAL PARAMETERS WITH ZOD + UI METADATA
 * Every field wrapped with `field(zodSchema, uiMeta)` automatically generates
 * a control inside the right-hand Inspector panel.
 */
const StarterGlobalSchema = z.object({
  fontFamily: field(
    z.enum(['Plus Jakarta Sans', 'Playfair Display', 'Oswald', 'DM Sans', 'Lora', 'JetBrains Mono']).default('Plus Jakarta Sans'),
    { label: 'Phông chữ (Font)', control: 'font', group: 'Kiểu chữ' },
  ),
  accentColor: field(z.string().default('#3B82F6'), {
    label: 'Màu điểm nhấn',
    control: 'color',
    group: 'Màu sắc',
  }),
});

/**
 * 2. DEFINE PER-SECTION PARAMETERS
 * A template can expose one or multiple section types.
 * `starter` defines a single "titleCard" section as the minimal learning example.
 */
const TitleCardSchema = z.object({
  title: field(z.string().default('Xin chào TemplateStudio'), {
    label: 'Tiêu đề chính',
    control: 'text',
    group: 'Nội dung',
  }),
  subtitle: field(z.string().default('Chỉnh sửa nội dung ở bảng bên phải · Xuất MP4 trực tiếp trên trình duyệt'), {
    label: 'Phụ đề',
    control: 'textarea',
    group: 'Nội dung',
  }),
  backgroundColor: field(z.string().default('#0F172A'), {
    label: 'Màu nền',
    control: 'color',
    group: 'Giao diện',
  }),
  textColor: field(z.string().default('#F8FAFC'), {
    label: 'Màu chữ',
    control: 'color',
    group: 'Giao diện',
  }),
  fadeInSeconds: field(z.number().min(0).max(2).default(0.8), {
    label: 'Thời gian hiện chữ',
    control: 'slider',
    min: 0,
    max: 2,
    step: 0.1,
    unit: 's',
    group: 'Hiệu ứng',
  }),
});

interface CardNode {
  container: Container;
  bg: Graphics;
  accentBar: Graphics;
  titleText: Text;
  subtitleText: Text;
  wipeMask: Graphics;
  rig: ReturnType<typeof createTransitionRig>;
}

/**
 * 3. IMPLEMENT THE DETERMINISTIC RENDERER
 * Rule #1: `renderFrame(project, timeSec, frameCtx)` MUST be a pure function of its arguments.
 * Never read Date.now(), performance.now(), or Math.random() here.
 */
function createStarterRenderer(ctx: RendererContext): TemplateRenderer {
  const stageLayer = new Container();
  const nodes = new Map<string, CardNode>();

  function getOrCreateNode(sectionId: string): CardNode {
    const existing = nodes.get(sectionId);
    if (existing) return existing;

    const container = new Container();
    const bg = new Graphics();
    const accentBar = new Graphics();
    const wipeMask = new Graphics();
    const titleText = new Text({ text: '' });
    const subtitleText = new Text({ text: '' });

    titleText.anchor.set(0.5);
    subtitleText.anchor.set(0.5);

    container.addChild(bg, accentBar, titleText, subtitleText, wipeMask);
    stageLayer.addChild(container);

    const node: CardNode = {
      container,
      bg,
      accentBar,
      titleText,
      subtitleText,
      wipeMask,
      rig: createTransitionRig(),
    };
    nodes.set(sectionId, node);
    return node;
  }

  return {
    async init() {
      stageLayer.sortableChildren = true;
      ctx.root.addChild(stageLayer);
    },

    renderFrame(project: Project, timeSec: number, frameCtx: FrameContext) {
      // Hide all pooled section nodes first; only active slices become visible
      for (const node of nodes.values()) {
        node.container.visible = false;
      }

      const live = new Set(project.sections.map((sec) => sec.id));
      for (const [id, node] of nodes) {
        if (live.has(id)) continue;
        node.container.destroy({ children: true });
        nodes.delete(id);
      }

      const fontName = String(project.globalParams.fontFamily ?? 'Plus Jakarta Sans');
      const accentColor = String(project.globalParams.accentColor ?? '#3B82F6');

      for (const slice of frameCtx.activeSlices) {
        const node = getOrCreateNode(slice.section.id);
        node.container.visible = true;
        node.container.zIndex = slice.index;

        const p = slice.section.params;
        const bgColor = hexToNumber(String(p.backgroundColor ?? '#0F172A'), 0x0f172a);
        const textColor = String(p.textColor ?? '#F8FAFC');
        const fadeInSec = Math.max(0.05, Number(p.fadeInSeconds ?? 0.8));

        // Draw solid background filling exact output resolution
        node.bg.clear();
        node.bg.rect(0, 0, frameCtx.width, frameCtx.height);
        node.bg.fill(bgColor);

        // Compute deterministic text fade-in progress from localTime
        const textAlpha = applyEasing(clamp(slice.localTime / fadeInSec, 0, 1), 'easeOutCubic');
        const riseOffset = (1 - textAlpha) * (frameCtx.height * 0.03);
        const visibleAlpha = 0.45 + 0.55 * textAlpha;

        // Centered accent bar
        const barWidth = frameCtx.width * 0.08 * (0.45 + 0.55 * textAlpha);
        node.accentBar.clear();
        node.accentBar.roundRect(
          frameCtx.width / 2 - barWidth / 2,
          frameCtx.height * 0.38,
          Math.max(2, barWidth),
          Math.max(4, frameCtx.height * 0.006),
          4,
        );
        node.accentBar.fill(hexToNumber(accentColor, 0x3b82f6));

        // Update title text
        node.titleText.text = String(p.title ?? '');
        node.titleText.style = createTemplateTextStyle({
          fontName,
          fontSize: Math.round(frameCtx.height * 0.075),
          fill: textColor,
          fontWeight: '700',
          wordWrapWidth: frameCtx.width * 0.82,
        });
        node.titleText.position.set(frameCtx.width / 2, frameCtx.height * 0.48 + riseOffset);
        node.titleText.alpha = visibleAlpha;

        // Update subtitle text
        node.subtitleText.text = String(p.subtitle ?? '');
        node.subtitleText.style = createTemplateTextStyle({
          fontName,
          fontSize: Math.round(frameCtx.height * 0.032),
          fill: textColor,
          fontWeight: '400',
          wordWrapWidth: frameCtx.width * 0.72,
        });
        node.subtitleText.position.set(frameCtx.width / 2, frameCtx.height * 0.6 + riseOffset);
        node.subtitleText.alpha = visibleAlpha * 0.85;

        // Apply deterministic transitionIn (crossfade, slide, zoom, wipe, glitch...)
        applyTransitionIn({
          container: node.container,
          wipeMask: node.wipeMask,
          rig: node.rig,
          transition: slice.section.transitionIn,
          rawProgress: slice.transitionInProgress,
          isActiveTransition: slice.isTransitioningIn,
          width: frameCtx.width,
          height: frameCtx.height,
          timeSec,
        });
      }
    },

    dispose() {
      stageLayer.destroy({ children: true });
      nodes.clear();
    },
  };
}

/**
 * 4. EXPORT THE TEMPLATE PLUGIN DEFINITION
 * Register this object with one line in `src/templates/registry.ts`.
 */
export const starterTemplate: TemplateDefinition = {
  id: 'starter',
  name: 'Starter Title Card',
  category: 'Cơ bản',
  description: 'Mẫu tối giản (1 thẻ tiêu đề) có chú thích chi tiết dành cho người mới tạo template.',
  aspectRatio: '16:9',
  accentColors: ['#0F172A', '#3B82F6'],
  globalSchema: StarterGlobalSchema,
  defaultGlobalParams: {
    fontFamily: 'Plus Jakarta Sans',
    accentColor: '#3B82F6',
  },
  sectionTypes: {
    titleCard: {
      label: 'Thẻ tiêu đề (Title card)',
      schema: TitleCardSchema,
      defaultParams: {
        title: 'Xin chào TemplateStudio',
        subtitle: 'Chỉnh sửa chữ, màu nền, thời lượng và xuất MP4 trực tiếp trên trình duyệt.',
        backgroundColor: '#0F172A',
        textColor: '#F8FAFC',
        fadeInSeconds: 0.8,
      },
      slots: [],
      minDuration: 1,
      maxDuration: 15,
      defaultDuration: 4,
      repeatable: true,
    },
  },
  createDefaultProject(): Project {
    return {
      version: 1,
      name: 'Dự án Starter',
      templateId: 'starter',
      output: { width: 1920, height: 1080, fps: 30 },
      globalParams: { ...this.defaultGlobalParams },
      sections: [
        {
          id: 'sec_starter_1',
          typeId: 'titleCard',
          duration: 3.5,
          params: {
            title: 'TemplateStudio',
            subtitle: 'Biên tập video theo mẫu · 100% WebGL & WebCodecs trên trình duyệt',
            backgroundColor: '#0F172A',
            textColor: '#F8FAFC',
            fadeInSeconds: 0.8,
          },
          slots: {},
          transitionIn: { type: 'none', duration: 0, easing: 'easeInOutCubic' },
        },
        {
          id: 'sec_starter_2',
          typeId: 'titleCard',
          duration: 3.5,
          params: {
            title: 'Sẵn sàng xuất MP4 60fps',
            subtitle: 'Mọi tệp ảnh và video của bạn không bao giờ rời khỏi máy tính.',
            backgroundColor: '#1E293B',
            textColor: '#F8FAFC',
            fadeInSeconds: 0.7,
          },
          slots: {},
          transitionIn: { type: 'crossfade', duration: 0.6, easing: 'easeInOutCubic' },
        },
      ],
      assets: {},
    };
  },
  createRenderer: createStarterRenderer,
};
