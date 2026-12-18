export interface BpmResult {
  bpm: number;
  /** Vị trí beat đầu tiên (giây) trong file, luôn nằm trong [0, 60/bpm). */
  offset: number;
  /** 0..1 — độ rõ của nhịp (thấp = nhạc không có nhịp rõ, nên chỉnh tay). */
  confidence: number;
}

const ENV_RATE = 200; // mẫu/giây của đường bao onset (5 ms)
const MIN_BPM = 70;
const MAX_BPM = 180;

/** Đường bao "độ bật" (onset) từ tín hiệu mono: năng lượng của sai phân bậc 1, trừ trung bình cục bộ. */
export function onsetEnvelope(samples: Float32Array, sampleRate: number): Float32Array {
  const hop = Math.max(1, Math.round(sampleRate / ENV_RATE));
  const n = Math.floor(samples.length / hop);
  const energy = new Float32Array(n);
  let prev = 0;
  for (let i = 0; i < n; i += 1) {
    let sum = 0;
    const base = i * hop;
    for (let k = 0; k < hop; k += 1) {
      const x = samples[base + k] ?? 0;
      const d = x - prev;
      prev = x;
      sum += d * d;
    }
    energy[i] = Math.log1p(200 * Math.sqrt(sum / hop));
  }
  const env = new Float32Array(n);
  const W = 24; // ~120ms
  let run = 0;
  for (let i = 0; i < n; i += 1) {
    run += energy[i]!;
    if (i >= W) run -= energy[i - W]!;
    const mean = run / Math.min(i + 1, W);
    env[i] = Math.max(0, energy[i]! - mean);
  }
  return env;
}

function sampleAt(env: Float32Array, pos: number): number {
  const i = Math.floor(pos);
  if (i < 0 || i + 1 >= env.length) return 0;
  const f = pos - i;
  return env[i]! * (1 - f) + env[i + 1]! * f;
}

/** Dò BPM + pha nhịp bằng bộ lược (comb) trên đường bao onset, có ưu tiên vùng nhịp phổ biến (~120). */
export function detectBpm(samples: Float32Array, sampleRate: number): BpmResult {
  const env = onsetEnvelope(samples, sampleRate);
  if (env.length < ENV_RATE * 4) return { bpm: 120, offset: 0, confidence: 0 };

  let best = { score: -Infinity, bpm: 120, phase: 0 };
  let sum = 0;
  let sumSq = 0;
  let count = 0;

  for (let bpm = MIN_BPM; bpm <= MAX_BPM; bpm += 0.25) {
    const period = (60 / bpm) * ENV_RATE;
    const beats = Math.floor((env.length - period) / period);
    if (beats < 6) continue;
    let localBest = -Infinity;
    let localPhase = 0;
    const phaseStep = Math.max(1, Math.floor(period / 80));
    for (let phase = 0; phase < period; phase += phaseStep) {
      let on = 0;
      let off = 0;
      for (let k = 0; k < beats; k += 1) {
        const p = phase + k * period;
        on += sampleAt(env, p);
        off += sampleAt(env, p + period / 2);
      }
      const score = (on - 0.6 * off) / beats;
      if (score > localBest) {
        localBest = score;
        localPhase = phase;
      }
    }
    const octave = Math.log2(bpm / 120);
    const prior = Math.exp(-(octave * octave) / (2 * 0.55 * 0.55));
    const weighted = localBest * (0.55 + 0.45 * prior);
    sum += weighted;
    sumSq += weighted * weighted;
    count += 1;
    if (weighted > best.score) best = { score: weighted, bpm, phase: localPhase };
  }

  // Tinh chỉnh pha theo từng khung (1 mẫu env) quanh giá trị tốt nhất
  const period = (60 / best.bpm) * ENV_RATE;
  let phase = best.phase;
  let top = -Infinity;
  for (let p = best.phase - period / 40; p <= best.phase + period / 40; p += 0.5) {
    let s = 0;
    for (let k = 0; p + k * period < env.length - 2; k += 1) s += sampleAt(env, p + k * period);
    if (s > top) {
      top = s;
      phase = p;
    }
  }

  let bpm = best.bpm;
  const nearest = Math.round(bpm);
  if (Math.abs(bpm - nearest) < 0.2) bpm = nearest;
  else bpm = Math.round(bpm * 10) / 10;

  const mean = sum / Math.max(1, count);
  const std = Math.sqrt(Math.max(1e-9, sumSq / Math.max(1, count) - mean * mean));
  const z = (best.score - mean) / std;
  const periodSec = 60 / bpm;
  let offset = Math.max(0, phase) / ENV_RATE;
  offset %= periodSec;

  return { bpm, offset, confidence: Math.max(0, Math.min(1, (z - 1) / 4)) };
}
