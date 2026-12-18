import { BlurFilter, ColorMatrixFilter, Container, Graphics, Sprite, Text, type Texture } from 'pixi.js';
import { FilmGradeFilter } from '@/engine/renderer/filters/filmGradeFilter';
import {
  applyKenBurns,
  createTemplateTextStyle,
  fitText,
  type KenBurnsDirection,
} from '@/engine/renderer/layoutHelpers';
import { applyTransitionIn, createTransitionRig } from '@/engine/renderer/transitions';
import type { ActiveSectionSlice, FrameContext, Project, RendererContext, TemplateRenderer } from '@/engine/types';
import { applyEasing } from '@/lib/easing';
import { clamp, hexToNumber, lerp } from '@/lib/math';
import {
  computeAsymmetricLGridLayout,
  computeCollage2x2Layout,
  computeHorizontalBandLayout,
  computeVerticalSplitLayout,
  generateBokehCircles,
  type PixelRect,
} from './gridLayout';

interface PaneRig {
  sprite: Sprite;
  mask: Graphics;
  companionBlur: BlurFilter;
  companionColor: ColorMatrixFilter;
}

interface SplitSectionNode {
  container: Container;
  bg: Graphics;
  panes: PaneRig[];
  linesGfx: Graphics;
  lightLeakGfx: Graphics;
  bokehGfx: Graphics;
  bokehBlur: BlurFilter;
  fadeEndGfx: Graphics;
  titleText: Text;
  subtitleText: Text;
  titleBlur: BlurFilter;
  wipeMask: Graphics;
  rig: ReturnType<typeof createTransitionRig>;
}

const MAX_PANES = 4;

function resolveSlotTexture(
  ctx: RendererContext,
  project: Project,
  slice: ActiveSectionSlice,
  slotId: string,
  fallbackAssetId?: string | null,
): Texture | null {
  const assetId = slice.section.slots[slotId] ?? fallbackAssetId ?? null;
  if (!assetId) return null;
  const meta = project.assets[assetId];
  if (!meta) return null;
  if (meta.kind === 'image') {
    return ctx.media.getImageTexture(assetId);
  }
  const vOpts = slice.section.slotVideoOptions?.[slotId] ?? slice.section.videoOptions;
  const trimStart = vOpts?.trimStart ?? 0;
  const endBehavior = vOpts?.endBehavior ?? 'loop';
  return ctx.media.getVideoTexture(assetId, slice.localTime + trimStart, endBehavior);
}

function resolveGradeValues(g: Record<string, unknown>) {
  const preset = String(g.gradePreset ?? 'warm film');
  let liftBlacks = Number(g.liftBlacks ?? 0.04);
  let warmth = Number(g.warmth ?? 0.22);
  let saturation = Number(g.saturation ?? 0.95);
  const contrast = Number(g.contrast ?? 1.04);

  if (preset === 'b&w') {
    saturation = 0;
  } else if (preset === 'cool') {
    warmth = Math.min(warmth, -0.25);
  } else if (preset === 'neutral') {
    warmth = 0;
    liftBlacks = Math.min(liftBlacks, 0.015);
  }
  return { liftBlacks, warmth, saturation, contrast };
}

function drawWarmLightLeak(gfx: Graphics, w: number, h: number, intensity: number, phase: number): void {
  if (intensity <= 0.01) return;
  const cx1 = w * (0.15 + Math.sin(phase) * 0.08);
  const cy1 = h * (0.2 + Math.cos(phase * 0.7) * 0.06);
  gfx.circle(cx1, cy1, h * 0.45).fill({ color: 0xf97316, alpha: intensity * 0.22 });
  gfx.circle(cx1 + w * 0.08, cy1 + h * 0.08, h * 0.26).fill({ color: 0xfde047, alpha: intensity * 0.16 });
  gfx.circle(w * 0.85, h * 0.8, h * 0.38).fill({ color: 0xfb7185, alpha: intensity * 0.12 });
}

