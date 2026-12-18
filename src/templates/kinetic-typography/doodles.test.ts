import { describe, expect, it } from 'vitest';
import { fitText } from '@/engine/renderer/fitText';
import { pickReadableTextColor, stepped } from '@/lib/math';
import { generateDoodleFrame } from './doodles';

describe('kinetic-typography stepped doodles, contrast, and fitText', () => {
  it('steps doodle frames at exact 8fps intervals deterministically', () => {
    expect(stepped(0.0, 8)).toBe(0);
    expect(stepped(0.124, 8)).toBe(0);
    expect(stepped(0.125, 8)).toBe(1);

    const f1 = generateDoodleFrame({
      width: 1920,
      height: 1080,
      timeSec: 0.02,
      baseSeed: 42,
      intensity: 0.85,
    });
    const f2 = generateDoodleFrame({
      width: 1920,
      height: 1080,
      timeSec: 0.11, // same 8fps bucket (step 0)
      baseSeed: 42,
      intensity: 0.85,
    });
    const f3 = generateDoodleFrame({
      width: 1920,
      height: 1080,
      timeSec: 0.15, // next 8fps bucket (step 1)
      baseSeed: 42,
      intensity: 0.85,
    });

    expect(f1.stepIndex).toBe(0);
    expect(f2.stepIndex).toBe(0);
    expect(f3.stepIndex).toBe(1);
    expect(f1).toEqual(f2);
    expect(f1).not.toEqual(f3);
  });

  it('picks high-contrast text color for dark and light palette cards', () => {
    expect(pickReadableTextColor('#1E1B1C', '#FFFFFF', '#1E1B1C')).toBe('#FFFFFF');
    expect(pickReadableTextColor('#C6282B', '#FFFFFF', '#1E1B1C')).toBe('#FFFFFF');
    expect(pickReadableTextColor('#E8E3E3', '#FFFFFF', '#1E1B1C')).toBe('#1E1B1C');
  });

  it('fits both 1-char and 120-char strings inside box without overflowing', () => {
    const box = { width: 1200, height: 260 };

    const shortRes = fitText('A', box, { fontName: 'Montserrat', fontWeight: '900' });
    expect(shortRes.measuredWidth).toBeLessThanOrEqual(box.width);
    expect(shortRes.measuredHeight).toBeLessThanOrEqual(box.height);
    expect(shortRes.fontSize).toBeGreaterThan(150);

    const longSingleLine = 'X'.repeat(120);
    const longRes = fitText(longSingleLine, box, {
      fontName: 'Montserrat',
      fontWeight: '900',
      wordWrap: false,
    });
    expect(longRes.measuredWidth).toBeLessThanOrEqual(box.width);
    expect(longRes.measuredHeight).toBeLessThanOrEqual(box.height);

    const longMultiWord = Array.from({ length: 20 }, () => 'KINETIC').join(' ');
    const wrappedRes = fitText(longMultiWord, { width: 640, height: 180 }, {
      fontName: 'Barlow Condensed',
      fontWeight: '400',
      wordWrap: true,
    });
    expect(wrappedRes.measuredWidth).toBeLessThanOrEqual(640);
    expect(wrappedRes.measuredHeight).toBeLessThanOrEqual(180);
  });
});
