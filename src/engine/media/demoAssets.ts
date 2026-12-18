import type { AssetMeta } from '@/engine/types';
import { createSeededRng } from '@/lib/math';

export const DEMO_ASSET_IDS = {
  sunset: 'demo_sunset_01',
  studio: 'demo_studio_02',
  emerald: 'demo_emerald_03',
  motionPattern: 'demo_motion_04',
  nordic: 'demo_nordic_05',
  terracotta: 'demo_terracotta_06',
} as const;

export function getDemoAssetsMetadata(): Record<string, AssetMeta> {
  return {
    [DEMO_ASSET_IDS.sunset]: {
      id: DEMO_ASSET_IDS.sunset,
      name: 'Hoàng hôn Studio (Demo)',
      kind: 'image',
      mimeType: 'image/png',
      width: 1280,
      height: 720,
      sizeBytes: 180_000,
      isDemo: true,
      demoSeed: 101,
      thumbnailDataUrl: renderDemoThumbnailDataUrl(101, false),
    },
    [DEMO_ASSET_IDS.studio]: {
      id: DEMO_ASSET_IDS.studio,
      name: 'Kiến trúc Xám Cobalt (Demo)',
      kind: 'image',
      mimeType: 'image/png',
      width: 1280,
      height: 720,
      sizeBytes: 180_000,
      isDemo: true,
      demoSeed: 202,
      thumbnailDataUrl: renderDemoThumbnailDataUrl(202, false),
    },
    [DEMO_ASSET_IDS.emerald]: {
      id: DEMO_ASSET_IDS.emerald,
      name: 'Ánh sáng Cực quang (Demo)',
      kind: 'image',
      mimeType: 'image/png',
      width: 1280,
      height: 720,
      sizeBytes: 180_000,
      isDemo: true,
      demoSeed: 303,
      thumbnailDataUrl: renderDemoThumbnailDataUrl(303, false),
    },
    [DEMO_ASSET_IDS.nordic]: {
      id: DEMO_ASSET_IDS.nordic,
      name: 'Đồi sương Bắc Âu (Demo)',
      kind: 'image',
      mimeType: 'image/png',
      width: 1280,
      height: 720,
      sizeBytes: 180_000,
      isDemo: true,
      demoSeed: 505,
      thumbnailDataUrl: renderDemoThumbnailDataUrl(505, false),
    },
    [DEMO_ASSET_IDS.terracotta]: {
      id: DEMO_ASSET_IDS.terracotta,
      name: 'Nắng Địa Trung Hải (Demo)',
      kind: 'image',
      mimeType: 'image/png',
      width: 1280,
      height: 720,
      sizeBytes: 180_000,
      isDemo: true,
      demoSeed: 606,
      thumbnailDataUrl: renderDemoThumbnailDataUrl(606, false),
    },
    [DEMO_ASSET_IDS.motionPattern]: {
      id: DEMO_ASSET_IDS.motionPattern,
      name: 'Sóng chuyển động 60fps (Demo Video)',
      kind: 'video',
      mimeType: 'video/procedural',
      width: 1280,
      height: 720,
      duration: 8,
      sizeBytes: 320_000,
      isDemo: true,
      demoSeed: 404,
      thumbnailDataUrl: renderDemoThumbnailDataUrl(404, true),
    },
  };
}

const DEMO_PALETTES: Record<number, [string, string, string]> = {
  101: ['#2A1810', '#D97706', '#FCD34D'],
  202: ['#0F172A', '#1D4ED8', '#60A5FA'],
  303: ['#064E3B', '#0D9488', '#6EE7B7'],
  404: ['#111827', '#2563EB', '#F97316'],
  505: ['#1E293B', '#475569', '#CBD5E1'],
  606: ['#451A1A', '#B45309', '#FDBA74'],
};

const STUDIO_CURATED_PALETTES: [string, string, string][] = [
  ['#1E1B4B', '#4F46E5', '#C7D2FE'],
  ['#2B141A', '#B91C1C', '#FCA5A5'],
  ['#0C232A', '#0E7490', '#A5F3FC'],
  ['#2D1E12', '#C2410C', '#FED7AA'],
  ['#1B241E', '#15803D', '#BBF7D0'],
  ['#2A1732', '#9333EA', '#E9D5FF'],
  ['#1F242D', '#475569', '#E2E8F0'],
  ['#33181E', '#DB2777', '#FBCFE8'],
  ['#1D2816', '#4D7C0F', '#D9F99D'],
  ['#172554', '#0284C7', '#BAE6FD'],
  ['#3B1D0A', '#D97706', '#FDE68A'],
  ['#18181B', '#52525B', '#F4F4F5'],
];

