import { describe, expect, it } from 'vitest';
import { detectBpm } from './detectBpm';

function clickTrack(bpm: number, offset: number, seconds: number, sr = 22050): Float32Array {
  const out = new Float32Array(sr * seconds);
  const period = 60 / bpm;
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647 - 0.5;
  };
  for (let t = offset; t < seconds; t += period) {
    const start = Math.round(t * sr);
    const beatIndex = Math.round((t - offset) / period);
    const amp = beatIndex % 4 === 0 ? 1 : 0.7;
    for (let i = 0; i < 1500 && start + i < out.length; i += 1) {
      out[start + i] += amp * Math.exp(-i / 250) * (rnd() * 2);
    }
  }
  return out;
}

describe('detectBpm', () => {
  it.each([100, 120, 128, 140])('nhận ra %i BPM và pha nhịp', (bpm) => {
    const res = detectBpm(clickTrack(bpm, 0.25, 40), 22050);
    expect(Math.abs(res.bpm - bpm)).toBeLessThan(1);
    const period = 60 / bpm;
    const d = Math.abs(((res.offset - 0.25 + period / 2) % period) - period / 2);
    expect(Math.min(d, period - d)).toBeLessThan(0.03);
    expect(res.confidence).toBeGreaterThan(0.2);
  });

  it('nhạc quá ngắn trả về mặc định, không lỗi', () => {
    expect(detectBpm(new Float32Array(1000), 22050).confidence).toBe(0);
  });
});
