import { createMixedRenderSession } from '@/engine/renderer/mixedSession';
import {
  createTemplateRenderSession,
  type TemplateRenderSession,
} from '@/engine/renderer/templateSession';
import type { FrameContext, Project } from '@/engine/types';
import {
  getTemplateGlobalParams,
  isMixedProject,
  resolveProject,
  sectionTemplateId,
} from './mix';
import { getTemplateById } from './registry';

export interface CreateProjectSessionOptions {
  project: Project;
  width: number;
  height: number;
  mode: 'preview' | 'export';
  preserveDrawingBuffer?: boolean;
  antialias?: boolean;
  safeMode?: boolean;
  onContextLost?: () => void;
}

/**
 * Factory duy nhất cho preview + export: dự án 1 template dùng đường dựng gốc,
 * dự án trộn nhiều template dùng bộ trộn. Cả hai tự áp ràng buộc liên kết giữa section
 * (media/độ dài đi theo) trước khi dựng, nên xem trước và xuất video luôn khớp nhau.
 */
export async function createProjectRenderSession(
  options: CreateProjectSessionOptions,
): Promise<TemplateRenderSession> {
  const { project, ...rest } = options;

  const inner = isMixedProject(project)
    ? await createMixedRenderSession({
        ...rest,
        template: getTemplateById(project.templateId),
        getTemplate: getTemplateById,
        templateIdOf: (s) => sectionTemplateId(project, s),
        paramsOf: (proj, tid) => getTemplateGlobalParams(proj, tid),
      })
    : await createTemplateRenderSession({ ...rest, template: getTemplateById(project.templateId) });

  const wrap = (p: Project) => resolveProject(p);

  return {
    get renderBackend() {
      return inner.renderBackend;
    },
    get canvas() {
      return inner.canvas;
    },
    init: () => inner.init(),
    prepareFrame: (p: Project, t: number, ctx: FrameContext) => inner.prepareFrame(wrap(p), t, ctx),
    renderFrame: (p: Project, t: number, ctx: FrameContext) => inner.renderFrame(wrap(p), t, ctx),
    setSafeMode: (en) => inner.setSafeMode(en),
    getRuntimeStats: () => inner.getRuntimeStats(),
    dispose: () => inner.dispose(),
  };
}