/**
 * Draws a deterministic gradient + geometric studio artwork onto a canvas.
 * Used both for demo image textures and animated procedural demo video frames.
 */
export function paintDemoFrame(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  width: number,
  height: number,
  seed: number,
  timeSec = 0,
): void {
  const paletteIdx = Math.abs(Math.floor(seed)) % STUDIO_CURATED_PALETTES.length;
  const colors = DEMO_PALETTES[seed] ?? STUDIO_CURATED_PALETTES[paletteIdx]!;
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, colors[0]);
  grad.addColorStop(0.55, colors[1]);
  grad.addColorStop(1, colors[2]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  const rng = createSeededRng(seed);
  ctx.save();
  for (let i = 0; i < 6; i += 1) {
    const baseCx = rng() * width;
    const baseCy = rng() * height;
    const radius = (0.14 + rng() * 0.24) * Math.min(width, height);
    const phase = rng() * Math.PI * 2;
    const dx = Math.cos(timeSec * 0.9 + phase) * width * 0.04;
    const dy = Math.sin(timeSec * 0.7 + phase) * height * 0.04;

    ctx.beginPath();
    ctx.arc(baseCx + dx, baseCy + dy, radius, 0, Math.PI * 2);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.11)' : 'rgba(0,0,0,0.16)';
    ctx.fill();
  }

  // Horizon / architectural silhouette & warm sun focal disc for photo variety
  if (rng() > 0.35) {
    const sunX = (0.22 + rng() * 0.56) * width;
    const sunY = (0.22 + rng() * 0.42) * height;
    const sunR = (0.12 + rng() * 0.14) * Math.min(width, height);
    const sunGrad = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, sunR);
    sunGrad.addColorStop(0, 'rgba(255,255,255,0.55)');
    sunGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
    ctx.fill();
  }

  // Horizon / architectural stripes
  ctx.strokeStyle = 'rgba(255,255,255,0.09)';
  ctx.lineWidth = Math.max(1, width * 0.0018);
  const step = width / 8;
  const shift = (timeSec * 40) % step;
  for (let x = -step; x < width + step; x += step) {
    ctx.beginPath();
    ctx.moveTo(x + shift, 0);
    ctx.lineTo(x + shift - height * 0.15, height);
    ctx.stroke();
  }
  ctx.restore();
}

function renderDemoThumbnailDataUrl(seed: number, isVideo: boolean, w = 128, h = 72): string {
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  paintDemoFrame(ctx, canvas.width, canvas.height, seed, isVideo ? 1.2 : 0);
  return canvas.toDataURL('image/png');
}

export interface GeneratedDemoSetOptions {
  aspectMode?: 'mixed' | 'square' | 'landscape-portrait';
  seedBase?: number;
  withThumbnailsLimit?: number;
}

const MIXED_DIMENSIONS: [number, number][] = [
  [1600, 1066], // 3:2 landscape
  [1066, 1600], // 2:3 portrait
  [1200, 1200], // 1:1 square
  [1280, 720],  // 16:9 wide
  [1080, 1350], // 4:5 portrait
];

/**
 * Deterministically creates a set of N demo studio photos for 3D multi-photo templates.
 */
export function createGeneratedDemoPhotoSet(
  prefix: string,
  count: number,
  options: GeneratedDemoSetOptions = {},
): Record<string, AssetMeta> {
  const aspectMode = options.aspectMode ?? 'mixed';
  const seedBase = options.seedBase ?? 1000;
  const thumbLimit = options.withThumbnailsLimit ?? 24;
  const result: Record<string, AssetMeta> = {};

  for (let i = 0; i < count; i += 1) {
    const id = `${prefix}_${String(i + 1).padStart(3, '0')}`;
    const seed = seedBase + i * 37;

    let width = 1200;
    let height = 1200;
    if (aspectMode === 'mixed') {
      [width, height] = MIXED_DIMENSIONS[i % MIXED_DIMENSIONS.length]!;
    } else if (aspectMode === 'landscape-portrait') {
      [width, height] = i % 2 === 0 ? [1600, 1066] : [1066, 1600];
    }

    const thumbW = width >= height ? 96 : Math.round((96 * width) / height);
    const thumbH = height >= width ? 96 : Math.round((96 * height) / width);

    result[id] = {
      id,
      name: `Ảnh Studio #${i + 1} (Demo)`,
      kind: 'image',
      mimeType: 'image/png',
      width,
      height,
      sizeBytes: 160_000,
      isDemo: true,
      demoSeed: seed,
      thumbnailDataUrl:
        i < thumbLimit ? renderDemoThumbnailDataUrl(seed, false, thumbW, thumbH) : undefined,
    };
  }

  return result;
}

