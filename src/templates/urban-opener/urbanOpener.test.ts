import { describe, expect, it } from 'vitest';
import { makeVideoInstanceKey, resolveVideoSampleTime } from '@/engine/media/mediaRuntime';
import { fitText } from '@/engine/renderer/fitText';
import { quantizeToHalfBeat } from '@/engine/timeline/beatGrid';
import { urbanOpenerTemplate } from './index';
import { computeSectionTimelinePhases } from './sectionAnimator';

describe('urban-opener template: themes, beat snapping, timeline scaling, auto-fit & video speed', () => {
  it('switches themes in one click while preserving user edits to section texts and media', () => {
    const project = urbanOpenerTemplate.createDefaultProject();
    expect(project.globalParams.theme).toBe('street-yellow');
    expect(project.globalParams.accentColor).toBe('#F7E800');
    expect(project.globalParams.bpm).toBe(128);

    // Simulate user editing section text and media slot
    project.sections[0]!.params.title = 'MY CUSTOM BRAND';
    project.sections[1]!.params.word = 'TOKYO 2027';
    project.sections[1]!.slots.media = 'demo_sunset_01';

    // Switch theme to hiphop-crimson
    urbanOpenerTemplate.onGlobalParamChange?.(project, 'theme', 'hiphop-crimson');

    expect(project.globalParams.theme).toBe('hiphop-crimson');
    expect(project.globalParams.accentColor).toBe('#D90B31');
    expect(project.globalParams.displayFont).toBe('Bebas Neue');
    expect(project.globalParams.bpm).toBe(96);

    // User text and media edits remain untouched
    expect(project.sections[0]!.params.title).toBe('MY CUSTOM BRAND');
    expect(project.sections[1]!.params.word).toBe('TOKYO 2027');
    expect(project.sections[1]!.slots.media).toBe('demo_sunset_01');
  });

  it('quantizes section durations cleanly to half-beats for both 128 BPM and 96 BPM', () => {
    const halfBeat128 = 60 / 128 / 2; // 0.234375s
    const q128 = quantizeToHalfBeat(1.5, 128, { minDuration: 1.0, maxDuration: 2.5 });
    expect(Math.round(q128 / halfBeat128)).toBeCloseTo(q128 / halfBeat128, 2);

    const halfBeat96 = 60 / 96 / 2; // 0.3125s
    const q96 = quantizeToHalfBeat(1.6, 96, { minDuration: 1.0, maxDuration: 2.8 });
    expect(q96).toBeCloseTo(5 * halfBeat96, 3);
  });

  it('rescales section timeline by preserving entry/exit durations and stretching hold', () => {
    const shortPhases = computeSectionTimelinePhases(0.25, 1.6, 0.25, 0.5);
    const longPhases = computeSectionTimelinePhases(0.25, 3.0, 0.25, 0.5);

    expect(shortPhases.effectiveEntrySec).toBe(0.25);
    expect(longPhases.effectiveEntrySec).toBe(0.25);
    expect(shortPhases.effectiveExitSec).toBe(0.5);
    expect(longPhases.effectiveExitSec).toBe(0.5);
    expect(shortPhases.entryProgress).toBe(1);
    expect(longPhases.entryProgress).toBe(1);

    // 0.25s from the end of a 3.0s section is exactly 50% through the 0.5s exit animation
    const midExitLong = computeSectionTimelinePhases(2.75, 3.0, 0.25, 0.5);
    expect(midExitLong.exitProgress).toBeCloseTo(0.5, 5);
  });

  it('auto-fits both very short and very long title strings within bounding box', () => {
    const box = { width: 900, height: 140 };
    const shortFit = fitText('GO', box, {
      fontName: 'Montserrat',
      fontWeight: '900',
      maxFontSize: 120,
      minFontSize: 18,
    });
    const longFit = fitText(
      'THIS IS AN EXTRAORDINARILY LONG URBAN OPENER HEADLINE THAT MUST SHRINK TO FIT',
      box,
      {
        fontName: 'Montserrat',
        fontWeight: '900',
        maxFontSize: 120,
        minFontSize: 14,
      },
    );

    expect(shortFit.fontSize).toBeLessThanOrEqual(120);
    expect(shortFit.measuredWidth).toBeLessThanOrEqual(box.width);
    expect(longFit.fontSize).toBeLessThan(shortFit.fontSize);
    expect(longFit.fontSize).toBeGreaterThanOrEqual(14);
    expect(longFit.measuredWidth).toBeLessThanOrEqual(box.width * 1.02);
  });

  it('supports independent per-slot video keys and 0.5x-2x playback speed math', () => {
    const keyA = makeVideoInstanceKey('sec_A', 'media', 'clip_01');
    const keyB = makeVideoInstanceKey('sec_B', 'media', 'clip_01');
    expect(keyA).not.toBe(keyB);

    // 2x speed advances twice as fast through a 4.0s clip
    expect(resolveVideoSampleTime(1.2, 4.0, 0.5, 'loop', 2.0)).toBeCloseTo(0.5 + 2.4, 5);
    // 0.5x speed advances half as fast
    expect(resolveVideoSampleTime(1.2, 4.0, 0.5, 'freeze', 0.5)).toBeCloseTo(0.5 + 0.6, 5);
  });
});
