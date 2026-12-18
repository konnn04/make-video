import { ALL_FORMATS, BlobSource, Input } from 'mediabunny';
import type { AssetMeta, Project } from '@/engine/types';
import { saveAssetBlob } from '@/lib/idb';
import { createId } from '@/lib/ids';

const ACCEPTED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/gif',
]);

const ACCEPTED_VIDEO_TYPES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/x-matroska',
]);

export async function ingestMediaFile(file: File): Promise<AssetMeta> {
  const isImage = file.type.startsWith('image/') || ACCEPTED_IMAGE_TYPES.has(file.type);
  const isVideo = file.type.startsWith('video/') || ACCEPTED_VIDEO_TYPES.has(file.type);

  if (!isImage && !isVideo) {
    throw new Error(`Định dạng tệp không được hỗ trợ (${file.type || file.name}). Chỉ hỗ trợ ảnh hoặc video.`);
  }

  const assetId = createId(isImage ? 'img' : 'vid');

  if (isImage) {
    const bitmap = await createImageBitmap(file);
    try {
      const thumb = renderBitmapThumbnail(bitmap, 160, 90);
      await saveAssetBlob(assetId, file);
      return {
        id: assetId,
        name: file.name,
        kind: 'image',
        mimeType: file.type || 'image/png',
        width: bitmap.width,
        height: bitmap.height,
        sizeBytes: file.size,
        thumbnailDataUrl: thumb,
      };
    } finally {
      bitmap.close();
    }
  }

  // Video ingestion via Mediabunny metadata probe with HTMLVideoElement fallback
  const meta = await probeVideoMetadata(file);
  await saveAssetBlob(assetId, file);

  return {
    id: assetId,
    name: file.name,
    kind: 'video',
    mimeType: file.type || 'video/mp4',
    width: meta.width,
    height: meta.height,
    duration: meta.duration,
    sizeBytes: file.size,
    thumbnailDataUrl: meta.thumbnailDataUrl,
  };
}

async function probeVideoMetadata(
  file: File,
): Promise<{ width: number; height: number; duration: number; thumbnailDataUrl?: string }> {
  try {
    const input = new Input({
      source: new BlobSource(file),
      formats: ALL_FORMATS,
    });
    try {
      const track = await input.getPrimaryVideoTrack();
      if (track) {
        const duration = await track.computeDuration();
        const width = track.displayWidth || 1280;
        const height = track.displayHeight || 720;
        const thumb = await extractVideoElementThumbnail(file);
        return { width, height, duration: Math.max(0.5, duration), thumbnailDataUrl: thumb };
      }
    } finally {
      input.dispose();
    }
  } catch {
    // Fall back to browser HTMLVideoElement metadata probe
  }

  return extractVideoElementMetadata(file);
}

function extractVideoElementMetadata(
  file: File,
): Promise<{ width: number; height: number; duration: number; thumbnailDataUrl?: string }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'metadata';

    const cleanup = () => URL.revokeObjectURL(url);

    video.onloadeddata = async () => {
      try {
        video.currentTime = Math.min(0.2, (video.duration || 1) * 0.1);
      } catch {
        // Ignore seek failure
      }
    };

    video.onseeked = () => {
      const thumb = renderBitmapThumbnail(video, 160, 90);
      const width = video.videoWidth || 1280;
      const height = video.videoHeight || 720;
      const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 5;
      cleanup();
      resolve({ width, height, duration, thumbnailDataUrl: thumb });
    };

    video.onloadedmetadata = () => {
      if (video.readyState >= 2) {
        const thumb = renderBitmapThumbnail(video, 160, 90);
        const width = video.videoWidth || 1280;
        const height = video.videoHeight || 720;
        const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 5;
        cleanup();
        resolve({ width, height, duration, thumbnailDataUrl: thumb });
      }
    };

    video.onerror = () => {
      cleanup();
      reject(new Error(`Không thể đọc tệp video "${file.name}".`));
    };

    video.src = url;
  });
}

async function extractVideoElementThumbnail(file: File): Promise<string | undefined> {
  try {
    const res = await extractVideoElementMetadata(file);
    return res.thumbnailDataUrl;
  } catch {
    return undefined;
  }
}

function renderBitmapThumbnail(
  source: ImageBitmap | HTMLVideoElement,
  w: number,
  h: number,
): string | undefined {
  if (typeof document === 'undefined') return undefined;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;
  ctx.fillStyle = '#0B0D12';
  ctx.fillRect(0, 0, w, h);
  try {
    ctx.drawImage(source, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', 0.75);
  } catch {
    return undefined;
  }
}

/**
 * Estimates uncompressed GPU/RAM footprint in MB for uploaded project assets.
 */
export function estimateProjectMemoryMb(project: Project): number {
  let bytes = 0;
  for (const asset of Object.values(project.assets)) {
    // 4 bytes/px RGBA texture + decode buffer multiplier for videos
    const frameBytes = asset.width * asset.height * 4;
    bytes += asset.kind === 'video' ? frameBytes * 6 + asset.sizeBytes * 0.25 : frameBytes * 1.5;
  }
  return Math.round(bytes / (1024 * 1024));
}
