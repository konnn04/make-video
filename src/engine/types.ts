import type { Container, Renderer, Texture } from 'pixi.js';
import type { ZodTypeAny } from 'zod';
import type { EasingName } from '@/lib/easing';
import type { ThreeHost } from '@/engine/three/types';
import type { ThreeRendererBridge } from '@/engine/three/ThreeBackend';

export type AspectRatio = '16:9' | '9:16' | '1:1' | '4:5';

export type TransitionDirection = 'cw' | 'ccw' | 'left' | 'right' | 'up' | 'down';

export type TransitionType =
  | 'none'
  | 'cut'
  | 'crossfade'
  | 'slideLeft'
  | 'slideUp'
  | 'zoom'
  | 'wipe'
  | 'blurDissolve'
  | 'glitch'
  | 'shutterWipe'
  | 'split_pane_slide'
  | 'cross_grid_slide'
  | 'horizontal_band_wipe'
  | 'zoomPunch'
  | 'sliceCutVertical'
  | 'sliceCutHorizontal'
  | 'blockGlitchCut'
  | 'blockWipeUp'
  | 'spinZoomWhip'
  | 'mirrorWhipVertical'
  | 'mirrorWhipDiagonal'
  | 'radialTileSpin'
  | 'flashCut';

export interface TransitionIn {
  type: TransitionType;
  duration: number;
  easing: EasingName;
  direction?: TransitionDirection;
  intensity?: number;
}

export type AssetKind = 'image' | 'video';

export interface AssetMeta {
  id: string;
  name: string;
  kind: AssetKind;
  mimeType: string;
  width: number;
  height: number;
  duration?: number; // seconds, for videos
  sizeBytes: number;
  thumbnailDataUrl?: string;
  isDemo?: boolean;
  demoSeed?: number;
}

export interface VideoPlaybackOptions {
  trimStart: number;
  endBehavior: 'loop' | 'freeze';
  speed?: number;
}

/** Ràng buộc giữa các section: media / độ dài đi theo một section khác. */
export interface SectionLink {
  /** Section nguồn. Nếu nguồn bị xoá, ràng buộc tự bị bỏ qua. */
  fromSectionId: string;
  /** Slot của section này lấy media từ section nguồn (cùng slotId, hoặc slot đầu tiên tương thích). */
  media?: boolean;
  /** Độ dài của section này luôn bằng độ dài section nguồn. */
  duration?: boolean;
}

export interface SectionInstance {
  id: string;
  /** Template sở hữu section (bỏ trống = template chính của dự án). Cho phép trộn nhiều template. */
  templateId?: string;
  typeId: string;
  /** Khoá: không bị xoá / kéo dãn / đổi chỗ nhầm. */
  locked?: boolean;
  /** Nhãn do người dùng đặt (hiện trên timeline). */
  label?: string;
  link?: SectionLink;
  duration: number;
  params: Record<string, unknown>;
  slots: Record<string, string | null>;
  mediaLists?: Record<string, string[]>;
  transitionIn: TransitionIn;
  videoOptions?: VideoPlaybackOptions;
  slotVideoOptions?: Record<string, VideoPlaybackOptions>;
}

export interface ProjectOutputConfig {
  width: number;
  height: number;
  fps: number;
}

/** Nhạc nền của dự án (blob nằm trong IndexedDB theo assetId). */
export interface ProjectAudio {
  assetId: string;
  name: string;
  /** Độ dài file nhạc (giây). */
  duration: number;
  bpm: number;
  /** Thời điểm beat đầu tiên trong file nhạc (giây). */
  beatOffset: number;
  /** 0..1 */
  volume: number;
  /** Nhạc bắt đầu ở giây thứ mấy của video (>=0). */
  start: number;
  /** Bỏ bao nhiêu giây đầu file nhạc. */
  trimStart: number;
  fadeOutSec: number;
}

