import { Container, Graphics, Sprite, Text } from 'pixi.js';
import { applyContainFit, createTemplateTextStyle, fitText } from '@/engine/renderer/layoutHelpers';
import { applyTransitionIn, createTransitionRig } from '@/engine/renderer/transitions';
import type { FrameContext, Project, RendererContext, TemplateRenderer } from '@/engine/types';
import { applyEasing } from '@/lib/easing';
import { clamp, hexToNumber, lerp, mulberry32, pickReadableTextColor } from '@/lib/math';
import { drawDoodleFrame, generateDoodleFrame } from './doodles';

interface KineticSectionNode {
  container: Container;
  bg: Graphics;
  maskGfx: Graphics;
  shutterTop: Graphics;
  shutterBottom: Graphics;
  accentBar: Graphics;
  doodlesGfx: Graphics;
  textPool: Text[];
  logoSprite: Sprite;
  fallbackMark: Graphics;
  wipeMask: Graphics;
  rig: ReturnType<typeof createTransitionRig>;
}

const MAX_POOL_TEXTS = 6;

function resolveCardBgHex(
  project: Project,
  sectionIndex: number,
  params: Record<string, unknown>,
): string {
  const g = project.globalParams;
  const palette = [
    String(g.palette1 ?? '#1E1B1C'),
    String(g.palette2 ?? '#C6282B'),
    String(g.palette3 ?? '#E8E3E3'),
  ];

  const choice = String(params.bgColorIndex ?? 'auto');
  if (choice === 'custom') {
    return String(params.customBgColor ?? palette[0]!);
  }
  if (choice === '0' || choice === '1' || choice === '2') {
    return palette[Number(choice)] ?? palette[0]!;
  }

  const cycle = String(g.colorCycle ?? 'sequential');
  if (cycle === 'random-seeded') {
    const baseSeed = Number(g.seed ?? 42);
    const rng = mulberry32((baseSeed + sectionIndex * 7919) >>> 0);
    const idx = Math.floor(rng() * palette.length) % palette.length;
    return palette[idx]!;
  }
  return palette[sectionIndex % palette.length]!;
}

function resolveCardTextHex(
  project: Project,
  bgHex: string,
  params: Record<string, unknown>,
): string {
  if (Boolean(params.overrideTextColor) && typeof params.textColor === 'string') {
    return params.textColor;
  }
  const g = project.globalParams;
  return pickReadableTextColor(
    bgHex,
    String(g.textColorOnDark ?? '#FFFFFF'),
    String(g.textColorOnLight ?? '#1E1B1C'),
  );
}

/**
 * Sets high-resolution crisp text scaled to exact target font size to avoid blurry outlines at any resolution.
 */
function applyCrispScaledText(
  node: Text,
  options: {
    text: string;
    fontName: string;
    fontSize: number;
    fill: string;
    fontWeight?: '400' | '700' | '900';
    align?: 'left' | 'center' | 'right';
    outlineOnly?: boolean;
    strokeWidthPx?: number;
    skewDeg?: number;
  },
): void {
  const supersample = 2;
  const renderFs = Math.max(12, Math.round(options.fontSize * supersample));
  const strokeW = options.outlineOnly
    ? Math.max(2, (options.strokeWidthPx ?? options.fontSize * 0.03) * supersample)
    : 0;

  node.text = options.text.toUpperCase();
  node.style = createTemplateTextStyle({
    fontName: options.fontName,
    fontSize: renderFs,
    fill: options.outlineOnly ? 'transparent' : options.fill,
    fontWeight: options.fontWeight ?? '900',
    align: options.align ?? 'center',
    lineHeight: Math.round(renderFs * 1.02),
    strokeColor: options.fill,
    strokeWidth: strokeW,
  });
  node.scale.set(1 / supersample);
  node.skew.set(((options.skewDeg ?? 0) * Math.PI) / 180, 0);
}

