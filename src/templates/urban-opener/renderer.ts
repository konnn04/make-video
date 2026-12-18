import { Container, Graphics, Sprite, Text, TextStyle, Texture } from 'pixi.js';
import {
  drawCornerSquare,
  drawCrossMark,
  drawDiagonalStripes,
  drawDotGrid,
  drawGradientWash,
  drawLineBar,
  drawSquareConfetti,
  drawVerticalPillTag,
} from '@/engine/decor';
import {
  computeSteppedIndex,
  FIXED_FX_CLOCK_HZ,
  FxStack,
  tintMultiply,
  type FxLayerSpec,
} from '@/engine/fx';
import {
  applyContainFit,
  applyCoverFit,
  applyKenBurns,
  type KenBurnsDirection,
} from '@/engine/renderer/layoutHelpers';
import { KineticText, type KineticRenderStyle } from '@/engine/text';
import { createDefaultTransitionForType, TransitionComposer } from '@/engine/transitions';
import type {
  ActiveSectionSlice,
  FrameContext,
  MediaSourceAccessor,
  Project,
  RendererContext,
  SectionInstance,
  TemplateRenderer,
  TransitionIn,
} from '@/engine/types';
import { applyEasing } from '@/lib/easing';
import { resolveFontFamily } from '@/lib/fonts';
import {
  clamp,
  hashString,
  hexToNumber,
  lerp,
  mulberry32,
  pickReadableTextColor,
} from '@/lib/math';
import { computeSectionTimelinePhases } from './sectionAnimator';

interface UrbanSceneSlot {
  root: Container;
  content: Container;
  bgGfx: Graphics;
  mediaLayer: Container;
  mainSprite: Sprite;
  panelSprites: [Sprite, Sprite, Sprite];
  panelMasks: [Graphics, Graphics, Graphics];
  washGfx: Graphics;
  boxGfx: Graphics;
  decorGfx: Graphics;
  kText1: KineticText;
  kText2: KineticText;
  ghostText: Text;
  subText: Text;
  tagText: Text;
  pillText: Text;
  footerText: Text;
  logoContainer: Container;
  logoSprite: Sprite;
  logoFallbackGfx: Graphics;
}

const KB_DIRECTIONS: KenBurnsDirection[] = ['zoomIn', 'panLeft', 'panRight', 'zoomOut', 'panUp'];

function createUrbanSceneSlot(): UrbanSceneSlot {
  const root = new Container();
  const content = new Container();
  const bgGfx = new Graphics();
  const mediaLayer = new Container();
  const mainSprite = new Sprite(Texture.EMPTY);

  const panelSprites: [Sprite, Sprite, Sprite] = [
    new Sprite(Texture.EMPTY),
    new Sprite(Texture.EMPTY),
    new Sprite(Texture.EMPTY),
  ];
  const panelMasks: [Graphics, Graphics, Graphics] = [
    new Graphics(),
    new Graphics(),
    new Graphics(),
  ];
  for (let i = 0; i < 3; i += 1) {
    panelSprites[i]!.visible = false;
    panelMasks[i]!.visible = false;
    mediaLayer.addChild(panelSprites[i]!, panelMasks[i]!);
  }
  mediaLayer.addChild(mainSprite);

  const washGfx = new Graphics();
  const boxGfx = new Graphics();
  const decorGfx = new Graphics();
  const kText1 = new KineticText(36);
  const kText2 = new KineticText(36);
  const ghostText = new Text({ text: '' });
  const subText = new Text({ text: '' });
  const tagText = new Text({ text: '' });
  const pillText = new Text({ text: '' });
  const footerText = new Text({ text: '' });

  const logoContainer = new Container();
  const logoFallbackGfx = new Graphics();
  const logoSprite = new Sprite(Texture.EMPTY);
  logoContainer.addChild(logoFallbackGfx, logoSprite);

  content.addChild(
    bgGfx,
    mediaLayer,
    washGfx,
    boxGfx,
    decorGfx,
    ghostText,
    kText1.container,
    kText2.container,
    subText,
    tagText,
    logoContainer,
    pillText,
    footerText,
  );
  root.addChild(content);

  return {
    root,
    content,
    bgGfx,
    mediaLayer,
    mainSprite,
    panelSprites,
    panelMasks,
    washGfx,
    boxGfx,
    decorGfx,
    kText1,
    kText2,
    ghostText,
    subText,
    tagText,
    pillText,
    footerText,
    logoContainer,
    logoSprite,
    logoFallbackGfx,
  };
}

function resetSlotNodes(slot: UrbanSceneSlot): void {
  slot.content.position.set(0, 0);
  slot.content.pivot.set(0, 0);
  slot.content.scale.set(1);
  slot.content.rotation = 0;
  slot.content.alpha = 1;
  slot.content.filters = null;

  slot.bgGfx.clear();
  slot.washGfx.clear();
  slot.boxGfx.clear();
  slot.decorGfx.clear();
  slot.logoFallbackGfx.clear();

  slot.mainSprite.visible = false;
  slot.mainSprite.alpha = 1;
  slot.mainSprite.tint = 0xffffff;

  for (let i = 0; i < 3; i += 1) {
    slot.panelSprites[i]!.visible = false;
    slot.panelSprites[i]!.mask = null;
    slot.panelSprites[i]!.tint = 0xffffff;
    slot.panelMasks[i]!.visible = false;
    slot.panelMasks[i]!.clear();
  }

  slot.kText1.container.visible = false;
  slot.kText2.container.visible = false;
  slot.ghostText.visible = false;
  slot.subText.visible = false;
  slot.tagText.visible = false;
  slot.pillText.visible = false;
  slot.footerText.visible = false;
  slot.logoContainer.visible = false;
  slot.logoContainer.filters = null;
  slot.logoSprite.visible = false;
}

