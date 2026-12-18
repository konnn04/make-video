import type * as THREE from 'three';
import { applyEasing, type EasingName } from '@/lib/easing';
import { clamp, lerp } from '@/lib/math';
import type { CameraKeyframe, CameraPose, Vec3 } from '../types';

export function catmullRomScalar(
  p0: number,
  p1: number,
  p2: number,
  p3: number,
  t: number,
): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

export function catmullRomVec3(
  p0: Vec3,
  p1: Vec3,
  p2: Vec3,
  p3: Vec3,
  t: number,
): Vec3 {
  return [
    catmullRomScalar(p0[0], p1[0], p2[0], p3[0], t),
    catmullRomScalar(p0[1], p1[1], p2[1], p3[1], t),
    catmullRomScalar(p0[2], p1[2], p2[2], p3[2], t),
  ];
}

/**
 * Evaluates a keyframe camera path at timeSec using Catmull-Rom splines
 * for position and target, and eased interpolation for roll and fov.
 * Guarantees exact continuity at every keyframe timestamp.
 */
export function evaluateCameraKeyframes(
  keyframes: CameraKeyframe[],
  timeSec: number,
): CameraPose {
  if (keyframes.length === 0) {
    return { position: [0, 0, 10], target: [0, 0, 0], roll: 0, fov: 45 };
  }
  if (keyframes.length === 1 || timeSec <= keyframes[0]!.time) {
    const first = keyframes[0]!;
    return {
      position: [...first.position],
      target: [...first.target],
      roll: first.roll,
      fov: first.fov,
    };
  }
  const last = keyframes[keyframes.length - 1]!;
  if (timeSec >= last.time) {
    return {
      position: [...last.position],
      target: [...last.target],
      roll: last.roll,
      fov: last.fov,
    };
  }

  let segIdx = 0;
  for (let i = 0; i < keyframes.length - 1; i += 1) {
    if (timeSec >= keyframes[i]!.time && timeSec <= keyframes[i + 1]!.time) {
      segIdx = i;
      break;
    }
  }

  const k0 = keyframes[Math.max(0, segIdx - 1)]!;
  const k1 = keyframes[segIdx]!;
  const k2 = keyframes[segIdx + 1]!;
  const k3 = keyframes[Math.min(keyframes.length - 1, segIdx + 2)]!;

  const span = Math.max(1e-6, k2.time - k1.time);
  const rawU = clamp((timeSec - k1.time) / span, 0, 1);
  const u = applyEasing(rawU, k2.easing ?? 'linear');

  return {
    position: catmullRomVec3(k0.position, k1.position, k2.position, k3.position, u),
    target: catmullRomVec3(k0.target, k1.target, k2.target, k3.target, u),
    roll: lerp(k1.roll, k2.roll, u),
    fov: lerp(k1.fov, k2.fov, u),
  };
}

export function sampleSplinePoints(
  keyframes: CameraKeyframe[],
  samplesPerSegment = 12,
): Vec3[] {
  if (keyframes.length === 0) return [];
  if (keyframes.length === 1) return [[...keyframes[0]!.position]];

  const points: Vec3[] = [];
  for (let i = 0; i < keyframes.length - 1; i += 1) {
    const a = keyframes[i]!;
    const b = keyframes[i + 1]!;
    const steps = Math.max(2, samplesPerSegment);
    for (let s = 0; s < steps; s += 1) {
      if (i > 0 && s === 0) continue;
      const t = lerp(a.time, b.time, s / steps);
      points.push(evaluateCameraKeyframes(keyframes, t).position);
    }
  }
  points.push([...keyframes[keyframes.length - 1]!.position]);
  return points;
}

