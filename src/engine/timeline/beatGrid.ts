import type { ProjectAudio, SectionTypeDefinition } from '@/engine/types';
import { clamp } from '@/lib/math';

export interface BeatMarker {
  timeSec: number;
  beatIndex: number;
  isDownbeat: boolean;
}

export function getHalfBeatSeconds(bpm: number): number {
  const safeBpm = Math.max(30, Number.isFinite(bpm) ? bpm : 120);
  return 60 / safeBpm / 2;
}

/**
 * Quantizes a section duration to multiples of a half-beat (60 / bpm / 2),
 * respecting section min/max constraints.
 */
export function quantizeToHalfBeat(
  rawDuration: number,
  bpm: number,
  def?: Pick<SectionTypeDefinition, 'minDuration' | 'maxDuration'>,
): number {
  const halfBeat = getHalfBeatSeconds(bpm);
  const steps = Math.max(1, Math.round(rawDuration / halfBeat));
  const snapped = steps * halfBeat;
  const min = def?.minDuration ?? 0.5;
  const max = def?.maxDuration ?? 60;

  // Pick nearest half-beat inside [min, max] if possible
  const clamped = clamp(snapped, min, max);
  return Number(clamped.toFixed(3));
}

export function getBeatMarkers(totalDuration: number, bpm: number): BeatMarker[] {
  const safeBpm = Math.max(30, Number.isFinite(bpm) ? bpm : 120);
  const beatSec = 60 / safeBpm;
  const markers: BeatMarker[] = [];
  if (totalDuration <= 0 || beatSec <= 0) return markers;

  const maxIndex = Math.floor(totalDuration / beatSec);
  for (let i = 0; i <= maxIndex; i += 1) {
    markers.push({
      timeSec: Number((i * beatSec).toFixed(4)),
      beatIndex: i,
      isDownbeat: i % 4 === 0,
    });
  }
  return markers;
}

/** Vạch nhịp bám theo nhạc: beat đầu của file nằm ở (start + beatOffset - trimStart) trên timeline video. */
export function getAudioBeatMarkers(
  totalDuration: number,
  audio: Pick<ProjectAudio, 'bpm' | 'beatOffset' | 'start' | 'trimStart'>,
): BeatMarker[] {
  const beat = 60 / Math.max(30, audio.bpm);
  const first = audio.start + audio.beatOffset - audio.trimStart;
  const markers: BeatMarker[] = [];
  // lùi về beat đầu tiên có thời gian >= 0, giữ chỉ số beat theo file để vạch "mạnh" (mỗi 4 beat) không nhảy
  let k = Math.ceil((Math.max(0, audio.start) - first) / beat);
  for (; ; k += 1) {
    const t = first + k * beat;
    if (t > totalDuration) break;
    if (t < Math.max(0, audio.start) - 1e-6) continue;
    markers.push({ timeSec: Number(t.toFixed(4)), beatIndex: k, isDownbeat: ((k % 4) + 4) % 4 === 0 });
  }
  return markers;
}