export function createSplitGridRenderer(ctx: RendererContext): TemplateRenderer {
  const rootStage = new Container();
  // Thứ tự vẽ theo vị trí trên timeline (không theo thứ tự tạo node) => section vào luôn nằm trên section ra.
  rootStage.sortableChildren = true;
  const gradeFilter = new FilmGradeFilter();
  const nodes = new Map<string, SplitSectionNode>();

  function getNode(id: string): SplitSectionNode {
    const existing = nodes.get(id);
    if (existing) return existing;

    const container = new Container();
    const bg = new Graphics();
    const panes: PaneRig[] = [];
    container.addChild(bg);

    for (let i = 0; i < MAX_PANES; i += 1) {
      const sprite = new Sprite();
      const mask = new Graphics();
      const companionColor = new ColorMatrixFilter();
      const companionBlur = new BlurFilter({ strength: 0, quality: 2 });
      container.addChild(sprite, mask);
      panes.push({ sprite, mask, companionBlur, companionColor });
    }

    const lightLeakGfx = new Graphics();
    lightLeakGfx.blendMode = 'screen';
    const bokehGfx = new Graphics();
    bokehGfx.blendMode = 'screen';
    const bokehBlur = new BlurFilter({ strength: 8, quality: 2 });
    bokehGfx.filters = [bokehBlur];

    const linesGfx = new Graphics();
    const fadeEndGfx = new Graphics();
    const titleText = new Text({ text: '' });
    const subtitleText = new Text({ text: '' });
    const titleBlur = new BlurFilter({ strength: 0, quality: 2 });
    const wipeMask = new Graphics();

    container.addChild(lightLeakGfx, bokehGfx, linesGfx, titleText, subtitleText, fadeEndGfx, wipeMask);
    rootStage.addChild(container);

    const node: SplitSectionNode = {
      container,
      bg,
      panes,
      linesGfx,
      lightLeakGfx,
      bokehGfx,
      bokehBlur,
      fadeEndGfx,
      titleText,
      subtitleText,
      titleBlur,
      wipeMask,
      rig: createTransitionRig(),
    };
    nodes.set(id, node);
    return node;
  }

  function renderPane(
    pane: PaneRig,
    rect: PixelRect,
    tex: Texture | null,
    progress: number,
    kbStrength: number,
    kbDir: KenBurnsDirection,
    isCompanion: boolean,
    companionOpts: { desat: number; blurPx: number; brightness: number; isAutoDuplicate: boolean },
  ): void {
    if (!tex || rect.width <= 0 || rect.height <= 0) {
      pane.sprite.visible = false;
      pane.mask.visible = false;
      return;
    }

    pane.mask.visible = true;
    pane.mask.clear().rect(rect.x, rect.y, rect.width, rect.height).fill(0xffffff);
    pane.sprite.visible = true;
    pane.sprite.mask = pane.mask;

    const cropOffset = companionOpts.isAutoDuplicate ? 0.08 : 0;
    const cx = rect.x + rect.width * (0.5 + cropOffset);
    const cy = rect.y + rect.height * (0.5 - cropOffset * 0.5);
    applyKenBurns(
      pane.sprite,
      tex,
      rect.width * (companionOpts.isAutoDuplicate ? 1.18 : 1),
      rect.height * (companionOpts.isAutoDuplicate ? 1.18 : 1),
      progress,
      kbStrength,
      kbDir,
      cx,
      cy,
    );

    if (isCompanion) {
      pane.companionColor.reset();
      if (companionOpts.desat > 0.01) {
        pane.companionColor.desaturate();
        pane.companionColor.alpha = clamp(companionOpts.desat, 0, 1);
      }
      if (Math.abs(companionOpts.brightness) > 0.01) {
        pane.companionColor.brightness(1 + companionOpts.brightness, true);
      }
      pane.companionBlur.strength = companionOpts.blurPx;
      const filters: (ColorMatrixFilter | BlurFilter)[] = [];
      if (companionOpts.desat > 0.01 || Math.abs(companionOpts.brightness) > 0.01) {
        filters.push(pane.companionColor);
      }
      if (companionOpts.blurPx > 0.1) {
        filters.push(pane.companionBlur);
      }
      pane.sprite.filters = filters.length > 0 ? filters : null;
    } else {
      pane.sprite.filters = null;
    }
  }

  return {
    async init() {
      ctx.root.addChild(rootStage);
    },

    renderFrame(project: Project, timeSec: number, frameCtx: FrameContext) {
      for (const node of nodes.values()) {
        node.container.visible = false;
      }

      // Dọn node của section đã bị xoá (tránh rò GPU/RAM và ảnh "ma" khi thêm/xoá section liên tục).
      const liveIds = new Set(project.sections.map((sec) => sec.id));
      for (const [nodeId, node] of nodes) {
        if (liveIds.has(nodeId)) continue;
        rootStage.removeChild(node.container);
        node.container.destroy({ children: true });
        nodes.delete(nodeId);
      }

      const g = project.globalParams;
      const w = frameCtx.width;
      const h = frameCtx.height;
      const scaleH = h / 1080;

      const lineColor = hexToNumber(String(g.lineColor ?? '#FFFFFF'), 0xffffff);
      const lineThickness = Math.max(1, Math.round(Number(g.lineThicknessPx ?? 2) * scaleH));
      const lineAlpha = clamp(Number(g.lineOpacity ?? 0.95), 0, 1);
      const kbStrength = clamp(Number(g.kenBurnsStrength ?? 0.06), 0, 0.2);
      const fontName = String(g.fontFamily ?? 'Barlow Condensed');
      const baseTracking = Number(g.titleTracking ?? 0.12);
      const subtitleOn = Boolean(g.subtitleOn ?? true);
      const autoDup = Boolean(g.autoDuplicate ?? true);
      const lightLeakAmt = clamp(Number(g.lightLeak ?? 0.2), 0, 1);

      const companionOptsBase = {
        desat: clamp(Number(g.companionDesaturate ?? 1.0), 0, 1),
        blurPx: Math.max(0, Number(g.companionBlur ?? 3) * scaleH),
        brightness: clamp(Number(g.companionBrightness ?? -0.08), -0.4, 0.3),
      };

      for (const slice of frameCtx.activeSlices) {
        const node = getNode(slice.section.id);
        node.container.visible = true;
        node.container.zIndex = slice.index;
        const p = slice.section.params;

        node.bg.clear().rect(0, 0, w, h).fill(0x111216);
        node.linesGfx.clear();
        node.lightLeakGfx.clear();
        node.bokehGfx.clear();
        node.fadeEndGfx.clear();
        node.titleText.visible = false;
        node.titleText.filters = null;
        node.subtitleText.visible = false;
        for (const pane of node.panes) {
          pane.sprite.visible = false;
          pane.mask.visible = false;
          pane.sprite.filters = null;
        }

        const typeId = slice.section.typeId;
        const kbDir: KenBurnsDirection = slice.index % 2 === 0 ? 'zoomIn' : 'zoomOut';

        if (typeId === 'intro_banner') {
          const splitSide = String(p.splitSide ?? 'left') as 'left' | 'right';
          const divProgress = applyEasing(clamp(slice.localTime / 2.4, 0, 1), 'easeOutCubic');
          const layout = computeVerticalSplitLayout(lerp(0.64, 0.75, divProgress), splitSide, w, h);

          const heroId = slice.section.slots.hero;
          const heroTex = resolveSlotTexture(ctx, project, slice, 'hero');
          const stripTex = resolveSlotTexture(ctx, project, slice, 'strip', autoDup ? heroId : null);
          const isAutoStrip = !slice.section.slots.strip && autoDup && Boolean(heroTex);

          renderPane(node.panes[0]!, layout.hero, heroTex, slice.localProgress, kbStrength, 'zoomIn', false, {
            ...companionOptsBase,
            isAutoDuplicate: false,
          });
          renderPane(node.panes[1]!, layout.strip, stripTex, slice.localProgress, kbStrength * 0.6, 'panUp', true, {
            ...companionOptsBase,
            isAutoDuplicate: isAutoStrip,
          });

          node.linesGfx
            .moveTo(layout.dividerX, 0)
            .lineTo(layout.dividerX, h)
            .stroke({ color: lineColor, width: lineThickness, alpha: lineAlpha });

          const leakFade = 1 - applyEasing(clamp(slice.localTime / 2.8, 0, 1), 'easeOutCubic');
          drawWarmLightLeak(node.lightLeakGfx, w, h, lightLeakAmt * (0.4 + 0.6 * leakFade), slice.localTime * 0.7);

          const titleTextVal = String(p.title ?? 'TIMELESS FRAMES').toUpperCase();
          const enterT = applyEasing(clamp(slice.localTime / 0.9, 0, 1), 'easeOutCubic');
          const trackingEm = lerp(0.42, Math.max(0.12, baseTracking), enterT);
          const fsTitle = Math.max(14, Math.round(h * 0.044));
          const fit = fitText(
            titleTextVal,
            { width: layout.hero.width * 0.84, height: h * 0.12 },
            { fontName, fontWeight: '400', letterSpacing: fsTitle * trackingEm * 0.5, maxFontSize: fsTitle },
          );

          node.titleBlur.strength = (1 - enterT) * 3.5 * scaleH;
          node.titleText.visible = true;
          node.titleText.text = fit.text;
          node.titleText.anchor.set(0.5);
          node.titleText.style = createTemplateTextStyle({
            fontName,
            fontSize: fit.fontSize,
            fill: '#FFFFFF',
            fontWeight: '400',
            letterSpacing: fit.fontSize * trackingEm,
            dropShadow: true,
          });
          node.titleText.position.set(layout.hero.x + layout.hero.width / 2, h * 0.48);
          node.titleText.alpha = lerp(0.72, 1, enterT);
          node.titleText.filters = node.titleBlur.strength > 0.25 ? [node.titleBlur] : null;

          if (subtitleOn) {
            const subVal = String(p.subtitle ?? '').toUpperCase().trim();
            if (subVal) {
              const subT = applyEasing(clamp((slice.localTime - 0.15) / 0.8, 0, 1), 'easeOutCubic');
              const subFit = fitText(subVal, { width: layout.hero.width * 0.76, height: h * 0.06 }, { fontName, fontWeight: '300', maxFontSize: Math.round(h * 0.022) });
              node.subtitleText.visible = true;
              node.subtitleText.text = subFit.text;
              node.subtitleText.anchor.set(0.5);
              node.subtitleText.style = createTemplateTextStyle({
                fontName,
                fontSize: subFit.fontSize,
                fill: '#E2E8F0',
                fontWeight: '300',
                letterSpacing: subFit.fontSize * 0.22,
                dropShadow: true,
              });
              node.subtitleText.position.set(layout.hero.x + layout.hero.width / 2, h * 0.555);
              node.subtitleText.alpha = lerp(0.45, 0.92, subT);
            }
          }
        } else if (typeId === 'vertical_split_2pane') {
          const splitSide = String(p.splitSide ?? 'left') as 'left' | 'right';
          const divAnim = applyEasing(clamp(slice.localTime / 2.8, 0, 1), 'easeOutCubic');
          const layout = computeVerticalSplitLayout(lerp(0.58, 0.75, divAnim), splitSide, w, h);

          const heroId = slice.section.slots.hero;
          const heroTex = resolveSlotTexture(ctx, project, slice, 'hero');
          const stripTex = resolveSlotTexture(ctx, project, slice, 'strip', autoDup ? heroId : null);
          const isAutoStrip = !slice.section.slots.strip && autoDup && Boolean(heroTex);

          renderPane(node.panes[0]!, layout.hero, heroTex, slice.localProgress, kbStrength, kbDir, false, {
            ...companionOptsBase,
            isAutoDuplicate: false,
          });
          renderPane(node.panes[1]!, layout.strip, stripTex, slice.localProgress, kbStrength * 0.5, 'panUp', true, {
            ...companionOptsBase,
            isAutoDuplicate: isAutoStrip,
          });

          node.linesGfx
            .moveTo(layout.dividerX, 0)
            .lineTo(layout.dividerX, h)
            .stroke({ color: lineColor, width: lineThickness, alpha: lineAlpha });

          const titleVal = String(p.title ?? 'FREEDOM').toUpperCase().trim();
          if (titleVal) {
            const txtT = applyEasing(clamp(slice.localTime / 0.75, 0, 1), 'easeOutCubic');
            const fsTitle = Math.max(12, Math.round(h * 0.034));
            const fit = fitText(titleVal, { width: layout.hero.width * 0.78, height: h * 0.08 }, { fontName, fontWeight: '400', letterSpacing: fsTitle * baseTracking, maxFontSize: fsTitle });
            const padX = Math.round(w * 0.035);
            const anchorLeft = splitSide === 'left';

            node.titleText.visible = true;
            node.titleText.text = fit.text;
            node.titleText.anchor.set(anchorLeft ? 0 : 1, 1);
            node.titleText.style = createTemplateTextStyle({
              fontName,
              fontSize: fit.fontSize,
              fill: '#FFFFFF',
              fontWeight: '400',
              align: anchorLeft ? 'left' : 'right',
              letterSpacing: fit.fontSize * baseTracking,
              dropShadow: true,
            });
            node.titleText.position.set(
              anchorLeft ? layout.hero.x + padX : layout.hero.right - padX,
              h * 0.89 + (1 - txtT) * h * 0.025,
            );
            node.titleText.alpha = txtT;

            if (subtitleOn) {
              const subVal = String(p.subtitle ?? '').toUpperCase().trim();
              if (subVal) {
                const subFit = fitText(subVal, { width: layout.hero.width * 0.7, height: h * 0.05 }, { fontName, fontWeight: '300', maxFontSize: Math.round(h * 0.02) });
                node.subtitleText.visible = true;
                node.subtitleText.text = subFit.text;
                node.subtitleText.anchor.set(anchorLeft ? 0 : 1, 1);
                node.subtitleText.style = createTemplateTextStyle({
                  fontName,
                  fontSize: subFit.fontSize,
                  fill: '#E2E8F0',
                  fontWeight: '300',
                  align: anchorLeft ? 'left' : 'right',
                  letterSpacing: subFit.fontSize * 0.16,
                  dropShadow: true,
                });
                node.subtitleText.position.set(
                  anchorLeft ? layout.hero.x + padX : layout.hero.right - padX,
                  h * 0.935,
                );
                node.subtitleText.alpha = txtT * 0.85;
              }
            }
          }
        } else if (typeId === 'asymmetric_L_grid') {
          const anim = applyEasing(clamp(slice.localTime / 2.2, 0, 1), 'easeOutQuad');
          const layout = computeAsymmetricLGridLayout(lerp(0.32, 0.2, anim), lerp(0.72, 0.85, anim), w, h);

          const mainId = slice.section.slots.main;
          const mainTex = resolveSlotTexture(ctx, project, slice, 'main');
          const sideTex = resolveSlotTexture(ctx, project, slice, 'side', autoDup ? mainId : null);
          const bottomTex = resolveSlotTexture(ctx, project, slice, 'bottom', autoDup ? mainId : null);

          renderPane(node.panes[0]!, layout.main, mainTex, slice.localProgress, kbStrength, kbDir, false, {
            ...companionOptsBase,
            isAutoDuplicate: false,
          });
          renderPane(node.panes[1]!, layout.side, sideTex, slice.localProgress, kbStrength * 0.5, 'panRight', true, {
            ...companionOptsBase,
            isAutoDuplicate: !slice.section.slots.side && autoDup && Boolean(mainTex),
          });
          renderPane(node.panes[2]!, layout.bottom, bottomTex, slice.localProgress, kbStrength * 0.5, 'panLeft', true, {
            ...companionOptsBase,
            isAutoDuplicate: !slice.section.slots.bottom && autoDup && Boolean(mainTex),
          });

          const drawLinesAt = (dx: number, dy: number) => {
            node.linesGfx
              .moveTo(dx, 0)
              .lineTo(dx, dy)
              .moveTo(0, dy)
              .lineTo(w, dy)
              .stroke({ color: lineColor, width: lineThickness, alpha: lineAlpha });
          };
          drawLinesAt(layout.dividerX, layout.dividerY);
          if (p.doubleLine) {
            const gapPx = Math.max(3, Math.round(6 * scaleH));
            drawLinesAt(layout.dividerX + gapPx, layout.dividerY - gapPx);
          }

          const titleVal = String(p.title ?? 'MOMENTS').toUpperCase().trim();
          if (titleVal) {
            const enterT = applyEasing(clamp(slice.localTime / 0.85, 0, 1), 'easeOutCubic');
            const fsTitle = Math.max(12, Math.round(h * 0.034));
            const fit = fitText(titleVal, { width: layout.main.width * 0.8, height: h * 0.08 }, { fontName, fontWeight: '400', maxFontSize: fsTitle });
            node.titleBlur.strength = (1 - enterT) * 6 * scaleH;
            node.titleText.visible = true;
            node.titleText.text = fit.text;
            node.titleText.anchor.set(1, 1);
            node.titleText.style = createTemplateTextStyle({
              fontName,
              fontSize: fit.fontSize,
              fill: '#FFFFFF',
              fontWeight: '400',
              align: 'right',
              letterSpacing: fit.fontSize * baseTracking,
              dropShadow: true,
            });
            node.titleText.position.set(layout.main.right - Math.round(w * 0.03), layout.main.bottom - Math.round(h * 0.05));
            node.titleText.alpha = enterT;
            node.titleText.filters = node.titleBlur.strength > 0.2 ? [node.titleBlur] : null;
          }
        } else if (typeId === 'horizontal_band_reveal') {
          const anim = applyEasing(clamp(slice.localTime / 2.2, 0, 1), 'easeOutCubic');
          const topFrac = lerp(0.33, 0.1, anim);
          const midFrac = lerp(0.34, 0.8, anim);
          const layout = computeHorizontalBandLayout(topFrac, midFrac, w, h);

          const midId = slice.section.slots.middle;
          const midTex = resolveSlotTexture(ctx, project, slice, 'middle');
          const topTex = resolveSlotTexture(ctx, project, slice, 'top', autoDup ? midId : null);
          const botTex = resolveSlotTexture(ctx, project, slice, 'bottom', autoDup ? midId : null);

          renderPane(node.panes[0]!, layout.middle, midTex, slice.localProgress, kbStrength, kbDir, false, {
            ...companionOptsBase,
            isAutoDuplicate: false,
          });
          renderPane(node.panes[1]!, layout.top, topTex, slice.localProgress, kbStrength * 0.4, 'panLeft', true, {
            ...companionOptsBase,
            isAutoDuplicate: !slice.section.slots.top && autoDup && Boolean(midTex),
          });
          renderPane(node.panes[2]!, layout.bottom, botTex, slice.localProgress, kbStrength * 0.4, 'panRight', true, {
            ...companionOptsBase,
            isAutoDuplicate: !slice.section.slots.bottom && autoDup && Boolean(midTex),
          });

          node.linesGfx
            .moveTo(0, layout.y1)
            .lineTo(w, layout.y1)
            .moveTo(0, layout.y2)
            .lineTo(w, layout.y2)
            .stroke({ color: lineColor, width: lineThickness, alpha: lineAlpha });

          const titleVal = String(p.title ?? 'HORIZON').toUpperCase().trim();
          if (titleVal) {
            const enterT = applyEasing(clamp(slice.localTime / 0.8, 0, 1), 'easeOutCubic');
            const fsTitle = Math.max(12, Math.round(h * 0.032));
            const fit = fitText(titleVal, { width: w * 0.72, height: h * 0.07 }, { fontName, fontWeight: '400', maxFontSize: fsTitle });
            node.titleText.visible = true;
            node.titleText.text = fit.text;
            node.titleText.anchor.set(0, 1);
            node.titleText.style = createTemplateTextStyle({
              fontName,
              fontSize: fit.fontSize,
              fill: '#FFFFFF',
              fontWeight: '400',
              align: 'left',
              letterSpacing: fit.fontSize * baseTracking,
              dropShadow: true,
            });
            node.titleText.position.set(Math.round(w * 0.035), layout.y2 - Math.round(h * 0.04));
            node.titleText.alpha = enterT;
          }
        } else if (typeId === 'collage_2x2_montage') {
          const cxStart = Number(p.centerStartX ?? 0.35);
          const cxEnd = Number(p.centerEndX ?? 0.55);
          const cx = lerp(cxStart, cxEnd, applyEasing(slice.localProgress, 'easeInOutSine'));
          const layout = computeCollage2x2Layout(cx, 0.5, w, h);

          const tlId = slice.section.slots.tl;
          const tlTex = resolveSlotTexture(ctx, project, slice, 'tl');
          const trTex = resolveSlotTexture(ctx, project, slice, 'tr', autoDup ? tlId : null);
          const blTex = resolveSlotTexture(ctx, project, slice, 'bl', autoDup ? tlId : null);
          const brTex = resolveSlotTexture(ctx, project, slice, 'br', autoDup ? tlId : null);

          const cells = [
            { rect: layout.tl, tex: tlTex, dir: 'zoomIn' as KenBurnsDirection },
            { rect: layout.tr, tex: trTex, dir: 'panLeft' as KenBurnsDirection },
            { rect: layout.bl, tex: blTex, dir: 'panRight' as KenBurnsDirection },
            { rect: layout.br, tex: brTex, dir: 'zoomOut' as KenBurnsDirection },
          ];
          cells.forEach((cell, idx) => {
            renderPane(node.panes[idx]!, cell.rect, cell.tex, slice.localProgress, kbStrength * 0.7, cell.dir, false, {
              ...companionOptsBase,
              isAutoDuplicate: false,
            });
          });

          node.linesGfx
            .moveTo(layout.dividerX, 0)
            .lineTo(layout.dividerX, h)
            .moveTo(0, layout.dividerY)
            .lineTo(w, layout.dividerY)
            .stroke({ color: lineColor, width: lineThickness, alpha: lineAlpha });
        } else if (typeId === 'outro_banner_bokeh') {
          const layout = computeVerticalSplitLayout(0.75, 'right', w, h);
          const heroId = slice.section.slots.hero;
          const heroTex = resolveSlotTexture(ctx, project, slice, 'hero');
          const stripTex = resolveSlotTexture(ctx, project, slice, 'strip', autoDup ? heroId : null);

          renderPane(node.panes[0]!, layout.hero, heroTex, slice.localProgress, kbStrength * 0.8, 'zoomOut', false, {
            ...companionOptsBase,
            isAutoDuplicate: false,
          });
          renderPane(node.panes[1]!, layout.strip, stripTex, slice.localProgress, kbStrength * 0.4, 'panUp', true, {
            ...companionOptsBase,
            isAutoDuplicate: !slice.section.slots.strip && autoDup && Boolean(heroTex),
          });

          node.linesGfx
            .moveTo(layout.dividerX, 0)
            .lineTo(layout.dividerX, h)
            .stroke({ color: lineColor, width: lineThickness, alpha: lineAlpha });

          drawWarmLightLeak(node.lightLeakGfx, w, h, lightLeakAmt * 0.85, slice.localTime * 0.5 + 1.2);

          // Procedural warm bokeh overlay fades in at 3.0s over 1.5s
          const bokehFade = applyEasing(clamp((slice.localTime - 3.0) / 1.5, 0, 1), 'easeOutSine');
          if (bokehFade > 0.01) {
            const circles = generateBokehCircles({
              count: Number(p.bokehCount ?? 22),
              width: w,
              height: h,
              seed: 777 + slice.index,
              localTime: slice.localTime,
            });
            node.bokehBlur.strength = Math.max(4, 10 * scaleH);
            for (const c of circles) {
              node.bokehGfx.circle(c.x, c.y, c.radius).fill({
                color: c.color,
                alpha: c.alpha * bokehFade,
              });
            }
          }

          const titleVal = String(p.title ?? 'THE END').toUpperCase().trim();
          const enterT = applyEasing(clamp(slice.localTime / 1.0, 0, 1), 'easeOutCubic');
          const fsTitle = Math.max(14, Math.round(h * 0.044));
          const fit = fitText(titleVal, { width: layout.hero.width * 0.82, height: h * 0.1 }, { fontName, fontWeight: '400', maxFontSize: fsTitle });

          node.titleText.visible = true;
          node.titleText.text = fit.text;
          node.titleText.anchor.set(0.5);
          node.titleText.style = createTemplateTextStyle({
            fontName,
            fontSize: fit.fontSize,
            fill: '#FFFFFF',
            fontWeight: '400',
            letterSpacing: fit.fontSize * Math.max(0.18, baseTracking),
            dropShadow: true,
          });
          node.titleText.position.set(layout.hero.x + layout.hero.width / 2, h * 0.48);
          node.titleText.alpha = lerp(0.35, 1, enterT);

          if (subtitleOn) {
            const subVal = String(p.subtitle ?? '').toUpperCase().trim();
            if (subVal) {
              const subFit = fitText(subVal, { width: layout.hero.width * 0.76, height: h * 0.05 }, { fontName, fontWeight: '300', maxFontSize: Math.round(h * 0.022) });
              node.subtitleText.visible = true;
              node.subtitleText.text = subFit.text;
              node.subtitleText.anchor.set(0.5);
              node.subtitleText.style = createTemplateTextStyle({
                fontName,
                fontSize: subFit.fontSize,
                fill: '#E2E8F0',
                fontWeight: '300',
                letterSpacing: subFit.fontSize * 0.2,
                dropShadow: true,
              });
              node.subtitleText.position.set(layout.hero.x + layout.hero.width / 2, h * 0.55);
              node.subtitleText.alpha = enterT * 0.85;
            }
          }

          // Fade whole frame to deep violet-black (#22142B) at the end
          const remaining = Math.max(0, slice.section.duration - slice.localTime);
          const endFade = remaining < 1.5 ? applyEasing(clamp((1.5 - remaining) / 1.5, 0, 1), 'easeInSine') : 0;
          if (endFade > 0.01) {
            node.fadeEndGfx.rect(0, 0, w, h).fill({ color: 0x22142b, alpha: endFade });
          }
        }

        applyTransitionIn({
          container: node.container,
          wipeMask: node.wipeMask,
          rig: node.rig,
          transition: slice.section.transitionIn,
          rawProgress: slice.transitionInProgress,
          isActiveTransition: slice.isTransitioningIn,
          width: w,
          height: h,
          timeSec,
        });
      }

      const grade = resolveGradeValues(g);
      gradeFilter.setParams({
        ...grade,
        vignette: clamp(Number(g.vignette ?? 0.25), 0, 1),
        grain: clamp(Number(g.grain ?? 0), 0, 1),
        seed: Math.floor(timeSec * frameCtx.fps) + 1,
      });
      rootStage.filters = [gradeFilter];
    },

    dispose() {
      rootStage.destroy({ children: true });
      nodes.clear();
    },
  };
}
