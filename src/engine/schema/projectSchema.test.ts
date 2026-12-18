import { describe, expect, it } from 'vitest';
import { validateProjectJson } from './projectSchema';
import { starterTemplate } from '@/templates/starter';

describe('project JSON validation and migration', () => {
  it('accepts a valid starter template project', () => {
    const project = starterTemplate.createDefaultProject();
    const res = validateProjectJson(project);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.project.templateId).toBe('starter');
      expect(res.project.sections.length).toBeGreaterThan(0);
    }
  });

  it('migrates missing version field to version 1', () => {
    const project = starterTemplate.createDefaultProject() as unknown as Record<string, unknown>;
    delete project.version;
    const res = validateProjectJson(project);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.project.version).toBe(1);
    }
  });

  it('rejects malformed projects with an explicit error message', () => {
    const res = validateProjectJson({ version: 1, name: '', sections: [] });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toContain('Invalid project schema');
    }
  });
});
