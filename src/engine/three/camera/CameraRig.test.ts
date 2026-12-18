import { describe, expect, it } from 'vitest';
import {
  dutchTilt,
  evaluateCameraKeyframes,
  orbit,
  pushIn,
  sampleSplinePoints,
  seededCameraDrift,
  swoop,
} from './CameraRig';

describe('Three.js CameraRig', () => {
  it('hits exact keyframe endpoints and evaluates smooth Catmull-Rom intermediates', () => {
    const kfs = [
      { time: 0, position: [0, 0, 10] as [number, number, number], target: [0, 0, 0] as [number, number, number], roll: 0, fov: 45 },
      { time: 2, position: [4, 2, 6] as [number, number, number], target: [1, 0, 0] as [number, number, number], roll: 0.1, fov: 42, easing: 'easeInOutCubic' as const },
      { time: 5, position: [-2, 1, 3] as [number, number, number], target: [0, 1, -2] as [number, number, number], roll: -0.05, fov: 40, easing: 'easeOutCubic' as const },
    ];

    const start = evaluateCameraKeyframes(kfs, 0);
    expect(start.position).toEqual([0, 0, 10]);
    expect(start.fov).toBe(45);

    const mid = evaluateCameraKeyframes(kfs, 2);
    expect(mid.position[0]).toBeCloseTo(4, 6);
    expect(mid.position[1]).toBeCloseTo(2, 6);
    expect(mid.position[2]).toBeCloseTo(6, 6);
    expect(mid.roll).toBeCloseTo(0.1, 6);

    const end = evaluateCameraKeyframes(kfs, 5);
    expect(end.position).toEqual([-2, 1, 3]);
    expect(end.fov).toBe(40);

    // Continuity check around t = 2s boundary
    const before = evaluateCameraKeyframes(kfs, 1.9999);
    const after = evaluateCameraKeyframes(kfs, 2.0001);
    expect(Math.hypot(before.position[0] - after.position[0], before.position[1] - after.position[1], before.position[2] - after.position[2])).toBeLessThan(0.01);
  });

  it('builds deterministic swoop, pushIn, orbit, dutchTilt, and seededCameraDrift', () => {
    const swoopKfs = swoop([0, 0, 10], [5, 1, 4], [0, 0, 0], [5, 0, 0], 1, 2);
    expect(swoopKfs).toHaveLength(3);
    expect(evaluateCameraKeyframes(swoopKfs, 1).position).toEqual([0, 0, 10]);
    expect(evaluateCameraKeyframes(swoopKfs, 3).position).toEqual([5, 1, 4]);

    const pushKfs = pushIn([0, 0, 10], [0, 0, 0], 1.0, 2.0, 0, 2);
    expect(pushKfs[0]!.position[2]).toBeCloseTo(10, 5);
    expect(pushKfs[1]!.position[2]).toBeCloseTo(5, 5);

    const orbitKfs = orbit([0, 0, 0], 10, 0, 90, 0, 0, 3, 5);
    expect(orbitKfs[0]!.position[0]).toBeCloseTo(0, 5);
    expect(orbitKfs[0]!.position[2]).toBeCloseTo(10, 5);
    expect(orbitKfs[orbitKfs.length - 1]!.position[0]).toBeCloseTo(10, 5);
    expect(orbitKfs[orbitKfs.length - 1]!.position[2]).toBeCloseTo(0, 5);

    expect(dutchTilt(180)).toBeCloseTo(Math.PI, 6);
    expect(seededCameraDrift(707, 1.5)).toEqual(seededCameraDrift(707, 1.5));
    expect(sampleSplinePoints(swoopKfs, 6).length).toBeGreaterThan(6);
  });
});
