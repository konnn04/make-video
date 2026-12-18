import type { ProjectAudio } from '@/engine/types';
import { loadAssetBlob, saveAssetBlob } from '@/lib/idb';
import { createId } from '@/lib/ids';
import { detectBpm, type BpmResult } from './detectBpm';

const decoded = new Map<string, Promise<AudioBuffer | null>>();
const peaksCache = new Map<string, Float32Array>();

export const PEAKS_PER_SECOND = 50;

async function decodeBlob(blob: Blob): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, 1, 44100);
  return ctx.decodeAudioData(await blob.arrayBuffer());
}

/** Lấy AudioBuffer đã giải mã (cache theo assetId; đọc blob từ IndexedDB). */
export function getAudioBuffer(assetId: string): Promise<AudioBuffer | null> {
  let p = decoded.get(assetId);
  if (!p) {
    p = loadAssetBlob(assetId)
      .then((blob) => (blob ? decodeBlob(blob) : null))
      .catch(() => null);
    decoded.set(assetId, p);
  }
  return p;
}

export function monoMix(buffer: AudioBuffer, maxSeconds = 150): Float32Array {
  const n = Math.min(buffer.length, Math.floor(maxSeconds * buffer.sampleRate));
  const out = new Float32Array(n);
  const ch = buffer.numberOfChannels;
  for (let c = 0; c < ch; c += 1) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < n; i += 1) out[i] += data[i]! / ch;
  }
  return out;
}

export function analyzeBuffer(buffer: AudioBuffer): BpmResult {
  return detectBpm(monoMix(buffer), buffer.sampleRate);
}

/** Đỉnh biên độ theo thời gian (PEAKS_PER_SECOND mẫu/giây) để vẽ sóng nhạc. */
export function getPeaks(assetId: string, buffer: AudioBuffer): Float32Array {
  const cached = peaksCache.get(assetId);
  if (cached) return cached;
  const per = Math.max(1, Math.floor(buffer.sampleRate / PEAKS_PER_SECOND));
  const n = Math.ceil(buffer.length / per);
  const peaks = new Float32Array(n);
  for (let c = 0; c < buffer.numberOfChannels; c += 1) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < n; i += 1) {
      let m = peaks[i]!;
      const end = Math.min(buffer.length, (i + 1) * per);
      for (let k = i * per; k < end; k += 4) {
        const v = Math.abs(data[k]!);
        if (v > m) m = v;
      }
      peaks[i] = m;
    }
  }
  peaksCache.set(assetId, peaks);
  return peaks;
}

/** Nhập file nhạc: lưu blob, giải mã, dò BPM. */
export async function importAudioFile(file: File): Promise<ProjectAudio & { confidence: number }> {
  const buffer = await decodeBlob(file).catch(() => {
    throw new Error('Không đọc được file nhạc (định dạng không hỗ trợ).');
  });
  const assetId = createId('aud');
  await saveAssetBlob(assetId, file);
  decoded.set(assetId, Promise.resolve(buffer));
  const res = analyzeBuffer(buffer);
  return {
    assetId,
    name: file.name,
    duration: buffer.duration,
    bpm: res.bpm,
    beatOffset: res.offset,
    volume: 0.9,
    start: 0,
    trimStart: 0,
    fadeOutSec: 1.5,
    confidence: res.confidence,
  };
}

/** Dựng đoạn âm thanh cuối cùng (đã cắt/đặt vị trí/fade) dài `totalDuration` giây, để mux vào MP4. */
export async function renderAudioMix(audio: ProjectAudio, totalDuration: number): Promise<AudioBuffer | null> {
  const src = await getAudioBuffer(audio.assetId);
  if (!src || totalDuration <= 0) return null;
  const sr = 48000;
  const ctx = new OfflineAudioContext(2, Math.max(1, Math.ceil(totalDuration * sr)), sr);
  const node = ctx.createBufferSource();
  node.buffer = src;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(audio.volume, 0);
  const fade = Math.min(audio.fadeOutSec, totalDuration);
  if (fade > 0) {
    gain.gain.setValueAtTime(audio.volume, Math.max(0, totalDuration - fade));
    gain.gain.linearRampToValueAtTime(0, totalDuration);
  }
  node.connect(gain).connect(ctx.destination);
  node.start(Math.max(0, audio.start), Math.max(0, audio.trimStart));
  return ctx.startRendering();
}
