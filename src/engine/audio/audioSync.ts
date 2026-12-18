import { computeTimeline } from '@/engine/timeline/timeline';
import type { ProjectAudio } from '@/engine/types';
import { useProjectStore } from '@/store/projectStore';
import { useUiStore } from '@/store/uiStore';
import { getAudioBuffer } from './audioLibrary';

/**
 * Phát nhạc nền đồng bộ với playhead khi xem trước.
 * Playhead là "đồng hồ chủ"; nếu lệch >150ms (kéo thanh, lặp, khựng) thì phát lại từ đúng vị trí.
 */
export function startAudioSync(): () => void {
  let ctx: AudioContext | null = null;
  let gain: GainNode | null = null;
  let node: AudioBufferSourceNode | null = null;
  let anchorCtx = 0;
  let anchorProj = 0;
  let playingKey = '';
  let disposed = false;

  const audioOf = (): ProjectAudio | undefined => useProjectStore.getState().project.audio;
  const keyOf = (a: ProjectAudio) => `${a.assetId}|${a.start}|${a.trimStart}|${a.volume}|${a.fadeOutSec}`;

  const stop = () => {
    try {
      node?.stop();
    } catch {
      /* đã dừng */
    }
    node?.disconnect();
    node = null;
    playingKey = '';
  };

  const play = async () => {
    const a = audioOf();
    if (!a) return stop();
    const buffer = await getAudioBuffer(a.assetId);
    if (disposed || !buffer || !useUiStore.getState().isPlaying) return;
    if (!ctx) {
      ctx = new AudioContext();
      gain = ctx.createGain();
      gain.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') await ctx.resume().catch(() => undefined);
    stop();

    const t = useUiStore.getState().currentTimeSec;
    const total = computeTimeline(useProjectStore.getState().project.sections).totalDuration;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(gain!);
    const now = ctx.currentTime;
    const local = t - a.start + a.trimStart;
    if (t < a.start) src.start(now + (a.start - t), a.trimStart);
    else if (local < buffer.duration) src.start(now, local);
    else return;

    const g = gain!.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(a.volume, now);
    const remain = Math.max(0, total - t);
    const fade = Math.min(a.fadeOutSec, remain);
    if (fade > 0) {
      g.setValueAtTime(a.volume, now + remain - fade);
      g.linearRampToValueAtTime(0, now + remain);
    }
    node = src;
    anchorCtx = now;
    anchorProj = t;
    playingKey = keyOf(a);
  };

  const check = () => {
    const ui = useUiStore.getState();
    const a = audioOf();
    if (!ui.isPlaying || !a) {
      if (node) stop();
      return;
    }
    if (!node || playingKey !== keyOf(a)) {
      void play();
      return;
    }
    const expected = anchorProj + ((ctx?.currentTime ?? 0) - anchorCtx);
    if (Math.abs(expected - ui.currentTimeSec) > 0.15) void play();
  };

  const unsubUi = useUiStore.subscribe((s, prev) => {
    if (s.isPlaying !== prev.isPlaying) check();
  });
  const unsubProject = useProjectStore.subscribe((s, prev) => {
    if (s.project.audio !== prev.project.audio) check();
  });
  const timer = window.setInterval(check, 200);

  return () => {
    disposed = true;
    unsubUi();
    unsubProject();
    window.clearInterval(timer);
    stop();
    void ctx?.close();
  };
}