export interface Project {
  version: 1;
  name: string;
  templateId: string;
  output: ProjectOutputConfig;
  globalParams: Record<string, unknown>;
  /** Tham số chung của các template phụ khi dự án trộn nhiều template (khoá = templateId). */
  templateParams?: Record<string, Record<string, unknown>>;
  sections: SectionInstance[];
  assets: Record<string, AssetMeta>;
  audio?: ProjectAudio;
}

export interface SlotDefinition {
  id: string;
  label: string;
  accepts: AssetKind[];
  required: boolean;
}

export interface SlotListDefinition {
  id: string;
  label: string;
  accepts: AssetKind[];
  minCount: number;
  maxCount: number;
}

export interface SectionTypeDefinition {
  label: string;
  schema: ZodTypeAny;
  defaultParams: Record<string, unknown>;
  slots: SlotDefinition[];
  listSlots?: SlotListDefinition[];
  minDuration: number;
  maxDuration: number;
  defaultDuration: number;
  repeatable: boolean;
  /** 'intro' luôn đứng đầu cụm, 'outro' luôn đứng cuối cụm cùng template. */
  role?: 'intro' | 'outro';
  /** Chỉ hiện các slot mà params đang dùng (vd. template tự do: slot nào có layer ảnh). */
  visibleSlots?: (params: Record<string, unknown>) => string[];
}

export interface MediaSourceAccessor {
  getImageTexture(assetId: string): Texture | null;
  getVideoTexture(
    assetId: string,
    mediaTimeSec: number,
    endBehavior: 'loop' | 'freeze',
    speed?: number,
  ): Texture | null;
  getSlotVideoTexture?(
    sectionId: string,
    slotId: string,
    assetId: string,
    mediaTimeSec: number,
    endBehavior: 'loop' | 'freeze',
    speed?: number,
  ): Texture | null;
  prepareFrameMedia?(project: Project, timeSec: number): Promise<void>;
}

export interface RendererContext {
  root: Container;
  renderer?: Renderer;
  width: number;
  height: number;
  media: MediaSourceAccessor;
  mode: 'preview' | 'export';
}

export interface ThreeRendererContext {
  host: ThreeHost;
  width: number;
  height: number;
  mode: 'preview' | 'export';
}

export interface ActiveSectionSlice {
  section: SectionInstance;
  index: number;
  startTime: number;
  endTime: number;
  localTime: number;
  localProgress: number;
  transitionInDuration: number;
  transitionInProgress: number;
  isTransitioningIn: boolean;
}

export interface FrameContext {
  width: number;
  height: number;
  fps: number;
  activeSlices: ActiveSectionSlice[];
  totalDuration: number;
  mode: 'preview' | 'export';
  /** True only in preview when measured frame time exceeds 1.5x budget; never true during export. */
  previewDegraded?: boolean;
  // Extension point for Phase 2 sub-frame motion blur accumulation
  subFrameIndex?: number;
  subFrameCount?: number;
}

export interface TemplateRenderer {
  init(): Promise<void>;
  /** Pure deterministic function of (project, timeSec). */
  renderFrame(project: Project, timeSec: number, frameCtx: FrameContext): void;
  dispose(): void;
}

export interface TemplateDefinition {
  id: string;
  name: string;
  category: string;
  description: string;
  aspectRatio: AspectRatio;
  accentColors: [string, string];
  renderBackend?: 'pixi' | 'three';
  backend?: 'pixi' | 'three';
  globalSchema: ZodTypeAny;
  defaultGlobalParams: Record<string, unknown>;
  sectionTypes: Record<string, SectionTypeDefinition>;
  createDefaultProject(): Project;
  onGlobalParamChange?(draft: Project, key: string, value: unknown): void;
  createRenderer?(ctx: RendererContext): TemplateRenderer;
  createThreeRenderer?(ctx: ThreeRendererContext): Promise<ThreeRendererBridge>;
}