export function createKineticTypographyRenderer(ctx: RendererContext): TemplateRenderer {
  const rootStage = new Container();
  // Thứ tự vẽ theo vị trí trên timeline (không theo thứ tự tạo node) => section vào luôn nằm trên section ra.
  rootStage.sortableChildren = true;
  const nodes = new Map<string, KineticSectionNode>();

  function getNode(id: string): KineticSectionNode {
    const existing = nodes.get(id);
    if (existing) return existing;

    const container = new Container();
    const bg = new Graphics();
    const maskGfx = new Graphics();
    const shutterTop = new Graphics();
    const shutterBottom = new Graphics();
    const accentBar = new Graphics();
    const doodlesGfx = new Graphics();
    const logoSprite = new Sprite();
    const fallbackMark = new Graphics();
    const wipeMask = new Graphics();

    const textPool: Text[] = [];
    for (let i = 0; i < MAX_POOL_TEXTS; i += 1) {
      const txt = new Text({ text: '' });
      txt.anchor.set(0.5);
      textPool.push(txt);
    }

    container.addChild(bg, doodlesGfx, shutterTop, shutterBottom, accentBar, fallbackMark, logoSprite, maskGfx);
    for (const txt of textPool) {
      container.addChild(txt);
    }
    container.addChild(wipeMask);
    rootStage.addChild(container);

    const node: KineticSectionNode = {
      container,
      bg,
      maskGfx,
      shutterTop,
      shutterBottom,
      accentBar,
      doodlesGfx,
      textPool,
      logoSprite,
      fallbackMark,
      wipeMask,
      rig: createTransitionRig(),
    };
    nodes.set(id, node);
    return node;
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
      const condensedFont = String(g.condensedFont ?? 'Bebas Neue');
      const wideFont = String(g.wideFont ?? 'Montserrat');
      const defaultEasing = String(g.defaultEasing ?? 'easeOutExpo');
      const doodlesEnabled = Boolean(g.doodlesEnabled ?? true);
      const doodleIntensity = Number(g.doodleIntensity ?? 0.85);
      const baseSeed = Number(g.seed ?? 42);

      const w = frameCtx.width;
      const h = frameCtx.height;
      const strokeThickness = Math.max(1.5, h * 0.0022);

      for (const slice of frameCtx.activeSlices) {
        const node = getNode(slice.section.id);
        node.container.visible = true;
        node.container.zIndex = slice.index;
        const p = slice.section.params;

        node.bg.clear();
        node.maskGfx.clear();
        node.maskGfx.visible = false;
        node.shutterTop.clear();
        node.shutterBottom.clear();
        node.accentBar.clear();
        node.doodlesGfx.clear();
        node.fallbackMark.clear();
        node.logoSprite.visible = false;

        for (const txt of node.textPool) {
          txt.visible = false;
          txt.mask = null;
          txt.alpha = 1;
          txt.skew.set(0, 0);
          txt.anchor.set(0.5);
        }

        const bgHex =
          slice.section.typeId === 'ribbon_shutter_card'
            ? String(p.ribbonColor ?? '#C6282B')
            : resolveCardBgHex(project, slice.index, p);
        const textHex = resolveCardTextHex(project, bgHex, p);
        const bgNum = hexToNumber(bgHex, 0x1e1b1c);
        const textNum = hexToNumber(textHex, 0xffffff);

        node.bg.rect(0, 0, w, h).fill(bgNum);

        if (doodlesEnabled && doodleIntensity > 0.01) {
          const dFrame = generateDoodleFrame({
            width: w,
            height: h,
            timeSec,
            baseSeed: baseSeed + slice.index * 97,
            intensity: doodleIntensity,
          });
          drawDoodleFrame(node.doodlesGfx, dFrame, textNum);
        }

        const typeId = slice.section.typeId;

        if (typeId === 'solo_impact_card') {
          const word = String(p.word ?? 'HELLO').toUpperCase();
          const fontName = p.fontVariant === 'condensed' ? condensedFont : wideFont;
          const fontWeight = p.fontVariant === 'condensed' ? '400' : '900';
          const fit = fitText(
            word,
            { width: w * 0.84, height: h * 0.34 },
            { fontName, fontWeight, maxFontSize: h * 0.24, wordWrap: word.length > 14 },
          );

          const slideProgress = applyEasing(clamp(slice.localTime / 0.25, 0, 1), 'easeOutExpo');
          const snapProgress =
            (p.scaleSnap ?? true)
              ? applyEasing(clamp(slice.localTime / 0.12, 0, 1), 'easeOutExpo')
              : 1;
          const yOffset = lerp(h * 0.1, 0, slideProgress);
          const snapMul = lerp(1.08, 1.0, snapProgress);

          const boxH = Math.max(fit.measuredHeight * 1.35, h * 0.26);
          node.maskGfx.visible = true;
          node.maskGfx.rect(w * 0.05, h / 2 - boxH / 2, w * 0.9, boxH).fill(0xffffff);

          const tNode = node.textPool[0]!;
          tNode.visible = true;
          tNode.mask = node.maskGfx;
          applyCrispScaledText(tNode, {
            text: fit.text,
            fontName,
            fontSize: fit.fontSize,
            fill: textHex,
            fontWeight,
            skewDeg: Number(p.skewX ?? 0),
          });
          tNode.scale.set((1 / 2) * snapMul);
          tNode.position.set(w / 2, h / 2 + yOffset);
        } else if (typeId === 'vertical_echo_stack') {
          const repeatWord = String(p.repeatWord ?? 'FIND A').toUpperCase();
          const accentWord = String(p.accentWord ?? 'PERSONAL').toUpperCase();
          const rows = clamp(Math.round(Number(p.rowCount ?? 4)), 3, 5);
          const mode = String(p.outlineMode ?? 'alternate');

          const totalSlots = rows + 1;
          const bandH = (h * 0.78) / totalSlots;
          const startY = h * 0.11 + bandH / 2;

          for (let r = 0; r < totalSlots; r += 1) {
            const isLast = r === totalSlots - 1;
            const txt = isLast ? accentWord : repeatWord;
            const fit = fitText(
              txt,
              { width: w * 0.86, height: bandH * 0.88 },
              { fontName: isLast ? wideFont : condensedFont, fontWeight: isLast ? '900' : '400', maxFontSize: bandH * 0.88 },
            );

            const staggerSec = r * 0.04;
            const slideT = applyEasing(clamp((slice.localTime - staggerSec) / 0.35, 0, 1), 'easeOutExpo');
            const yOffset = lerp(h * 0.25, 0, slideT);

            let popMul = 1;
            if (isLast) {
              const popT = applyEasing(clamp((slice.localTime - staggerSec) / 0.2, 0, 1), 'easeOutBack');
              popMul = lerp(0.6, 1.0, popT);
            }

            const outlineOnly =
              !isLast &&
              (mode === 'all-outline' || (mode === 'alternate' && r % 2 === 0));

            const tNode = node.textPool[r]!;
            tNode.visible = true;
            applyCrispScaledText(tNode, {
              text: fit.text,
              fontName: isLast ? wideFont : condensedFont,
              fontSize: fit.fontSize,
              fill: textHex,
              fontWeight: isLast ? '900' : '400',
              outlineOnly,
              strokeWidthPx: strokeThickness,
            });
            tNode.scale.set((1 / 2) * popMul);
            tNode.position.set(w / 2, startY + r * bandH + yOffset);
          }
        } else if (typeId === 'asymmetric_lockup') {
          const lineA = String(p.lineA ?? 'MAKE VIDEO').toUpperCase();
          const lineB = String(p.lineB ?? 'YOURSELF').toUpperCase();
          const align = (String(p.alignment ?? 'left') as 'left' | 'center' | 'right');
          const staggerSec = Number(p.staggerMs ?? 120) / 1000;
          const accentHex = String(p.accentColor ?? '#C6282B');

          const boxW = w * 0.78;
          const fitA = fitText(lineA, { width: boxW, height: h * 0.24 }, { fontName: condensedFont, fontWeight: '400', maxFontSize: h * 0.22 });
          const fitB = fitText(lineB, { width: boxW, height: h * 0.18 }, { fontName: wideFont, fontWeight: '900', maxFontSize: h * 0.14 });

          const tA = applyEasing(clamp(slice.localTime / 0.32, 0, 1), defaultEasing);
          const tB = applyEasing(clamp((slice.localTime - staggerSec) / 0.32, 0, 1), defaultEasing);

          const anchorX = align === 'left' ? 0 : align === 'right' ? 1 : 0.5;
          const posX = align === 'left' ? w * 0.11 : align === 'right' ? w * 0.89 : w / 2;

          node.accentBar
            .rect(
              align === 'left' ? w * 0.11 : align === 'right' ? w * 0.89 - w * 0.12 * tA : w / 2 - (w * 0.12 * tA) / 2,
              h * 0.31,
              Math.max(2, w * 0.12 * tA),
              Math.max(3, h * 0.008),
            )
            .fill(hexToNumber(accentHex, 0xc6282b));

          const nodeA = node.textPool[0]!;
          nodeA.visible = true;
          nodeA.anchor.set(anchorX, 0.5);
          applyCrispScaledText(nodeA, {
            text: fitA.text,
            fontName: condensedFont,
            fontSize: fitA.fontSize,
            fill: textHex,
            fontWeight: '400',
            align,
          });
          nodeA.position.set(posX + lerp(align === 'right' ? w * 0.08 : -w * 0.08, 0, tA), h * 0.44);
          nodeA.alpha = tA;

          const nodeB = node.textPool[1]!;
          nodeB.visible = true;
          nodeB.anchor.set(anchorX, 0.5);
          applyCrispScaledText(nodeB, {
            text: fitB.text,
            fontName: wideFont,
            fontSize: fitB.fontSize,
            fill: textHex,
            fontWeight: '900',
            align,
          });
          nodeB.position.set(posX + lerp(align === 'right' ? -w * 0.06 : w * 0.06, 0, tB), h * 0.62);
          nodeB.alpha = tB;
        } else if (typeId === 'ribbon_shutter_card') {
          const word = String(p.word ?? 'GET UP').toUpperCase();
          const shutterNum = hexToNumber(String(p.shutterColor ?? '#1E1B1C'), 0x1e1b1c);
          const closeT = applyEasing(clamp(slice.localTime / 0.25, 0, 1), 'easeInOutExpo');
          const barH = h * 0.44 * closeT;

          node.shutterTop.rect(0, 0, w, barH).fill(shutterNum);
          node.shutterBottom.rect(0, h - barH, w, barH).fill(shutterNum);

          const ribbonH = h * 0.12;
          const fit = fitText(word, { width: w * 0.84, height: ribbonH * 0.85 }, { fontName: wideFont, fontWeight: '900', maxFontSize: ribbonH * 0.78 });
          const snapT = applyEasing(clamp((slice.localTime - 0.08) / 0.22, 0, 1), 'easeOutBack');

          const tNode = node.textPool[0]!;
          tNode.visible = true;
          applyCrispScaledText(tNode, {
            text: fit.text,
            fontName: wideFont,
            fontSize: fit.fontSize,
            fill: textHex,
            fontWeight: '900',
          });
          tNode.scale.set((1 / 2) * lerp(0.7, 1.0, snapT));
          tNode.position.set(w / 2, h / 2);
        } else if (typeId === 'marquee_wipe') {
          const word = String(p.word ?? 'CREATE').toUpperCase();
          const dir = String(p.direction ?? 'left');
          const outlineOnly = p.style === 'outline';
          const skewDeg = Number(p.skewX ?? -10);

          const fit = fitText(word, { width: w * 0.88, height: h * 0.42 }, { fontName: wideFont, fontWeight: '900', maxFontSize: h * 0.34 });
          const wipeT = applyEasing(clamp(slice.localTime / 0.4, 0, 1), 'easeOutExpo');
          const drift = slice.localProgress;

          node.maskGfx.visible = true;
          if (dir === 'up') {
            const mh = Math.max(2, h * wipeT);
            node.maskGfx.rect(0, h - mh, w, mh).fill(0xffffff);
          } else if (dir === 'right') {
            node.maskGfx.rect(0, 0, Math.max(2, w * wipeT), h).fill(0xffffff);
          } else {
            const mw = Math.max(2, w * wipeT);
            node.maskGfx.rect(w - mw, 0, mw, h).fill(0xffffff);
          }

          const offsetX =
            dir === 'left'
              ? lerp(w * 0.08, -w * 0.06, drift)
              : dir === 'right'
                ? lerp(-w * 0.08, w * 0.06, drift)
                : 0;
          const offsetY = dir === 'up' ? lerp(h * 0.1, -h * 0.04, drift) : 0;

          const tNode = node.textPool[0]!;
          tNode.visible = true;
          tNode.mask = node.maskGfx;
          applyCrispScaledText(tNode, {
            text: fit.text,
            fontName: wideFont,
            fontSize: fit.fontSize,
            fill: textHex,
            fontWeight: '900',
            outlineOnly,
            strokeWidthPx: Math.max(2, h * 0.004),
            skewDeg,
          });
          tNode.position.set(w / 2 + offsetX, h / 2 + offsetY);
        } else if (typeId === 'logo_outro') {
          // Exact 42/36/16/28 percent logo placement
          const boxX = w * 0.42;
          const boxY = h * 0.36;
          const boxW = w * 0.16;
          const boxH = h * 0.28;
          const cx = boxX + boxW / 2;
          const cy = boxY + boxH / 2;

          const scaleT = applyEasing(clamp((slice.localTime - 0.1) / 0.45, 0, 1), 'easeOutBack');
          const logoAssetId = slice.section.slots.logo;
          const logoTex = logoAssetId ? ctx.media.getImageTexture(logoAssetId) : null;

          if (logoTex) {
            node.logoSprite.visible = true;
            const baseScale = applyContainFit(node.logoSprite, logoTex, boxW, boxH, cx, cy);
            node.logoSprite.scale.set(baseScale * Math.max(0.01, scaleT));
          } else {
            const radius = (Math.min(boxW, boxH) / 2) * Math.max(0.05, scaleT);
            node.fallbackMark
              .circle(cx, cy, radius)
              .stroke({ color: textNum, width: Math.max(2, h * 0.005) });
            node.fallbackMark
              .circle(cx, cy, radius * 0.42)
              .fill(hexToNumber(String(g.palette2 ?? '#C6282B'), 0xc6282b));
          }

          const tagline = String(p.tagline ?? '').trim();
          if (tagline.length > 0) {
            const fit = fitText(tagline, { width: w * 0.72, height: h * 0.09 }, { fontName: condensedFont, fontWeight: '400', maxFontSize: h * 0.048 });
            const tNode = node.textPool[0]!;
            tNode.visible = true;
            applyCrispScaledText(tNode, {
              text: fit.text,
              fontName: condensedFont,
              fontSize: fit.fontSize,
              fill: textHex,
              fontWeight: '400',
            });
            tNode.position.set(w / 2, h * 0.73);
            tNode.alpha = applyEasing(clamp((slice.localTime - 0.25) / 0.4, 0, 1), 'easeOutCubic');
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
    },

    dispose() {
      rootStage.destroy({ children: true });
      nodes.clear();
    },
  };
}
