import { BlurFilter, type Container, type Graphics } from 'pixi.js';
import type { TransitionIn } from '@/engine/types';
import { applyEasing } from '@/lib/easing';
import { clamp, lerp } from '@/lib/math';
import { GlitchRgbSplitFilter } from './filters/glitchFilter';

export interface TransitionRig {
  blurFilter: BlurFilter;
  glitchFilter: GlitchRgbSplitFilter;
}

export function createTransitionRig(): TransitionRig {
  return {
    blurFilter: new BlurFilter({ strength: 0, quality: 3 }),
    glitchFilter: new GlitchRgbSplitFilter(),
  };
}

/**
 * Deterministically configures position, scale, alpha, mask, and filters for an incoming section.
 */
export function applyTransitionIn(options: {
  container: Container;
  wipeMask: Graphics;
  rig: TransitionRig;
  transition: TransitionIn;
  rawProgress: number;
  isActiveTransition: boolean;
  width: number;
  height: number;
  timeSec: number;
}): void {
  const {
    container,
    wipeMask,
    rig,
    transition,
    rawProgress,
    isActiveTransition,
    width,
    height,
    timeSec,
  } = options;

  container.position.set(0, 0);
  container.scale.set(1);
  container.alpha = 1;
  container.mask = null;
  wipeMask.visible = false;
  container.filters = null;

  if (!isActiveTransition || transition.type === 'none') {
    container.pivot.set(0, 0);
    return;
  }

  const p = applyEasing(clamp(rawProgress, 0, 1), transition.easing);

  switch (transition.type) {
    case 'crossfade':
      container.alpha = p;
      break;

    case 'slideLeft':
      container.position.set(lerp(width, 0, p), 0);
      break;

    case 'slideUp':
      container.position.set(0, lerp(height, 0, p));
      break;

    case 'zoom': {
      const scale = lerp(1.18, 1, p);
      container.pivot.set(width / 2, height / 2);
      container.position.set(width / 2, height / 2);
      container.scale.set(scale);
      container.alpha = p;
      return;
    }

    case 'wipe': {
      wipeMask.visible = true;
      wipeMask.clear();
      wipeMask.rect(0, 0, Math.max(1, width * p), height);
      wipeMask.fill(0xffffff);
      container.mask = wipeMask;
      break;
    }

    case 'shutterWipe': {
      const openH = Math.max(2, height * p);
      wipeMask.visible = true;
      wipeMask.clear();
      wipeMask.rect(0, (height - openH) / 2, width, openH);
      wipeMask.fill(0xffffff);
      container.mask = wipeMask;
      break;
    }

    case 'split_pane_slide': {
      // Top-down / horizontal reveal aligned with split grid rhythm
      wipeMask.visible = true;
      wipeMask.clear();
      wipeMask.rect(0, 0, width, Math.max(2, height * p));
      wipeMask.fill(0xffffff);
      container.mask = wipeMask;
      container.position.set(0, lerp(height * 0.08, 0, p));
      container.alpha = clamp(p * 1.35, 0, 1);
      break;
    }

    case 'cross_grid_slide': {
      const revealW = Math.max(2, width * p);
      const revealH = Math.max(2, height * p);
      wipeMask.visible = true;
      wipeMask.clear();
      wipeMask.rect(width - revealW, 0, revealW, revealH);
      wipeMask.fill(0xffffff);
      container.mask = wipeMask;
      container.alpha = clamp(p * 1.3, 0, 1);
      break;
    }

    case 'horizontal_band_wipe': {
      const halfH = Math.max(2, (height * p) / 2);
      wipeMask.visible = true;
      wipeMask.clear();
      wipeMask.rect(0, height / 2 - halfH, width, halfH * 2);
      wipeMask.fill(0xffffff);
      container.mask = wipeMask;
      break;
    }

    case 'blurDissolve': {
      rig.blurFilter.strength = (1 - p) * 18;
      container.alpha = p;
      container.filters = [rig.blurFilter];
      break;
    }

    case 'glitch': {
      const intensity = Math.sin(p * Math.PI);
      rig.glitchFilter.setParams(intensity, timeSec + p);
      container.alpha = clamp(p * 1.4, 0, 1);
      container.filters = [rig.glitchFilter];
      break;
    }
  }

  container.pivot.set(0, 0);
}
