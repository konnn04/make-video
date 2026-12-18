import { useMemo } from 'react';
import { computeTimeline } from '@/engine/timeline/timeline';
import type { Project } from '@/engine/types';
import { resolveProject } from '@/templates/mix';
import { useProjectStore } from './projectStore';

/** Dự án đã áp ràng buộc liên kết (media/độ dài đi theo) + timeline tương ứng. */
export function useEffectiveProject(): {
  project: Project;
  effective: Project;
  timeline: ReturnType<typeof computeTimeline>;
} {
  const project = useProjectStore((s) => s.project);
  const effective = useMemo(() => resolveProject(project), [project]);
  const timeline = useMemo(() => computeTimeline(effective.sections), [effective.sections]);
  return { project, effective, timeline };
}