function resolveSlotTexture(
  project: Project,
  media: MediaSourceAccessor,
  section: SectionInstance,
  slotId: string,
  localTime: number,
): { texture: Texture | null; isImage: boolean } {
  const assetId = section.slots[slotId];
  if (!assetId) return { texture: null, isImage: true };
  const meta = project.assets[assetId];
  if (!meta) return { texture: null, isImage: true };

  if (meta.kind === 'image') {
    return { texture: media.getImageTexture(assetId), isImage: true };
  }

  const opts = section.slotVideoOptions?.[slotId] ?? section.videoOptions;
  const trim = opts?.trimStart ?? 0;
  const endBehavior = opts?.endBehavior ?? 'loop';
  const speed = opts?.speed ?? 1;
  const sampleLocal = localTime + trim / Math.max(0.25, speed);

  const tex = media.getSlotVideoTexture
    ? media.getSlotVideoTexture(section.id, slotId, assetId, sampleLocal, endBehavior, speed)
    : media.getVideoTexture(assetId, sampleLocal, endBehavior, speed);

  return { texture: tex, isImage: false };
}

function setMicroLabel(
  node: Text,
  text: string,
  fontName: string,
  fontSize: number,
  colorHex: string,
  x: number,
  y: number,
  anchorX = 0.5,
  letterSpacingRatio = 0.24,
): void {
  const clean = text.trim();
  if (!clean) {
    node.visible = false;
    return;
  }
  node.visible = true;
  node.text = clean.toUpperCase();
  node.style = new TextStyle({
    fontFamily: resolveFontFamily(fontName),
    fontSize: Math.max(16, Math.round(fontSize * 2)),
    fontWeight: '600',
    fill: colorHex,
    letterSpacing: fontSize * letterSpacingRatio * 2,
  });
  node.scale.set(0.5);
  node.anchor.set(anchorX, 0.5);
  node.position.set(x, y);
}

