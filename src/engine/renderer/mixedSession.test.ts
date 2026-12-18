import { describe, expect, it } from 'vitest';
import { resolveProjectLinks, validateSections } from '@/engine/timeline/links';
import type { Project, SectionInstance, SectionTypeDefinition } from '@/engine/types';
import { buildMixPlan } from './mixedSession';

function sec(id: string, templateId: string, duration = 3, extra: Partial<SectionInstance> = {}): SectionInstance {
  return {
    id,
    templateId,
    typeId: 't',
    duration,
    params: {},
    slots: {},
    transitionIn: { type: 'crossfade', duration: 0.5, easing: 'linear' },
    ...extra,
  };
}

function project(sections: SectionInstance[], assets: Project['assets'] = {}): Project {
  return {
    version: 1,
    name: 'x',
    templateId: 'a',
    output: { width: 1280, height: 720, fps: 30 },
    globalParams: {},
    sections,
    assets,
  } as Project;
}

const def: SectionTypeDefinition = {
  label: 't',
  schema: undefined as never,
  defaultParams: {},
  slots: [{ id: 'photo', label: 'Ảnh', accepts: ['image'], required: true }],
  minDuration: 1,
  maxDuration: 10,
  defaultDuration: 3,
  repeatable: true,
};

describe('buildMixPlan', () => {
  it('gom các section liên tiếp cùng template và ép section đầu mỗi cụm thành cut', () => {
    const p = project([sec('1', 'a'), sec('2', 'a'), sec('3', 'b'), sec('4', 'a')]);
    const plan = buildMixPlan(p, (s) => s.templateId!, () => ({}));
    expect(plan.segments.map((s) => [s.templateId, s.sectionIds.length])).toEqual([
      ['a', 2],
      ['b', 1],
      ['a', 1],
    ]);
    expect(plan.subProjects[1]!.sections[0]!.transitionIn.type).toBe('cut');
    expect(plan.segments[1]!.firstTransition.type).toBe('crossfade');
    expect(plan.subProjects[0]!.sections[1]!.transitionIn.type).toBe('crossfade');
  });
});

describe('resolveProjectLinks', () => {
  const assets = { img1: { id: 'img1', kind: 'image' } } as unknown as Project['assets'];

  it('media và độ dài đi theo section nguồn, không sửa project gốc', () => {
    const p = project(
      [sec('1', 'a', 5, { slots: { photo: 'img1' } }), sec('2', 'a', 3, { link: { fromSectionId: '1', media: true, duration: true } })],
      assets,
    );
    const out = resolveProjectLinks(p, () => def);
    expect(out.sections[1]!.slots.photo).toBe('img1');
    expect(out.sections[1]!.duration).toBe(5);
    expect(p.sections[1]!.duration).toBe(3);
  });

  it('chuỗi liên kết A -> B -> C và vòng lặp không treo', () => {
    const p = project(
      [
        sec('1', 'a', 4, { slots: { photo: 'img1' }, link: { fromSectionId: '3', duration: true } }),
        sec('2', 'a', 3, { link: { fromSectionId: '1', media: true } }),
        sec('3', 'a', 3, { link: { fromSectionId: '2', media: true } }),
      ],
      assets,
    );
    expect(() => resolveProjectLinks(p, () => def)).not.toThrow();
  });
});

describe('validateSections', () => {
  it('báo thiếu media bắt buộc và liên kết hỏng', () => {
    const p = project([sec('1', 'a'), sec('2', 'a', 3, { link: { fromSectionId: 'zzz', media: true } })]);
    const issues = validateSections(p, { defOf: () => def, templateIdOf: (s) => s.templateId! });
    const kinds = issues.map((i) => i.kind);
    expect(kinds).toContain('missing-media');
    expect(kinds).toContain('broken-link');
  });
});
