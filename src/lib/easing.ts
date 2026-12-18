import { clamp } from './math';

export const EASING_OPTIONS = [
  { value: 'linear', label: 'Linear' },
  { value: 'easeInQuad', label: 'Ease In Quad' },
  { value: 'easeOutQuad', label: 'Ease Out Quad' },
  { value: 'easeInOutQuad', label: 'Ease In-Out Quad' },
  { value: 'easeInCubic', label: 'Ease In Cubic' },
  { value: 'easeOutCubic', label: 'Ease Out Cubic' },
  { value: 'easeInOutCubic', label: 'Ease In-Out Cubic' },
  { value: 'easeInExpo', label: 'Ease In Expo' },
  { value: 'easeOutExpo', label: 'Ease Out Expo' },
  { value: 'easeInOutExpo', label: 'Ease In-Out Expo' },
  { value: 'easeInSine', label: 'Ease In Sine' },
  { value: 'easeOutSine', label: 'Ease Out Sine' },
  { value: 'easeInOutSine', label: 'Ease In-Out Sine' },
  { value: 'easeOutBack', label: 'Ease Out Back' },
  { value: 'easeOutElastic', label: 'Ease Out Elastic' },
] as const;

export type EasingName = (typeof EASING_OPTIONS)[number]['value'];

export function linear(t: number): number {
  return clamp(t, 0, 1);
}

export function easeInQuad(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x;
}

export function easeOutQuad(t: number): number {
  const x = clamp(t, 0, 1);
  return 1 - (1 - x) * (1 - x);
}

export function easeInOutQuad(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

export function easeInCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * x;
}

export function easeOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return 1 - Math.pow(1 - x, 3);
}

export function easeInOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function easeInExpo(t: number): number {
  const x = clamp(t, 0, 1);
  return x === 0 ? 0 : Math.pow(2, 10 * x - 10);
}

export function easeOutExpo(t: number): number {
  const x = clamp(t, 0, 1);
  return x === 1 ? 1 : 1 - Math.pow(2, -10 * x);
}

export function easeInOutExpo(t: number): number {
  const x = clamp(t, 0, 1);
  if (x === 0) return 0;
  if (x === 1) return 1;
  return x < 0.5 ? Math.pow(2, 20 * x - 10) / 2 : (2 - Math.pow(2, -20 * x + 10)) / 2;
}

export function easeInSine(t: number): number {
  const x = clamp(t, 0, 1);
  return 1 - Math.cos((x * Math.PI) / 2);
}

export function easeOutSine(t: number): number {
  const x = clamp(t, 0, 1);
  return Math.sin((x * Math.PI) / 2);
}

export function easeInOutSine(t: number): number {
  const x = clamp(t, 0, 1);
  return -(Math.cos(Math.PI * x) - 1) / 2;
}

export function easeOutBack(t: number): number {
  const x = clamp(t, 0, 1);
  if (x === 0) return 0;
  if (x === 1) return 1;
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

export function easeOutElastic(t: number): number {
  const x = clamp(t, 0, 1);
  if (x === 0) return 0;
  if (x === 1) return 1;
  const c4 = (2 * Math.PI) / 3;
  return Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * c4) + 1;
}

export function applyEasing(t: number, easing: EasingName | string = 'easeInOutCubic'): number {
  switch (easing) {
    case 'linear':
      return linear(t);
    case 'easeInQuad':
      return easeInQuad(t);
    case 'easeOutQuad':
      return easeOutQuad(t);
    case 'easeInOutQuad':
      return easeInOutQuad(t);
    case 'easeInCubic':
      return easeInCubic(t);
    case 'easeOutCubic':
      return easeOutCubic(t);
    case 'easeInExpo':
      return easeInExpo(t);
    case 'easeOutExpo':
      return easeOutExpo(t);
    case 'easeInOutExpo':
      return easeInOutExpo(t);
    case 'easeInSine':
      return easeInSine(t);
    case 'easeOutSine':
      return easeOutSine(t);
    case 'easeInOutSine':
      return easeInOutSine(t);
    case 'easeOutBack':
      return easeOutBack(t);
    case 'easeOutElastic':
      return easeOutElastic(t);
    case 'easeInOutCubic':
    default:
      return easeInOutCubic(t);
  }
}