export function createUrbanOpenerRenderer(ctx: RendererContext): TemplateRenderer {
  const fxStack = new FxStack();
  const composer = new TransitionComposer();
  const slotA = createUrbanSceneSlot();
  const slotB = createUrbanSceneSlot();
  const outputSprite = new Sprite(Texture.EMPTY);
  const directFallbackGroup = new Container();

  const populateSectionSlot = (
    slot: UrbanSceneSlot,
    project: Project,
    slice: ActiveSectionSlice,
    frameCtx: FrameContext,
  ): { fxSpecs: FxLayerSpec[]; seed: number } => {
    resetSlotNodes(slot);

    const w = frameCtx.width;
    const h = frameCtx.height;
    const g = project.globalParams;
    const sec = slice.section;
    const p = sec.params;
    const t = slice.localTime;
    const dur = Math.max(0.2, sec.duration);
    const seed = hashString(`${project.templateId}:${sec.id}:${slice.index}`);

    const themeId = String(g.theme ?? 'street-yellow');
    const accentHex = String(g.accentColor ?? '#F7E800');
    const secondaryHex = String(g.secondaryColor ?? '#FFFFFF');
    const darkHex = String(g.darkColor ?? '#111317');
    const slateHex = String(g.slateColor ?? '#4A5D68');
    const displayFont = String(g.displayFont ?? 'Montserrat');
    const displayWeight: '400' | '900' = displayFont === 'Bebas Neue' ? '400' : '900';
    const microFont = String(g.microFont ?? 'Montserrat');

    const glitchMul = clamp(Number(g.glitchIntensity ?? 0.75), 0, 1);
    const blurMul = clamp(Number(g.blurIntensity ?? 0.8), 0, 1);
    const gradeStrength = clamp(Number(g.gradeStrength ?? 0.55), 0, 1);
    const vignetteAmt = clamp(Number(g.vignette ?? 0.22), 0, 1);
    const kbDrift = clamp(Number(g.kenBurnsDrift ?? 0.05), 0, 0.2);
    const decorOn = Boolean(g.decorationsOn ?? true);
    const decorDensity = clamp(Number(g.decorDensity ?? 0.75), 0, 1);
    const decorStyle = String(g.decorStyle ?? 'cross');

    slot.bgGfx.rect(0, 0, w, h).fill(hexToNumber(darkHex, 0x111317));

    const fxSpecs: FxLayerSpec[] = [];

    // Base footage color grade (desaturated cool teal-slate for street, or crimson duotone)
    if (Boolean(g.duotoneFootage) && sec.typeId !== 'duotone_title') {
      fxSpecs.push({
        kind: 'duotone',
        params: {
          shadowColor: darkHex,
          highlightColor: themeId === 'hiphop-crimson' ? '#F4D5DC' : '#E5EEF4',
          strength: gradeStrength * 0.42,
          contrast: 1.1,
        },
      });
    } else if (gradeStrength > 0.02 && sec.typeId !== 'duotone_title') {
      fxSpecs.push({
        kind: 'duotone',
        params: {
          shadowColor: '#0E1318',
          highlightColor: '#DCE8EE',
          strength: gradeStrength * 0.24,
          contrast: 1.07,
        },
      });
    }

    // Standard full-bleed cover-fit media helper (used by sections 1..8 and 10)
    const drawPrimaryMedia = (slotName = 'media', extraZoom = 1, dimAlpha = 0.82) => {
      const resolved = resolveSlotTexture(project, ctx.media, sec, slotName, t);
      if (!resolved.texture) return;
      slot.mainSprite.visible = true;
      slot.mainSprite.alpha = dimAlpha;
      const dir = KB_DIRECTIONS[slice.index % KB_DIRECTIONS.length]!;
      applyKenBurns(
        slot.mainSprite,
        resolved.texture,
        w,
        h,
        slice.localProgress,
        resolved.isImage ? Math.max(0.04, kbDrift * 1.3) : kbDrift,
        dir,
      );
      if (extraZoom !== 1) {
        slot.mainSprite.scale.set(
          slot.mainSprite.scale.x * extraZoom,
          slot.mainSprite.scale.y * extraZoom,
        );
      }
    };

    switch (sec.typeId) {
      case 'intro_zoom_title': {
        const holdEnd = Math.min(0.7, dur * 0.5);
        const zoomSpan = Math.max(0.15, dur - holdEnd);
        const zoomRaw = clamp((t - holdEnd) / zoomSpan, 0, 1);
        const zoomEase = applyEasing(zoomRaw, 'easeInExpo');

        drawPrimaryMedia('media', lerp(1.0, 1.35, zoomEase), 0.84);

        const titleScale = lerp(1.0, 6.5, zoomEase);
        const titleAlpha = lerp(1.0, 0.35, zoomEase);
        slot.kText1.update({
          text: String(p.title ?? 'OPENER'),
          box: { width: w * 0.72, height: h * 0.14 },
          centerX: w * 0.5,
          centerY: h * 0.5,
          fontName: displayFont,
          fontWeight: displayWeight,
          maxFontSize: h * 0.046, // ~3.5-4.5% cap height
          colorHex: secondaryHex,
          trackingEm: 0.18,
          scale: titleScale,
          alpha: titleAlpha,
          outerGlowHex: p.outerGlow !== false ? '#FFFFFF' : undefined,
          outerGlowBlurPx: h * 0.014,
          localTime: t,
          revealDurationSec: 0.18,
          frameHeight: h,
          seed,
        });

        if (zoomRaw > 0.01 && blurMul > 0.01) {
          fxSpecs.push({
            kind: 'radialZoomBlur',
            params: { strengthPx: 32 * zoomEase * blurMul, center: [0.5, 0.5] },
          });
        }
        break;
      }

      case 'giant_marquee': {
        drawPrimaryMedia('media', 1.0, 0.85);

        if (p.wash === 'left-gradient') {
          drawGradientWash(slot.washGfx, {
            frameWidth: w,
            frameHeight: h,
            direction: 'left',
            colorHex: darkHex,
            alpha: 0.62,
          });
        }

        const dir = String(p.direction ?? 'left');
        const sweepX =
          dir === 'left'
            ? lerp(w * 0.7, w * 0.3, slice.localProgress)
            : dir === 'right'
              ? lerp(w * 0.3, w * 0.7, slice.localProgress)
              : lerp(w * 0.53, w * 0.47, slice.localProgress);

        const sizeFraction = clamp(Number(p.sizePct ?? 56) / 100, 0.42, 0.75);
        const renderStyle = (p.style as KineticRenderStyle) ?? 'knockout';
        const baseAlpha = clamp(Number(p.opacity ?? 0.7), 0.15, 1);

        slot.kText1.update({
          text: String(p.word ?? 'URBAN'),
          box: { width: w * 1.45, height: h * (sizeFraction + 0.1) },
          centerX: sweepX,
          centerY: h * 0.52,
          fontName: displayFont,
          fontWeight: displayWeight,
          maxFontSize: h * sizeFraction,
          colorHex: p.useAccentColor ? accentHex : secondaryHex,
          style: renderStyle,
          strokeWidthPx: h * 0.0045,
          trackingEm: 0.04,
          scale: lerp(1.04, 0.98, slice.localProgress),
          alpha: renderStyle === 'knockout' ? baseAlpha : Math.max(0.85, baseAlpha),
          localTime: t,
          revealDurationSec: 0.16,
          frameHeight: h,
          seed,
        });

        if (decorOn) {
          drawCrossMark(slot.decorGfx, {
            cx: w * 0.12,
            cy: h * 0.2,
            sizePctH: 0.042,
            frameHeight: h,
            colorHex: accentHex,
            progress: clamp((t - 0.08) / 0.28, 0, 1),
            rotationDeg: 45,
          });
        }

        const phases = computeSectionTimelinePhases(t, dur, 0.2, 0.26);
        if (p.endSliceBurst !== false && phases.exitProgress > 0.01 && glitchMul > 0.01) {
          fxSpecs.push({
            kind: 'sliceDisplace',
            params: {
              orientation: 'horizontal',
              count: 8,
              maxOffsetPct: 0.09 * phases.exitProgress * glitchMul,
              stepHz: 15,
            },
          });
        }
        break;
      }

      case 'stacked_title': {
        const hasSecond = Boolean(sec.slots.secondMedia);
        const swapPoint = dur * 0.55;
        const useSecond = hasSecond && t >= swapPoint;
        drawPrimaryMedia(useSecond ? 'secondMedia' : 'media', 1.0, 0.8);

        if (hasSecond && Math.abs(t - swapPoint) < 0.14 && glitchMul > 0.01) {
          const burst = 1 - Math.abs(t - swapPoint) / 0.14;
          fxSpecs.push({
            kind: 'sliceDisplace',
            params: {
              orientation: 'vertical',
              count: 9,
              maxOffsetPct: 0.12 * burst * glitchMul,
              stepHz: 30,
            },
          });
        }

        drawGradientWash(slot.washGfx, {
          frameWidth: w,
          frameHeight: h,
          direction: 'left',
          colorHex: darkHex,
          alpha: 0.54,
        });

        const pos = String(p.position ?? 'left-middle');
        const align: 'left' | 'right' = pos === 'bottom-right' ? 'right' : 'left';
        const anchorX = pos === 'bottom-right' ? w * 0.9 : w * 0.1;
        const baseY = pos === 'left-middle' ? h * 0.45 : h * 0.72;
        const lineGap = h * 0.115;

        // Optional 0.3s horizontal ghost/echo jitter (+-10 px at 1080p) + 4 px RGB split at start
        const startBurst = clamp(1 - t / 0.3, 0, 1);
        const step30 = computeSteppedIndex(t, FIXED_FX_CLOCK_HZ);
        const jitterRng = mulberry32((seed ^ (step30 * 409)) >>> 0);
        const jitterPx =
          p.echoJitter !== false && startBurst > 0
            ? (jitterRng() - 0.5) * 2 * ((10 * h) / 1080) * startBurst
            : 0;
        const startRgbPx = 4 * startBurst * glitchMul;

        const m1 = slot.kText1.update({
          text: String(p.line1 ?? 'MODERN'),
          box: { width: w * 0.76, height: h * 0.12 },
          centerX: anchorX + jitterPx,
          centerY: baseY,
          align,
          fontName: displayFont,
          fontWeight: displayWeight,
          maxFontSize: h * 0.105,
          colorHex: p.line1Accent ? accentHex : secondaryHex,
          trackingEm: 0.04,
          localTime: t,
          revealDurationSec: 0.25,
          revealEasing: 'easeOutExpo',
          maskSlideUpPx: h * 0.06,
          rgbSplitPx: startRgbPx,
          frameHeight: h,
          seed,
        });

        const m2 = slot.kText2.update({
          text: String(p.line2 ?? 'OPENER'),
          box: { width: w * 0.76, height: h * 0.12 },
          centerX: anchorX - jitterPx * 0.7,
          centerY: baseY + lineGap,
          align,
          fontName: displayFont,
          fontWeight: displayWeight,
          maxFontSize: h * 0.105,
          colorHex: p.line2Accent !== false ? accentHex : secondaryHex,
          trackingEm: 0.04,
          localTime: Math.max(0, t - 0.07),
          revealDurationSec: 0.25,
          revealEasing: 'easeOutExpo',
          maskSlideUpPx: h * 0.06,
          rgbSplitPx: startRgbPx,
          frameHeight: h,
          seed: seed + 19,
        });

        if (decorOn && p.accentBars !== false) {
          const barW = Math.max(w * 0.12, Math.max(m1.totalWidth, m2.totalWidth) * 0.45);
          const barX = align === 'right' ? anchorX - barW : anchorX;
          drawLineBar(slot.decorGfx, {
            x: barX,
            y: baseY - h * 0.075,
            width: barW,
            height: h * 0.008,
            colorHex: accentHex,
            enterProgress: applyEasing(clamp(t / 0.28, 0, 1), 'easeOutExpo'),
          });
        }

        if (decorOn && p.dotGrid !== false) {
          drawDotGrid(slot.decorGfx, {
            x: align === 'right' ? w * 0.1 : w * 0.82,
            y: h * 0.18,
            cols: 5,
            rows: 4,
            frameHeight: h,
            colorHex: secondaryHex,
            baseAlpha: 0.42 * decorDensity,
            timeSec: t,
            seed,
          });
        }
        break;
      }

      case 'center_title': {
        drawPrimaryMedia('media', 1.0, 0.78);

        const phases = computeSectionTimelinePhases(t, dur, 0.2, 0.5);
        const popScale = lerp(1.25, 1.0, applyEasing(phases.entryProgress, 'easeOutCubic'));
        const wordColor = p.overrideColor
          ? String(p.customColor ?? '#FFFFFF')
          : p.useAccentColor
            ? accentHex
            : secondaryHex;

        slot.kText1.update({
          text: String(p.word ?? 'ENERGY'),
          box: { width: w * 0.82, height: h * 0.22 },
          centerX: w * 0.5,
          centerY: h * 0.5,
          fontName: displayFont,
          fontWeight: displayWeight,
          maxFontSize: h * 0.16,
          colorHex: wordColor,
          trackingEm: 0.06,
          scale: popScale,
          localTime: t,
          revealDurationSec: 0.18,
          frameHeight: h,
          seed,
        });

        const extras = String(p.extras ?? 'particles');
        if (decorOn && extras === 'particles') {
          drawSquareConfetti(slot.decorGfx, {
            frameWidth: w,
            frameHeight: h,
            count: Math.round(14 + 18 * decorDensity),
            timeSec: t,
            seed,
            primaryHex: accentHex,
            secondaryHex,
          });
        } else if (decorOn && extras === 'crossMarks') {
          const rotDeg = lerp(0, 90, applyEasing(clamp(t / Math.min(0.8, dur), 0, 1), 'easeOutCubic'));
          drawCrossMark(slot.decorGfx, {
            cx: w * 0.16,
            cy: h * 0.26,
            frameHeight: h,
            colorHex: accentHex,
            progress: clamp(t / 0.25, 0, 1),
            rotationDeg: 45 + rotDeg,
          });
          drawCrossMark(slot.decorGfx, {
            cx: w * 0.84,
            cy: h * 0.74,
            frameHeight: h,
            colorHex: secondaryHex,
            mode: 'outline',
            progress: clamp((t - 0.06) / 0.25, 0, 1),
            rotationDeg: 45 - rotDeg,
          });
        } else if (decorOn && extras === 'dotGrid') {
          drawDotGrid(slot.decorGfx, {
            x: w * 0.1,
            y: h * 0.74,
            cols: 7,
            rows: 3,
            frameHeight: h,
            colorHex: accentHex,
            baseAlpha: 0.5,
            timeSec: t,
            seed,
          });
        }

        // Brief entry motion blur (first 0.2s)
        if (t < 0.2 && blurMul > 0.01) {
          fxSpecs.push({
            kind: 'directionalBlur',
            params: {
              strengthPx: 22 * (1 - t / 0.2) * blurMul,
              angleDeg: 0,
            },
          });
        }

        // Lower 30% slice displacement snapping back in the first 0.6s
        if (t < 0.6 && glitchMul > 0.01) {
          fxSpecs.push({
            kind: 'sliceDisplace',
            params: {
              orientation: 'horizontal',
              count: 7,
              maxOffsetPct: 0.075 * (1 - t / 0.6) * glitchMul,
              regionMask: 'bottom-third',
              stepHz: 15,
            },
          });
        }

        // Optional spin-out in last 0.5s: rotate 0 -> -45 deg, scale 1 -> 1.4 + blur
        if (p.outro === 'spin-out' && phases.exitProgress > 0.005) {
          const sp = applyEasing(phases.exitProgress, 'easeInCubic');
          slot.content.pivot.set(w * 0.5, h * 0.5);
          slot.content.position.set(w * 0.5, h * 0.5);
          slot.content.rotation = (-45 * Math.PI * sp) / 180;
          // Extra scale ensures rotated corners stay full-bleed
          slot.content.scale.set(lerp(1.0, 1.45, sp));
          if (blurMul > 0.01) {
            fxSpecs.push({
              kind: 'directionalBlur',
              params: { strengthPx: 34 * sp * blurMul, angleDeg: -35 },
            });
          }
        }
        break;
      }

      case 'tracking_title': {
        drawPrimaryMedia('media', 1.0, 0.75);

        const mode = String(p.mode ?? 'expand');
        const chosenAccent = p.useAccentColor !== false ? accentHex : String(p.customAccent ?? accentHex);
        const line2 = String(p.line2 ?? '').trim();

        if (mode === 'expand') {
          const glitchFade = clamp(1 - t / 0.5, 0, 1);
          const trackP = applyEasing(clamp(t / 0.38, 0, 1), 'easeOutExpo');
          const targetTrack = line2 ? 1.0 : 1.8;
          const curTrack = lerp(0.2, targetTrack, trackP);

          const m1 = slot.kText1.update({
            text: String(p.line1 ?? 'OPENER'),
            box: { width: w * 0.86, height: h * 0.14 },
            centerX: w * 0.5,
            centerY: line2 ? h * 0.45 : h * 0.5,
            fontName: displayFont,
            fontWeight: displayWeight,
            maxFontSize: h * 0.095,
            colorHex: secondaryHex,
            trackingEm: curTrack,
            letterSlicePx: h * 0.022 * glitchFade * glitchMul,
            rgbSplitPx: 10 * glitchFade * glitchMul,
            rgbTintMode: 'green-yellow',
            localTime: t,
            revealDurationSec: 0.2,
            frameHeight: h,
            seed,
          });

          if (line2) {
            slot.kText2.update({
              text: line2,
              box: { width: w * 0.84, height: h * 0.1 },
              centerX: w * 0.5,
              centerY: h * 0.58,
              fontName: microFont,
              fontWeight: '700',
              maxFontSize: h * 0.048,
              colorHex: chosenAccent,
              trackingEm: lerp(0.1, 0.85, trackP),
              localTime: Math.max(0, t - 0.08),
              revealDurationSec: 0.22,
              frameHeight: h,
              seed: seed + 31,
            });
          }

          if (decorOn) {
            const dashW = w * 0.07;
            const dashProgress = applyEasing(clamp((t - 0.1) / 0.3, 0, 1), 'easeOutExpo');
            drawLineBar(slot.decorGfx, {
              x: Math.max(w * 0.05, w * 0.5 - m1.totalWidth * 0.5 - dashW - w * 0.025),
              y: h * 0.5 - h * 0.004,
              width: dashW,
              height: h * 0.008,
              colorHex: chosenAccent,
              enterProgress: dashProgress,
            });
            drawLineBar(slot.decorGfx, {
              x: Math.min(w * 0.95 - dashW, w * 0.5 + m1.totalWidth * 0.5 + w * 0.025),
              y: h * 0.5 - h * 0.004,
              width: dashW,
              height: h * 0.008,
              colorHex: chosenAccent,
              enterProgress: dashProgress,
            });
            drawDotGrid(slot.decorGfx, {
              x: w * 0.42,
              y: h * 0.74,
              cols: 8,
              rows: 3,
              frameHeight: h,
              colorHex: '#FFFFFF',
              baseAlpha: 0.4,
              timeSec: t,
              seed,
            });
          }
        } else {
          // Compress mode: tracking 200% -> 5% over 0.8s with opacity 0 -> 100%, then accent bar expands behind
          const compP = applyEasing(clamp(t / Math.min(0.8, dur * 0.7), 0, 1), 'easeOutCubic');
          const curTrack = lerp(2.0, 0.05, compP);
          const barP = applyEasing(clamp((t - 0.48) / 0.32, 0, 1), 'easeOutExpo');

          const m1 = slot.kText1.update({
            text: String(p.line1 ?? 'CRIMSON'),
            box: { width: w * 0.86, height: h * 0.15 },
            centerX: w * 0.5,
            centerY: h * 0.5,
            fontName: displayFont,
            fontWeight: displayWeight,
            maxFontSize: h * 0.11,
            colorHex: barP > 0.4 ? pickReadableTextColor(chosenAccent, '#FFFFFF', '#111317') : secondaryHex,
            trackingEm: curTrack,
            alpha: clamp(compP * 1.25, 0, 1),
            localTime: t,
            revealDurationSec: 0.15,
            frameHeight: h,
            seed,
          });

          if (barP > 0.01) {
            const padX = w * 0.035;
            const padY = h * 0.024;
            const fullBarW = m1.totalWidth + padX * 2;
            const curBarW = fullBarW * barP;
            const barH = m1.height + padY * 2;
            slot.boxGfx
              .rect(w * 0.5 - curBarW * 0.5, h * 0.5 - barH * 0.5, curBarW, barH)
              .fill(hexToNumber(chosenAccent, 0xd90b31));
          }
        }
        break;
      }

      case 'matte_box_title': {
        drawPrimaryMedia('media', 1.0, 0.78);

        const boxColorMode = String(p.boxColorMode ?? 'accent');
        const boxHex =
          boxColorMode === 'white'
            ? '#FFFFFF'
            : boxColorMode === 'crimson'
              ? '#D90B31'
              : accentHex;
        const onBoxHex = pickReadableTextColor(boxHex, '#FFFFFF', '#111317');
        const shape = String(p.boxShape ?? 'rect');
        const wipeP = applyEasing(clamp(t / 0.28, 0, 1), 'easeOutExpo');

        const m = slot.kText1.update({
          text: String(p.text ?? 'ACTION'),
          box: {
            width: shape === 'vertical' ? w * 0.42 : w * 0.68,
            height: h * 0.15,
          },
          centerX: w * 0.5,
          centerY: h * 0.48,
          fontName: displayFont,
          fontWeight: displayWeight,
          maxFontSize: h * 0.11,
          colorHex: onBoxHex,
          trackingEm: 0.06,
          localTime: Math.max(0, t - 0.06),
          revealDurationSec: 0.2,
          staggerSec: 0.05,
          scrambleDurationSec: 0.14,
          frameHeight: h,
          seed,
        });

        const boxW =
          shape === 'vertical'
            ? Math.max(w * 0.28, m.totalWidth + w * 0.06)
            : shape === 'badge'
              ? Math.max(w * 0.34, m.totalWidth + w * 0.08)
              : Math.max(w * 0.44, m.totalWidth + w * 0.09);
        const boxH =
          shape === 'vertical'
            ? h * 0.46
            : shape === 'badge'
              ? h * 0.24
              : Math.max(h * 0.17, m.height + h * 0.07);

        if (shape === 'vertical') {
          const curH = boxH * wipeP;
          slot.boxGfx
            .rect(w * 0.5 - boxW * 0.5, h * 0.48 - curH * 0.5, boxW, curH)
            .fill(hexToNumber(boxHex, 0xf7e800));
        } else {
          const curW = boxW * wipeP;
          slot.boxGfx
            .rect(w * 0.5 - curW * 0.5, h * 0.48 - boxH * 0.5, curW, boxH)
            .fill(hexToNumber(boxHex, 0xf7e800));
        }

        setMicroLabel(
          slot.subText,
          String(p.subtext ?? ''),
          microFont,
          h * 0.02,
          secondaryHex,
          w * 0.5,
          h * 0.48 + boxH * 0.5 + h * 0.045,
        );
        slot.subText.alpha = clamp((t - 0.18) / 0.25, 0, 1);

        setMicroLabel(
          slot.tagText,
          String(p.tag ?? ''),
          microFont,
          h * 0.017,
          onBoxHex,
          w * 0.5 - boxW * 0.5 + w * 0.018,
          h * 0.48 - boxH * 0.5 + h * 0.026,
          0,
        );
        slot.tagText.alpha = wipeP > 0.7 ? 0.85 : 0;

        if (decorOn) {
          const barEnter = applyEasing(clamp((t - 0.08) / 0.3, 0, 1), 'easeOutCubic');
          drawLineBar(slot.decorGfx, {
            x: w * 0.12,
            y: h * 0.24,
            width: w * 0.18,
            height: h * 0.006,
            colorHex: '#FFFFFF',
            alpha: 0.7,
            enterProgress: barEnter,
          });
          drawLineBar(slot.decorGfx, {
            x: w * 0.7,
            y: h * 0.76,
            width: w * 0.18,
            height: h * 0.006,
            colorHex: slateHex,
            alpha: 0.85,
            enterProgress: barEnter,
          });
          drawCornerSquare(slot.decorGfx, {
            x: w * 0.5 + boxW * 0.5 + w * 0.015,
            y: h * 0.48 - boxH * 0.5,
            frameHeight: h,
            colorHex: secondaryHex,
            filled: true,
          });
          drawCornerSquare(slot.decorGfx, {
            x: w * 0.5 - boxW * 0.5 - w * 0.032,
            y: h * 0.48 + boxH * 0.5 - h * 0.024,
            frameHeight: h,
            colorHex: accentHex,
            filled: false,
          });
        }
        break;
      }

      case 'duotone_title': {
        drawPrimaryMedia('media', 1.0, 0.95);

        const chosenTint = p.useCustomTint ? String(p.tintColor ?? accentHex) : accentHex;
        fxSpecs.push({
          kind: 'duotone',
          params: tintMultiply(chosenTint, 0.78),
        });

        if (p.stripes !== false) {
          drawDiagonalStripes(slot.washGfx, {
            frameWidth: w,
            frameHeight: h,
            bandCount: 5,
            angleDeg: 20,
            colorHex: '#FFFFFF',
            alpha: 0.12,
            timeSec: t,
          });
        }

        const scaleIn = lerp(1.15, 1.0, applyEasing(clamp(t / 0.25, 0, 1), 'easeOutExpo'));
        const shear = Number(p.shearDeg ?? -10);
        const trackEm = clamp(Number(p.trackingPct ?? 30) / 100, 0, 1.5);
        const splitOn = Boolean(p.splitReveal) && String(p.secondWord ?? '').trim().length > 0;
        const splitShiftP = splitOn ? applyEasing(clamp((t - 0.18) / 0.32, 0, 1), 'easeOutExpo') : 0;

        slot.kText1.update({
          text: String(p.word ?? 'RHYTHM'),
          box: { width: splitOn ? w * 0.44 : w * 0.82, height: h * 0.18 },
          centerX: splitOn ? lerp(w * 0.5, w * 0.64, splitShiftP) : w * 0.5,
          centerY: h * 0.5,
          fontName: displayFont,
          fontWeight: displayWeight,
          maxFontSize: h * 0.125,
          colorHex: '#FFFFFF',
          trackingEm: trackEm,
          skewDeg: shear,
          scale: scaleIn,
          localTime: t,
          revealDurationSec: 0.2,
          frameHeight: h,
          seed,
        });

        if (splitOn) {
          slot.kText2.update({
            text: String(p.secondWord ?? 'FLOW'),
            box: { width: w * 0.42, height: h * 0.18 },
            centerX: w * 0.34,
            centerY: h * 0.5,
            fontName: displayFont,
            fontWeight: displayWeight,
            maxFontSize: h * 0.125,
            colorHex: darkHex,
            trackingEm: trackEm * 0.8,
            skewDeg: shear,
            localTime: Math.max(0, t - 0.18),
            revealDurationSec: 0.26,
            maskSlideUpPx: h * 0.08,
            frameHeight: h,
            seed: seed + 47,
          });
        }
        break;
      }

      case 'glitch_interlude': {
        const punchMax = clamp(Number(p.punchScale ?? 1.1), 1, 1.3);
        drawPrimaryMedia('media', lerp(1.0, punchMax, slice.localProgress), 0.92);

        const effGlitch = Math.max(0.35, glitchMul);
        fxSpecs.push({
          kind: 'blockGlitch',
          params: {
            intensity: effGlitch,
            blockCount: 6,
            flashChance: p.flashBlocks !== false ? 0.28 : 0,
            rgbSplitPx: Number(p.rgbSplitPx ?? 6),
            stepHz: 15, // 2-frame bursts on the fixed 30 Hz internal clock
          },
        });
        fxSpecs.push({
          kind: 'rgbSplit',
          params: {
            amountPx: Number(p.rgbSplitPx ?? 6) * effGlitch,
            angleDeg: 0,
            tintMode: themeId === 'hiphop-crimson' ? 'crimson-cyan' : 'rgb',
          },
        });
        break;
      }

      case 'outro_triptych': {
        // First 0.9s: darkened pre-cut clip; then 0.5s pullback 140% -> 100% into 3 letterboxed panels
        const pullStart = Math.min(0.9, dur * 0.3);
        const pullP = applyEasing(clamp((t - pullStart) / 0.5, 0, 1), 'easeOutExpo');

        if (t < pullStart) {
          drawPrimaryMedia('center', lerp(1.08, 1.16, t / Math.max(0.1, pullStart)), 0.48);
        } else {
          const panelSpecs: { slotId: string; x0: number; x1: number }[] = [
            { slotId: 'left', x0: 0, x1: 0.14 },
            { slotId: 'center', x0: 0.18, x1: 0.82 },
            { slotId: 'right', x0: 0.86, x1: 1.0 },
          ];
          const yTop = Math.round(h * 0.18);
          const yBot = Math.round(h * 0.82);
          const bandH = Math.max(2, yBot - yTop);
          const pullZoom = lerp(1.4, 1.0, pullP);

          slot.bgGfx.clear();
          slot.bgGfx.rect(0, 0, w, h).fill(0x050608);

          for (let i = 0; i < 3; i += 1) {
            const spec = panelSpecs[i]!;
            const resolved =
              resolveSlotTexture(project, ctx.media, sec, spec.slotId, t).texture ??
              resolveSlotTexture(project, ctx.media, sec, 'center', t).texture;
            if (!resolved) continue;

            const px = Math.round(w * spec.x0);
            const pw = Math.max(2, Math.round(w * (spec.x1 - spec.x0)));
            const sp = slot.panelSprites[i]!;
            const mk = slot.panelMasks[i]!;

            sp.visible = true;
            sp.alpha = 0.6;
            applyCoverFit(sp, resolved, pw * pullZoom, bandH * pullZoom, px + pw * 0.5, yTop + bandH * 0.5);

            mk.visible = true;
            mk.rect(px, yTop, pw, bandH).fill(0xffffff);
            sp.mask = mk;
          }

          // Logo scales 1.3 -> 1.0 with 12 px -> 0 RGB split settling over 0.4s
          const logoT = Math.max(0, t - (pullStart + 0.1));
          const logoAppear = applyEasing(clamp(logoT / 0.42, 0, 1), 'easeOutExpo');
          if (logoAppear > 0.01) {
            slot.logoContainer.visible = true;
            slot.logoContainer.position.set(w * 0.5, h * 0.47);
            slot.logoContainer.scale.set(lerp(1.3, 1.0, logoAppear));
            slot.logoContainer.alpha = logoAppear;

            const logoTex = resolveSlotTexture(project, ctx.media, sec, 'logo', t).texture;
            const logoBox = h * 0.22;
            if (logoTex) {
              slot.logoSprite.visible = true;
              applyContainFit(slot.logoSprite, logoTex, logoBox, logoBox, 0, 0);
            } else {
              slot.logoFallbackGfx
                .circle(0, 0, logoBox * 0.42)
                .stroke({ color: hexToNumber(accentHex, 0xf7e800), width: h * 0.006 });
            }

            const logoRgbPx = 12 * clamp(1 - logoT / 0.4, 0, 1);
            if (logoRgbPx > 0.3) {
              fxSpecs.push({
                kind: 'rgbSplit',
                params: { amountPx: logoRgbPx, angleDeg: 0 },
              });
            }
          }

          setMicroLabel(
            slot.subText,
            String(p.tagline ?? 'YOURSITE.COM'),
            microFont,
            h * 0.024,
            secondaryHex,
            w * 0.5,
            h * 0.68,
            0.5,
            0.32,
          );
          slot.subText.alpha = clamp((t - (pullStart + 0.35)) / 0.45, 0, 1);
        }
        break;
      }

      case 'outro_logo_wash': {
        drawPrimaryMedia('media', lerp(1.0, 1.08, slice.localProgress), 0.78);

        // Lead word ("WITH") shows blocky slice glitch and scales out around 1.2s
        const scaleOutStart = Math.min(1.0, dur * 0.24);
        const wordOutP = applyEasing(clamp((t - scaleOutStart) / 0.32, 0, 1), 'easeInExpo');
        if (wordOutP < 0.99) {
          slot.kText1.update({
            text: String(p.wordBeforeLogo ?? 'WITH'),
            box: { width: w * 0.7, height: h * 0.2 },
            centerX: w * 0.5,
            centerY: h * 0.5,
            fontName: displayFont,
            fontWeight: displayWeight,
            maxFontSize: h * 0.14,
            colorHex: secondaryHex,
            trackingEm: 0.08,
            scale: lerp(1.0, 2.35, wordOutP),
            alpha: 1 - wordOutP,
            letterSlicePx: h * 0.018 * Math.max(0.35, glitchMul),
            rgbSplitPx: 6 * Math.max(0.35, glitchMul),
            rgbTintMode: 'crimson-cyan',
            localTime: t,
            revealDurationSec: 0.16,
            frameHeight: h,
            seed,
          });
        }

        // Crimson radial wash + vignette + procedural ink-grunge fills frame over 0.4s
        const washP = applyEasing(clamp((t - (scaleOutStart + 0.08)) / 0.4, 0, 1), 'easeOutCubic');
        drawGradientWash(slot.washGfx, {
          frameWidth: w,
          frameHeight: h,
          direction: 'radial-grunge',
          colorHex: themeId === 'hiphop-crimson' ? accentHex : '#C61A36',
          secondaryHex: '#10060B',
          alpha: 0.96,
          progress: washP,
          seed,
          timeSec: t,
        });

        // Logo scales in 0.85 -> 1.0 with fade and holds until end
        const logoInP = applyEasing(clamp((t - (scaleOutStart + 0.32)) / 0.55, 0, 1), 'easeOutCubic');
        if (logoInP > 0.01) {
          slot.logoContainer.visible = true;
          slot.logoContainer.position.set(w * 0.5, h * 0.46);
          slot.logoContainer.scale.set(lerp(0.85, 1.0, logoInP));
          slot.logoContainer.alpha = logoInP;

          const logoTex = resolveSlotTexture(project, ctx.media, sec, 'logo', t).texture;
          const logoBox = h * 0.24;
          if (logoTex) {
            slot.logoSprite.visible = true;
            applyContainFit(slot.logoSprite, logoTex, logoBox, logoBox, 0, 0);
          } else {
            slot.logoFallbackGfx
              .roundRect(-logoBox * 0.4, -logoBox * 0.4, logoBox * 0.8, logoBox * 0.8, logoBox * 0.18)
              .stroke({ color: 0xffffff, width: h * 0.006 });
          }

          setMicroLabel(
            slot.subText,
            String(p.tagline ?? 'YOURSITE.COM'),
            microFont,
            h * 0.022,
            '#FFFFFF',
            w * 0.5,
            h * 0.67,
            0.5,
            0.3,
          );
          slot.subText.alpha = clamp((t - (scaleOutStart + 0.55)) / 0.45, 0, 1);
        }
        break;
      }
    }

    // Global vertical pill tag & footer text decorations (skipped on intro zoom & outros)
    const isOutroOrIntro =
      sec.typeId === 'intro_zoom_title' ||
      sec.typeId === 'outro_triptych' ||
      sec.typeId === 'outro_logo_wash';

    if (decorOn && !isOutroOrIntro) {
      drawVerticalPillTag(slot.decorGfx, slot.pillText, {
        x: w * 0.955,
        y: h * 0.5,
        frameHeight: h,
        text: String(g.pillTagText ?? ''),
        bgHex: darkHex,
        textHex: secondaryHex,
        fontName: microFont,
        alpha: 0.84 * Math.max(0.4, decorDensity),
      });

      const footer = String(g.footerText ?? '').trim();
      if (footer) {
        setMicroLabel(slot.footerText, footer, microFont, h * 0.016, secondaryHex, w * 0.5, h * 0.945);
        slot.footerText.alpha = 0.72;
      }

      if (decorStyle === 'cross' && sec.typeId !== 'center_title') {
        drawCrossMark(slot.decorGfx, {
          cx: w * 0.92,
          cy: h * 0.11,
          sizePctH: 0.022,
          frameHeight: h,
          colorHex: accentHex,
          alpha: 0.75 * decorDensity,
        });
      } else if (decorStyle === 'squares' && sec.typeId !== 'matte_box_title') {
        drawCornerSquare(slot.decorGfx, {
          x: w * 0.045,
          y: h * 0.07,
          sizePctH: 0.018,
          frameHeight: h,
          colorHex: accentHex,
          filled: slice.index % 2 === 0,
          alpha: 0.78 * decorDensity,
        });
      }
    }

    if (vignetteAmt > 0.01) {
      fxSpecs.push({
        kind: 'vignetteGrain',
        params: {
          vignette: vignetteAmt,
          grain: 0.06 * glitchMul,
        },
      });
    }

    return { fxSpecs, seed };
  };

  return {
    async init() {
      ctx.root.removeChildren();
      if (ctx.renderer) {
        ctx.root.addChild(outputSprite);
      } else {
        directFallbackGroup.addChild(slotA.root, slotB.root);
        ctx.root.addChild(directFallbackGroup);
      }
    },

    renderFrame(project, timeSec, frameCtx) {
      const slices = frameCtx.activeSlices;
      if (slices.length === 0) return;

      const quality = frameCtx.mode === 'export' ? 'export' : 'preview';
      const degraded = quality === 'preview' && Boolean(frameCtx.previewDegraded);
      const accentHex = String(project.globalParams.accentColor ?? '#F7E800');

      if (!ctx.renderer) {
        // Headless fallback when no WebGL Renderer reference is supplied
        slotB.root.visible = false;
        slotA.root.visible = true;
        const primary = slices[slices.length - 1]!;
        const evalA = populateSectionSlot(slotA, project, primary, frameCtx);
        fxStack.applyToContainer(slotA.content, evalA.fxSpecs, {
          timeSec: primary.localTime,
          seed: evalA.seed,
          width: frameCtx.width,
          height: frameCtx.height,
          quality,
          degraded,
        });
        return;
      }

      if (slices.length === 1) {
        const only = slices[0]!;
        const evalA = populateSectionSlot(slotA, project, only, frameCtx);
        composer.renderFrame({
          renderer: ctx.renderer,
          outputSprite,
          sceneA: {
            container: slotA.root,
            fxSpecs: evalA.fxSpecs,
            fxSeed: evalA.seed,
            localTime: only.localTime,
          },
          timeSec,
          seed: evalA.seed,
          width: frameCtx.width,
          height: frameCtx.height,
          flashColorHex: accentHex,
          quality,
          degraded,
          fxStack,
        });
        return;
      }

      const outgoing = slices[0]!;
      const incoming = slices[slices.length - 1]!;
      const evalA = populateSectionSlot(slotA, project, outgoing, frameCtx);
      const evalB = populateSectionSlot(slotB, project, incoming, frameCtx);

      // Honor outgoing section overrides (`endsWithTileSpin` on matte_box_title)
      let effectiveTransition: TransitionIn = incoming.section.transitionIn;
      if (
        outgoing.section.typeId === 'matte_box_title' &&
        Boolean(outgoing.section.params.endsWithTileSpin)
      ) {
        effectiveTransition = {
          ...createDefaultTransitionForType('radialTileSpin'),
          duration: incoming.transitionInDuration,
        };
      }

      composer.renderFrame({
        renderer: ctx.renderer,
        outputSprite,
        sceneA: {
          container: slotA.root,
          fxSpecs: evalA.fxSpecs,
          fxSeed: evalA.seed,
          localTime: outgoing.localTime,
        },
        sceneB: {
          container: slotB.root,
          fxSpecs: evalB.fxSpecs,
          fxSeed: evalB.seed,
          localTime: incoming.localTime,
        },
        transition: effectiveTransition,
        rawProgress: incoming.transitionInProgress,
        timeSec,
        seed: evalB.seed,
        width: frameCtx.width,
        height: frameCtx.height,
        flashColorHex: effectiveTransition.type === 'flashCut' ? accentHex : '#FFFFFF',
        quality,
        degraded,
        fxStack,
      });
    },

    dispose() {
      slotA.kText1.dispose();
      slotA.kText2.dispose();
      slotB.kText1.dispose();
      slotB.kText2.dispose();
      composer.dispose();
      fxStack.dispose();
      slotA.root.destroy({ children: true });
      slotB.root.destroy({ children: true });
      outputSprite.destroy();
      directFallbackGroup.destroy({ children: true });
    },
  };
}
