import { describe, expect, it } from 'vitest';
import { getAudioBeatMarkers } from '@/engine/timeline/beatGrid';
import { activeSlots } from '@/engine/timeline/slots';
import { roleOfKey } from '@/lib/brandKit';
import { readLayers, visibleSlotsOf } from './free-canvas/layers';
import { validateProject } from './mix';
import { TEMPLATE_REGISTRY } from './registry';

describe('mọi template đã đăng ký', () => {
  it.each(TEMPLATE_REGISTRY.map((t) => [t.id, t] as const))('%s: dự án mặc định hợp lệ', (_id, tpl) => {
    const project = tpl.createDefaultProject();
    expect(project.sections.length).toBeGreaterThan(0);
    for (const sec of project.sections) {
      const def = tpl.sectionTypes[sec.typeId];
      expect(def, `${sec.typeId} thiếu định nghĩa`).toBeTruthy();
      for (const slotId of Object.keys(sec.slots)) {
        expect(def!.slots.some((s) => s.id === slotId), `slot ${slotId}`).toBe(true);
      }
    }
    // mẫu 1 template không được có xung đột nghiêm trọng
    const conflicts = validateProject(project).filter((i) => i.severity === 'conflict');
    expect(conflicts).toEqual([]);
  });
});

describe('free canvas', () => {
  it('chỉ hiện slot mà layer ảnh dùng', () => {
    const tpl = TEMPLATE_REGISTRY.find((t) => t.id === 'free-canvas')!;
    const def = tpl.sectionTypes.free_split!;
    const slots = activeSlots(def, { params: def.defaultParams });
    expect(slots.map((s) => s.id)).toEqual(['m1', 'm2']);
    expect(visibleSlotsOf({ layers: [{ kind: 'image', slot: 'm3' }] })).toEqual(['m3']);
  });
  it('bỏ qua layer hỏng, bù mặc định', () => {
    const layers = readLayers({ layers: [null, 5, { kind: 'text', text: 'x' }] });
    expect(layers).toHaveLength(1);
    expect(layers[0]!.size).toBeGreaterThan(0);
  });
});

describe('bộ màu & nhịp', () => {
  it('gán vai theo tên khoá', () => {
    expect(roleOfKey('bgColor')).toBe('bg');
    expect(roleOfKey('textColor')).toBe('text');
    expect(roleOfKey('accentColor')).toBe('accent');
    expect(roleOfKey('secondaryColor')).toBe('accent2');
    expect(roleOfKey('spaceDeep')).toBeNull();
  });
  it('vạch nhịp bám theo nhạc, tính cả beat đầu và vị trí bắt đầu', () => {
    const m = getAudioBeatMarkers(5, { bpm: 120, beatOffset: 0.25, start: 0, trimStart: 0 });
    expect(m[0]!.timeSec).toBeCloseTo(0.25);
    expect(m[1]!.timeSec).toBeCloseTo(0.75);
    const shifted = getAudioBeatMarkers(5, { bpm: 120, beatOffset: 0.25, start: 1, trimStart: 0 });
    expect(shifted[0]!.timeSec).toBeCloseTo(1.25);
  });
});
