'use client';

import { useRef, useState } from 'react';
import { Music, Trash2, Upload, X } from 'lucide-react';
import { analyzeBuffer, getAudioBuffer, importAudioFile } from '@/engine/audio/audioLibrary';
import { useProjectStore } from '@/store/projectStore';
import { useUiStore } from '@/store/uiStore';

const numCls = 'h-6 w-16 rounded border border-white/10 bg-[#0B0D12] px-1 text-right font-mono text-[11px] tabular-nums text-slate-100';

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 text-[11px] text-slate-400">
      <span className="w-16 shrink-0">{label}</span>
      {children}
    </div>
  );
}

/** Thanh nhạc: thêm nhạc, dò/chỉnh BPM + vị trí beat đầu, âm lượng, fade, khớp BPM cho các mẫu. */
export function AudioPanel() {
  const audio = useProjectStore((s) => s.project.audio);
  const setAudio = useProjectStore((s) => s.setAudio);
  const updateAudio = useProjectStore((s) => s.updateAudio);
  const applyBpm = useProjectStore((s) => s.applyBpm);
  const setOpen = useUiStore((s) => s.setAudioPanelOpen);
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [confidence, setConfidence] = useState<number | null>(null);
  const taps = useRef<number[]>([]);

  const banner = (kind: 'info' | 'error', message: string) => useUiStore.getState().setStatusBanner({ kind, message });

  const pick = async (file: File) => {
    setBusy(true);
    try {
      const { confidence: conf, ...meta } = await importAudioFile(file);
      setAudio(meta);
      setConfidence(conf);
      banner('info', `Đã thêm nhạc — dò được ${meta.bpm} BPM${conf < 0.25 ? ' (nhịp không rõ, hãy kiểm tra lại)' : ''}.`);
    } catch (e) {
      banner('error', e instanceof Error ? e.message : 'Không thêm được nhạc.');
    } finally {
      setBusy(false);
    }
  };

  const redetect = async () => {
    if (!audio) return;
    setBusy(true);
    const buf = await getAudioBuffer(audio.assetId);
    if (buf) {
      const r = analyzeBuffer(buf);
      updateAudio({ bpm: r.bpm, beatOffset: r.offset });
      setConfidence(r.confidence);
    }
    setBusy(false);
  };

  const tap = () => {
    const now = performance.now();
    const t = taps.current;
    if (t.length && now - t[t.length - 1]! > 2000) t.length = 0;
    t.push(now);
    if (t.length > 8) t.shift();
    if (t.length >= 3) {
      const avg = (t[t.length - 1]! - t[0]!) / (t.length - 1);
      updateAudio({ bpm: Math.round((60000 / avg) * 10) / 10 });
    }
  };

  const setBeatHere = () => {
    if (!audio) return;
    const period = 60 / audio.bpm;
    const local = useUiStore.getState().currentTimeSec - audio.start + audio.trimStart;
    updateAudio({ beatOffset: ((local % period) + period) % period });
  };

  return (
    <div className="absolute bottom-full left-2 z-40 mb-1 w-80 space-y-2 rounded-md border border-white/12 bg-[#171B26] p-3 shadow-2xl shadow-black/60">
      <div className="flex items-center gap-2">
        <Music className="h-4 w-4 text-blue-400" />
        <span className="flex-1 text-xs font-semibold text-slate-200">Nhạc nền</span>
        <button type="button" aria-label="Đóng" onClick={() => setOpen(false)} className="cursor-pointer rounded p-0.5 text-slate-500 hover:bg-white/10 hover:text-white">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void pick(f);
          e.target.value = '';
        }}
      />

      {!audio ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => fileRef.current?.click()}
          className="flex w-full cursor-pointer items-center justify-center gap-2 rounded border border-dashed border-white/20 py-4 text-xs text-slate-300 hover:border-blue-500/60 hover:text-blue-300 disabled:opacity-50"
        >
          <Upload className="h-4 w-4" />
          {busy ? 'Đang phân tích nhịp…' : 'Thêm file nhạc (mp3, wav, m4a…)'}
        </button>
      ) : (
        <>
          <div className="flex items-center gap-2 rounded bg-[#0B0D12] px-2 py-1.5">
            <span className="min-w-0 flex-1 truncate text-[11px] text-slate-200">{audio.name}</span>
            <span className="font-mono text-[10px] text-slate-500">{audio.duration.toFixed(1)}s</span>
            <button type="button" title="Đổi nhạc" onClick={() => fileRef.current?.click()} className="cursor-pointer text-slate-400 hover:text-white">
              <Upload className="h-3.5 w-3.5" />
            </button>
            <button type="button" title="Gỡ nhạc" onClick={() => setAudio(null)} className="cursor-pointer text-slate-400 hover:text-red-300">
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>

          <Row label="BPM">
            <input type="number" min={30} max={300} step={0.1} value={audio.bpm} onChange={(e) => updateAudio({ bpm: Math.min(300, Math.max(30, Number(e.target.value) || audio.bpm)) })} className={numCls} />
            <button type="button" onClick={() => updateAudio({ bpm: Math.max(30, audio.bpm / 2) })} className="h-6 cursor-pointer rounded bg-white/5 px-1.5 hover:bg-white/10">÷2</button>
            <button type="button" onClick={() => updateAudio({ bpm: Math.min(300, audio.bpm * 2) })} className="h-6 cursor-pointer rounded bg-white/5 px-1.5 hover:bg-white/10">×2</button>
            <button type="button" onClick={tap} title="Gõ theo nhịp 3–8 lần" className="h-6 cursor-pointer rounded bg-white/5 px-1.5 hover:bg-white/10">Tap</button>
            <button type="button" disabled={busy} onClick={() => void redetect()} className="h-6 cursor-pointer rounded bg-white/5 px-1.5 hover:bg-white/10 disabled:opacity-40">Dò lại</button>
          </Row>
          {confidence !== null && confidence < 0.25 && (
            <p className="text-[10px] text-amber-300">Nhịp không rõ ràng — hãy nghe thử rồi chỉnh BPM / dùng Tap.</p>
          )}
          <Row label="Beat 1 tại">
            <input type="number" min={0} step={0.01} value={Number(audio.beatOffset.toFixed(3))} onChange={(e) => updateAudio({ beatOffset: Math.max(0, Number(e.target.value) || 0) })} className={numCls} />
            <span>s</span>
            <button type="button" onClick={setBeatHere} title="Đặt beat tại vị trí playhead" className="h-6 cursor-pointer rounded bg-white/5 px-1.5 hover:bg-white/10">Tại playhead</button>
          </Row>
          <Row label="Âm lượng">
            <input type="range" min={0} max={1} step={0.01} value={audio.volume} onChange={(e) => updateAudio({ volume: Number(e.target.value) })} className="h-1 flex-1 cursor-pointer accent-blue-500" />
            <span className="w-8 text-right font-mono">{Math.round(audio.volume * 100)}%</span>
          </Row>
          <Row label="Bắt đầu ở">
            <input type="number" min={0} step={0.1} value={audio.start} onChange={(e) => updateAudio({ start: Math.max(0, Number(e.target.value) || 0) })} className={numCls} />
            <span>s của video</span>
          </Row>
          <Row label="Bỏ đoạn đầu">
            <input type="number" min={0} max={Math.max(0, audio.duration - 1)} step={0.1} value={audio.trimStart} onChange={(e) => updateAudio({ trimStart: Math.max(0, Number(e.target.value) || 0) })} className={numCls} />
            <span>s của nhạc</span>
          </Row>
          <Row label="Mờ dần cuối">
            <input type="number" min={0} max={30} step={0.1} value={audio.fadeOutSec} onChange={(e) => updateAudio({ fadeOutSec: Math.max(0, Number(e.target.value) || 0) })} className={numCls} />
            <span>s</span>
          </Row>

          <div className="flex flex-wrap gap-1.5 border-t border-white/10 pt-2">
            <button type="button" onClick={() => { applyBpm(audio.bpm, false); banner('info', `Đã đặt ${audio.bpm} BPM cho các mẫu đang dùng.`); }} className="cursor-pointer rounded bg-blue-600/25 px-2 py-1 text-[11px] text-blue-200 hover:bg-blue-600/40">
              Khớp BPM cho các mẫu
            </button>
            <button type="button" onClick={() => { applyBpm(audio.bpm, true); banner('info', 'Đã làm tròn độ dài section theo nửa nhịp.'); }} className="cursor-pointer rounded bg-blue-600/25 px-2 py-1 text-[11px] text-blue-200 hover:bg-blue-600/40">
              Khớp độ dài vào nhịp
            </button>
          </div>
        </>
      )}
    </div>
  );
}
