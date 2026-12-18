import type * as THREE from 'three';
import type { EasingName } from '@/lib/easing';

export type TextureTier = 512 | 1024 | 2048;

export type Vec3 = [number, number, number];

export interface CameraKeyframe {
  time: number;
  position: Vec3;
  target: Vec3;
  roll: number; // radians
  fov: number; // degrees
  easing?: EasingName;
}

export interface CameraPose {
  position: Vec3;
  target: Vec3;
  roll: number; // radians
  fov: number; // degrees
}

export interface ThreeHost {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  isSoftwareGl: boolean;
  render: () => void;
  getDrawCalls: () => number;
  destroy: () => void;
}

export interface ThreeRuntimeStats {
  visibleCards: number;
  drawCalls: number;
  textureMemoryBytes: number;
  budgetBytes: number;
  activeTextures: number;
  isSoftwareGl: boolean;
  frameMs: number;
  videoFallbackCount: number;
}

export interface ThreeCardSpec {
  id: string;
  assetId: string;
  position: Vec3;
  rotation: Vec3;
  width: number;
  height: number;
  aspectRatio: number;
  startTime?: number;
  endTime?: number;
  tierHint?: TextureTier;
  tint?: string;
  tintStrength?: number;
  cropScale?: [number, number];
  cropOffset?: [number, number];
}
