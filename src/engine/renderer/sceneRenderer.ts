import { Sprite, Texture, type Container } from 'pixi.js';
import { FxStack, type FxLayerSpec } from '@/engine/fx';
import { TransitionComposer } from '@/engine/transitions';
import type {
  ActiveSectionSlice,
  FrameContext,
  Project,
  RendererContext,
  SectionInstance,
  TemplateRenderer,
} from '@/engine/types';
import { clamp, hashString } from '@/lib/math';
import { ImmediateScene } from './immediateScene';
import { applyContainFit, applyCoverFit } from './layoutHelpers';

export interface MediaBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PlaceMediaOptions {
  /** Phóng thêm quanh tâm khung (1 = vừa khít). */
  zoom?: number;
  /** Dịch ảnh bên trong khung (px). */
  offsetX?: number;
  offsetY?: number;
  alpha?: number;
  radius?: number;
  /** Có cắt theo khung hay không (mặc định: cắt nếu khung nhỏ hơn màn hình). */
  clip?: boolean;
  tint?: number;
  /** Màu nền khi chưa có media. */
  placeholder?: number;
  /** Giữ nguyên tỉ lệ, nằm gọn trong khung (logo). */
  contain?: boolean;
  /** Container cha (vd. container lưới được phóng to). */
  parent?: Container;
}

export interface SceneEnv {
  project: Project;
  slice: ActiveSectionSlice;
  section: SectionInstance;
  /** Tham số chung của template sở hữu section. */
  g: Record<string, unknown>;
  /** Tham số của section. */
  p: Record<string, unknown>;
  w: number;
  h: number;
  /** h / 1080: đổi px thiết kế 1080p sang px khung hiện tại. */
  s: number;
  /** Thời gian cục bộ trong section (giây). */
  t: number;
  dur: number;
  /** t / dur trong [0,1]. */
  progress: number;
  index: number;
  seed: number;
  /** Xếp media vào khung (cover-fit), trả về sprite (hoặc null nếu slot trống nhưng vẫn vẽ placeholder). */
  media: (slotId: string, box?: MediaBox, opts?: PlaceMediaOptions) => Sprite | null;
  hasMedia: (slotId: string) => boolean;
}

export type SceneDrawFn = (scene: ImmediateScene, env: SceneEnv) => FxLayerSpec[] | void;

export interface SceneRendererOptions {
  /** Lấy tham số chung của template cho một project (mặc định project.globalParams). */
  globalsOf?: (project: Project) => Record<string, unknown>;
  /** Hiệu ứng hậu kỳ áp cho mọi section (vd. vignette). */
  baseFx?: (env: SceneEnv) => FxLayerSpec[];
  flashColor?: (project: Project) => string;
}

/**
 * Renderer 2D "khai báo": template chỉ cung cấp hàm vẽ cho 1 section. Khung này lo hết phần còn lại:
 * pool node, z-order đúng, chuyển cảnh GLSL giữa 2 section, FX hậu kỳ và giải phóng bộ nhớ.
 */