export function dutchTilt(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function swoop(
  from: Vec3,
  to: Vec3,
  targetFrom: Vec3,
  targetTo: Vec3,
  startTime: number,
  duration: number,
  options: {
    easing?: EasingName;
    arcLift?: number;
    arcSide?: number;
    fovFrom?: number;
    fovTo?: number;
    rollFromDeg?: number;
    rollToDeg?: number;
  } = {},
): CameraKeyframe[] {
  const easing = options.easing ?? 'easeInOutCubic';
  const arcLift = options.arcLift ?? 0.35;
  const arcSide = options.arcSide ?? 0;
  const fovFrom = options.fovFrom ?? 42;
  const fovTo = options.fovTo ?? 42;
  const rollFrom = dutchTilt(options.rollFromDeg ?? 0);
  const rollTo = dutchTilt(options.rollToDeg ?? 0);

  const midPos: Vec3 = [
    (from[0] + to[0]) * 0.5 + arcSide,
    (from[1] + to[1]) * 0.5 + arcLift,
    (from[2] + to[2]) * 0.5,
  ];
  const midTarget: Vec3 = [
    (targetFrom[0] + targetTo[0]) * 0.5,
    (targetFrom[1] + targetTo[1]) * 0.5,
    (targetFrom[2] + targetTo[2]) * 0.5,
  ];

  return [
    { time: startTime, position: from, target: targetFrom, roll: rollFrom, fov: fovFrom },
    {
      time: startTime + duration * 0.5,
      position: midPos,
      target: midTarget,
      roll: lerp(rollFrom, rollTo, 0.5),
      fov: lerp(fovFrom, fovTo, 0.5),
      easing,
    },
    {
      time: startTime + duration,
      position: to,
      target: targetTo,
      roll: rollTo,
      fov: fovTo,
      easing,
    },
  ];
}

export function pushIn(
  basePos: Vec3,
  target: Vec3,
  scaleFrom: number,
  scaleTo: number,
  startTime: number,
  duration: number,
  easing: EasingName = 'easeOutCubic',
  fov = 45,
  rollDeg = 0,
): CameraKeyframe[] {
  const dx = basePos[0] - target[0];
  const dy = basePos[1] - target[1];
  const dz = basePos[2] - target[2];

  const distFactorFrom = 1 / Math.max(0.05, scaleFrom);
  const distFactorTo = 1 / Math.max(0.05, scaleTo);
  const roll = dutchTilt(rollDeg);

  return [
    {
      time: startTime,
      position: [
        target[0] + dx * distFactorFrom,
        target[1] + dy * distFactorFrom,
        target[2] + dz * distFactorFrom,
      ],
      target,
      roll,
      fov,
    },
    {
      time: startTime + duration,
      position: [
        target[0] + dx * distFactorTo,
        target[1] + dy * distFactorTo,
        target[2] + dz * distFactorTo,
      ],
      target,
      roll,
      fov,
      easing,
    },
  ];
}

export function orbit(
  target: Vec3,
  radius: number,
  azStartDeg: number,
  azEndDeg: number,
  elevDeg: number,
  startTime: number,
  duration: number,
  steps = 6,
  easing: EasingName = 'easeInOutSine',
  fov = 45,
  rollDeg = 0,
): CameraKeyframe[] {
  const count = Math.max(2, steps);
  const elev = (elevDeg * Math.PI) / 180;
  const roll = dutchTilt(rollDeg);
  const keyframes: CameraKeyframe[] = [];

  for (let i = 0; i < count; i += 1) {
    const u = i / (count - 1);
    const azDeg = lerp(azStartDeg, azEndDeg, u);
    const az = (azDeg * Math.PI) / 180;
    const x = target[0] + Math.sin(az) * Math.cos(elev) * radius;
    const y = target[1] + Math.sin(elev) * radius;
    const z = target[2] + Math.cos(az) * Math.cos(elev) * radius;

    keyframes.push({
      time: startTime + duration * u,
      position: [x, y, z],
      target: [...target],
      roll,
      fov,
      easing: i === 0 ? undefined : easing,
    });
  }
  return keyframes;
}

/**
 * Deterministic low-frequency organic camera drift derived solely from seed + timeSec.
 */
export function seededCameraDrift(
  seed: number,
  timeSec: number,
  posAmp = 0.08,
  rollAmpRad = 0.008,
): { offset: Vec3; rollOffset: number } {
  const s1 = ((seed * 1.37) % 17.3) + 0.7;
  const s2 = ((seed * 2.91) % 19.7) + 1.1;
  const s3 = ((seed * 4.13) % 23.1) + 1.9;

  const ox =
    (Math.sin(timeSec * 0.61 + s1) * 0.6 + Math.sin(timeSec * 1.37 + s2) * 0.4) * posAmp;
  const oy =
    (Math.cos(timeSec * 0.53 + s2) * 0.6 + Math.sin(timeSec * 1.19 + s3) * 0.4) * posAmp;
  const oz = Math.sin(timeSec * 0.41 + s3) * posAmp * 0.5;
  const rollOffset =
    (Math.sin(timeSec * 0.47 + s1 * 1.5) * 0.7 + Math.cos(timeSec * 0.93 + s3) * 0.3) *
    rollAmpRad;

  return { offset: [ox, oy, oz], rollOffset };
}

export class CameraRig {
  position: Vec3 = [0, 0, 10];
  target: Vec3 = [0, 0, 0];
  roll = 0;
  fov = 45;
  dolly = 1;

  setPose(pose: CameraPose): void {
    this.position = [...pose.position];
    this.target = [...pose.target];
    this.roll = pose.roll;
    this.fov = pose.fov;
  }

  setFromKeyframes(keyframes: CameraKeyframe[], timeSec: number): CameraPose {
    const pose = evaluateCameraKeyframes(keyframes, timeSec);
    this.setPose(pose);
    return pose;
  }

  addDrift(seed: number, timeSec: number, posAmp: number, rollAmpRad: number): void {
    const drift = seededCameraDrift(seed, timeSec, posAmp, rollAmpRad);
    this.position = [
      this.position[0] + drift.offset[0],
      this.position[1] + drift.offset[1],
      this.position[2] + drift.offset[2],
    ];
    this.roll += drift.rollOffset;
  }

  apply(camera: THREE.PerspectiveCamera): void {
    const dx = this.position[0] - this.target[0];
    const dy = this.position[1] - this.target[1];
    const dz = this.position[2] - this.target[2];

    camera.position.set(
      this.target[0] + dx * this.dolly,
      this.target[1] + dy * this.dolly,
      this.target[2] + dz * this.dolly,
    );

    if (Math.abs(camera.fov - this.fov) > 1e-4) {
      camera.fov = this.fov;
      camera.updateProjectionMatrix();
    }

    camera.up.set(0, 1, 0);
    camera.lookAt(this.target[0], this.target[1], this.target[2]);
    if (Math.abs(this.roll) > 1e-6) {
      camera.rotateZ(this.roll);
    }
  }
}