export function createSceneRenderer(
  ctx: RendererContext,
  draw: SceneDrawFn,
  options: SceneRendererOptions = {},
): TemplateRenderer {
  const sceneA = new ImmediateScene();
  const sceneB = new ImmediateScene();
  const composer = new TransitionComposer();
  const fxStack = new FxStack();
  const outputSprite = new Sprite(Texture.EMPTY);

  const build = (
    scene: ImmediateScene,
    project: Project,
    slice: ActiveSectionSlice,
    frameCtx: FrameContext,
  ): { fx: FxLayerSpec[]; seed: number } => {
    scene.begin();
    const w = frameCtx.width;
    const h = frameCtx.height;
    const section = slice.section;
    const seed = hashString(`${section.id}:${slice.index}`);

    const media: SceneEnv['media'] = (slotId, box, opts = {}) => {
      const b = box ?? { x: 0, y: 0, w, h };
      const assetId = section.slots[slotId];
      const meta = assetId ? project.assets[assetId] : undefined;
      let texture: Texture | null = null;
      if (meta) {
        if (meta.kind === 'image') {
          texture = ctx.media.getImageTexture(meta.id);
        } else {
          const vo = section.slotVideoOptions?.[slotId] ?? section.videoOptions;
          const speed = vo?.speed ?? 1;
          const sampleT = slice.localTime + (vo?.trimStart ?? 0) / Math.max(0.25, speed);
          texture = ctx.media.getSlotVideoTexture
            ? ctx.media.getSlotVideoTexture(section.id, slotId, meta.id, sampleT, vo?.endBehavior ?? 'loop', speed)
            : ctx.media.getVideoTexture(meta.id, sampleT, vo?.endBehavior ?? 'loop', speed);
        }
      }

      const zoom = opts.zoom ?? 1;
      const full = b.x <= 0 && b.y <= 0 && b.w >= w - 1 && b.h >= h - 1;
      const clip = opts.clip ?? !full;
      const holder = scene.box(opts.parent);
      if (clip) scene.maskRect(holder, b.x, b.y, b.w, b.h, opts.radius ?? 0, opts.parent);
      holder.alpha = opts.alpha ?? 1;

      if (!texture) {
        const ph = scene.gfx(holder);
        ph.rect(b.x, b.y, b.w, b.h).fill(opts.placeholder ?? 0x1c2230);
        return null;
      }

      const sprite = scene.sprite(texture, holder);
      (opts.contain ? applyContainFit : applyCoverFit)(sprite, texture, b.w * zoom, b.h * zoom, b.x + b.w / 2 + (opts.offsetX ?? 0), b.y + b.h / 2 + (opts.offsetY ?? 0));
      if (opts.tint !== undefined) sprite.tint = opts.tint;
      return sprite;
    };

    const env: SceneEnv = {
      project,
      slice,
      section,
      g: options.globalsOf ? options.globalsOf(project) : project.globalParams,
      p: section.params,
      w,
      h,
      s: h / 1080,
      t: slice.localTime,
      dur: Math.max(0.1, section.duration),
      progress: clamp(slice.localProgress, 0, 1),
      index: slice.index,
      seed,
      media,
      hasMedia: (slotId) => {
        const id = section.slots[slotId];
        return Boolean(id && project.assets[id]);
      },
    };

    const fx = [...(draw(scene, env) ?? []), ...(options.baseFx?.(env) ?? [])];
    return { fx, seed };
  };

  return {
    async init() {
      ctx.root.removeChildren();
      ctx.root.addChild(outputSprite);
    },

    renderFrame(project, timeSec, frameCtx) {
      const slices = frameCtx.activeSlices;
      if (slices.length === 0 || !ctx.renderer) return;

      const quality = frameCtx.mode === 'export' ? 'export' : 'preview';
      const degraded = quality === 'preview' && Boolean(frameCtx.previewDegraded);
      const flash = options.flashColor?.(project) ?? '#FFFFFF';

      const outgoing = slices[0]!;
      const incoming = slices[slices.length - 1]!;
      const a = build(sceneA, project, outgoing, frameCtx);

      if (slices.length === 1) {
        composer.renderFrame({
          renderer: ctx.renderer,
          outputSprite,
          sceneA: { container: sceneA.root, fxSpecs: a.fx, fxSeed: a.seed, localTime: outgoing.localTime },
          timeSec,
          seed: a.seed,
          width: frameCtx.width,
          height: frameCtx.height,
          flashColorHex: flash,
          quality,
          degraded,
          fxStack,
        });
        return;
      }

      const b = build(sceneB, project, incoming, frameCtx);
      composer.renderFrame({
        renderer: ctx.renderer,
        outputSprite,
        sceneA: { container: sceneA.root, fxSpecs: a.fx, fxSeed: a.seed, localTime: outgoing.localTime },
        sceneB: { container: sceneB.root, fxSpecs: b.fx, fxSeed: b.seed, localTime: incoming.localTime },
        transition: incoming.section.transitionIn,
        rawProgress: incoming.transitionInProgress,
        timeSec,
        seed: b.seed,
        width: frameCtx.width,
        height: frameCtx.height,
        flashColorHex: flash,
        quality,
        degraded,
        fxStack,
      });
    },

    dispose() {
      composer.dispose();
      fxStack.dispose();
      sceneA.destroy();
      sceneB.destroy();
      outputSprite.destroy();
    },
  };
}
