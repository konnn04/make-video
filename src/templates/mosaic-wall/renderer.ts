import * as THREE from 'three';
import type { ThreeRendererBridge } from '@/engine/three/ThreeBackend';
import { CameraRig } from '@/engine/three/camera/CameraRig';
import { getSharedUnitPlaneGeometry, PhotoCard } from '@/engine/three/cards/PhotoCard';
import { mosaicGrid, type MosaicCellSpec } from '@/engine/three/layout/mosaicGrid';
import { InstancedSoftShadowBatch, type ShadowInstanceUpdate } from '@/engine/three/overlays/SoftShadow';
import { ScreenTextOverlay } from '@/engine/three/overlays/TextOverlayQuad';
import { VignetteOverlay } from '@/engine/three/overlays/Vignette';
import {
  selectTierForDistance,
  ThreeTexturePool,
} from '@/engine/three/textures/TexturePool';
import type {
  CameraKeyframe,
  TextureTier,
  ThreeCardSpec,
  ThreeRuntimeStats,
} from '@/engine/three/types';
import { computeTimeline } from '@/engine/timeline/timeline';
import type { FrameContext, Project, ThreeRendererContext } from '@/engine/types';
import { applyEasing } from '@/lib/easing';
import { clamp, lerp } from '@/lib/math';

const MAX_LIVE_DROPPING_CARDS = 24;
const RING_OUTRO_COLS = 24;
const RING_OUTRO_ROWS = 14;
const BUILD_Z_DROP_START = -500;
const WALL_WORLD_HEIGHT = 1000;

const SETTLED_WALL_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SETTLED_WALL_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;

uniform sampler2D uWallTex;
uniform float uUseDonut;
uniform float uAspect;
uniform float uOuterRadius;
uniform float uInnerRadius;
uniform float uWallScale;
uniform vec3 uWallColor;
uniform float uFlashAlpha;

void main() {
  vec4 tex = texture2D(uWallTex, vUv);
  vec3 col = mix(uWallColor, tex.rgb, tex.a);

  if (uUseDonut > 0.5) {
    vec2 p = (vUv - 0.5) * vec2(uAspect * uWallScale, uWallScale);
    float d = length(p);
    float aa = max(fwidth(d), 0.002);
    float outerMask = 1.0 - smoothstep(uOuterRadius - aa, uOuterRadius + aa, d);
    float innerMask = smoothstep(uInnerRadius - aa, uInnerRadius + aa, d);
    float ringMask = outerMask * innerMask;
    col = mix(uWallColor, tex.rgb, ringMask * tex.a);
  }

  col = mix(col, vec3(1.0), clamp(uFlashAlpha, 0.0, 1.0));
  gl_FragColor = vec4(col, 1.0);
}
`;

export async function createMosaicWallThreeRenderer(
  ctx: ThreeRendererContext,
): Promise<ThreeRendererBridge> {
  const { host } = ctx;
  const { scene, camera, renderer } = host;

  const texturePool = new ThreeTexturePool(renderer);
  const rig = new CameraRig();

  const shadowBatch = new InstancedSoftShadowBatch(MAX_LIVE_DROPPING_CARDS, '#0F172A');
  const vignette = new VignetteOverlay('#DDE2EA', 0.34, 0.42, 0.96);
  const outroTitleOverlay = new ScreenTextOverlay(1024, 220, 960);

  // Reusable settled wall canvas texture (draws static z=0 mosaic tiles cleanly in 1 draw call)
  const settledCanvas = document.createElement('canvas');
  settledCanvas.width = 1920;
  settledCanvas.height = 1080;
  const settledCtx = settledCanvas.getContext('2d');
  const settledTexture = new THREE.CanvasTexture(settledCanvas);
  settledTexture.colorSpace = THREE.SRGBColorSpace;
  settledTexture.minFilter = THREE.LinearFilter;
  settledTexture.magFilter = THREE.LinearFilter;

  const settledMaterial = new THREE.ShaderMaterial({
    vertexShader: SETTLED_WALL_VERT,
    fragmentShader: SETTLED_WALL_FRAG,
    depthWrite: true,
    uniforms: {
      uWallTex: { value: settledTexture },
      uUseDonut: { value: 0 },
      uAspect: { value: 16 / 9 },
      uOuterRadius: { value: 0.42 },
      uInnerRadius: { value: 0.22 },
      uWallScale: { value: 1.0 },
      uWallColor: { value: new THREE.Color('#F7F8FA') },
      uFlashAlpha: { value: 0 },
    },
  });

  const wallWidthWorld = WALL_WORLD_HEIGHT * (16 / 9);
  const settledWallMesh = new THREE.Mesh(getSharedUnitPlaneGeometry(), settledMaterial);
  settledWallMesh.scale.set(wallWidthWorld, WALL_WORLD_HEIGHT, 1);
  settledWallMesh.position.set(0, 0, 0);

  const liveCardPool: PhotoCard[] = [];
  for (let i = 0; i < MAX_LIVE_DROPPING_CARDS; i += 1) {
    const card = new PhotoCard(1);
    card.mesh.visible = false;
    liveCardPool.push(card);
    scene.add(card.mesh);
  }

  scene.add(settledWallMesh);
  scene.add(shadowBatch.mesh);
  scene.add(vignette.mesh);
  scene.add(outroTitleOverlay.mesh);

  let buildCells: MosaicCellSpec[] = [];
  let ringCells: MosaicCellSpec[] = [];
  let keyframes: CameraKeyframe[] = [];
  let layoutHash = '';
  let lastCanvasKey = '';
  let debugDof = false;
  let safeMode = false;
  let visibleCount = 0;

  const buildLayout = (project: Project) => {
    const g = project.globalParams;
    const seed = Number(g.seed ?? 909);
    const tileCount = clamp(Number(g.tileCount ?? 76), 36, 100);
    const gapPx = Number(g.gapPx ?? 3);
    const cadence = Number(g.dropCadence ?? 0.1);
    const camStyle = String(g.cameraStyle ?? 'balanced-tour');

    const buildSection = project.sections.find((s) => s.typeId === 'mosaic_build');
    const outroSection = project.sections.find((s) => s.typeId === 'ring_outro');

    const rawTiles = buildSection?.mediaLists?.tiles ?? [];
    const fallbackImgs = Object.values(project.assets)
      .filter((a) => a.kind === 'image')
      .map((a) => a.id);
    const pool = rawTiles.length > 0 ? rawTiles : fallbackImgs;
    const chosenTiles = pool.slice(0, tileCount);

    // Build grid aspect ~16:9 sized to cover wall viewport comfortably
    const buildRows = Math.max(5, Math.round(Math.sqrt(tileCount / 1.77)));
    const buildCols = Math.max(8, Math.ceil(tileCount / buildRows));

    buildCells = mosaicGrid(chosenTiles, buildCols, buildRows, {
      wallHeight: WALL_WORLD_HEIGHT,
      gapPxAt1080: gapPx,
      seed,
    }).slice(0, tileCount);

    const outerPct = Number(outroSection?.params.outerDiameterPct ?? 84);
    const innerPct = Number(outroSection?.params.innerDiameterPct ?? 44);
    ringCells = mosaicGrid(chosenTiles, RING_OUTRO_COLS, RING_OUTRO_ROWS, {
      wallHeight: WALL_WORLD_HEIGHT,
      gapPxAt1080: gapPx,
      outerDiameterPct: outerPct,
      innerDiameterPct: innerPct,
      seed: seed + 17,
    });

    const timeline = computeTimeline(project.sections);
    const buildEntry = timeline.entries.find((e) => e.section.typeId === 'mosaic_build');
    const outroEntry = timeline.entries.find((e) => e.section.typeId === 'ring_outro');
    const buildStart = buildEntry?.startTime ?? 0;
    const buildDur = buildEntry?.section.duration ?? tileCount * cadence;
    const outroStart = outroEntry?.startTime ?? buildStart + buildDur;
    const outroDur = outroEntry?.section.duration ?? 10.5;

    // Frontal distance where 1000-tall wall fills 100% of frame height at fov = 42deg
    const fovRad = (42 * Math.PI) / 180;
    const exactFitZ = WALL_WORLD_HEIGHT / (2 * Math.tan(fovRad * 0.5));

    // Build camera tour following serpentine tile drop, then 145% -> 100% frontal pullback
    const sortedByRank = [...buildCells].sort((a, b) => a.revealRank - b.revealRank);
    const tourKfs: CameraKeyframe[] = [];
    const sampleCount = 6;

    for (let i = 0; i < sampleCount; i += 1) {
      const u = i / (sampleCount - 1);
      const cell = sortedByRank[Math.min(sortedByRank.length - 1, Math.floor(u * (sortedByRank.length - 1)))]!;
      const t = buildStart + u * buildDur;

      let camX = 0;
      let camY = 0;
      let camZ = exactFitZ * 0.72;
      if (camStyle === 'balanced-tour') {
        camX = cell.x * 0.42;
        camY = cell.y * 0.42 - 90;
        camZ = exactFitZ * 0.78;
      } else if (camStyle === 'wide-orbit') {
        camX = cell.x * 0.55 + Math.sin(u * Math.PI) * 240;
        camY = cell.y * 0.45 - 150;
        camZ = exactFitZ * 0.85;
      } else {
        camX = 0;
        camY = 0;
        camZ = exactFitZ * 0.92;
      }

      tourKfs.push({
        time: t,
        position: [camX, camY, camZ],
        target: [cell.x * 0.35, cell.y * 0.35, 0],
        roll: 0,
        fov: 42,
        easing: i === 0 ? undefined : 'easeInOutSine',
      });
    }

    // Ring outro pullback: 145% zoom -> 100% full circular mosaic frame
    keyframes = [
      ...tourKfs,
      {
        time: outroStart + 0.02,
        position: [0, 0, exactFitZ / 1.45],
        target: [0, 0, 0],
        roll: 0,
        fov: 42,
        easing: 'easeOutCubic',
      },
      {
        time: outroStart + outroDur,
        position: [0, 0, exactFitZ],
        target: [0, 0, 0],
        roll: 0,
        fov: 42,
        easing: 'easeOutCubic',
      },
    ];
    lastCanvasKey = '';
  };

  const ensureLayout = (project: Project) => {
    const buildSection = project.sections.find((s) => s.typeId === 'mosaic_build');
    const outroSection = project.sections.find((s) => s.typeId === 'ring_outro');
    const nextHash = JSON.stringify({
      g: project.globalParams,
      tiles: buildSection?.mediaLists?.tiles ?? [],
      outro: outroSection?.params ?? {},
      durations: project.sections.map((s) => [s.typeId, s.duration]),
      assetIds: Object.keys(project.assets),
    });
    if (nextHash !== layoutHash) {
      layoutHash = nextHash;
      buildLayout(project);
    }
  };

  const prepareFrame = async (project: Project, timeSec: number) => {
    ensureLayout(project);
    const timeline = computeTimeline(project.sections);
    const outroEntry = timeline.entries.find((e) => e.section.typeId === 'ring_outro');
    const inOutro = Boolean(outroEntry && timeSec >= outroEntry.startTime);

    const activeCells = inOutro ? ringCells.filter((c) => c.inDonut) : buildCells;
    const uniqueAssets = new Set<string>();
    const needed: Array<{ spec: ThreeCardSpec; tier: TextureTier }> = [];

    for (const cell of activeCells) {
      if (uniqueAssets.has(cell.assetId)) continue;
      uniqueAssets.add(cell.assetId);
      const tier = selectTierForDistance(3.0, { safeMode, isHero: false });
      needed.push({
        spec: {
          id: `mosaic_${cell.index}`,
          assetId: cell.assetId,
          position: [cell.x, cell.y, 0],
          rotation: [0, 0, 0],
          width: cell.size,
          height: cell.size,
          aspectRatio: 1,
        },
        tier: safeMode ? 512 : Math.min(tier, 1024) as TextureTier,
      });
    }

    await texturePool.prepareTexturesForCards(project, needed);
  };

  const paintSettledCanvas = (
    cells: MosaicCellSpec[],
    settledCutoffRank: number,
    wallColor: string,
    drawAll: boolean,
  ) => {
    if (!settledCtx) return;
    const cw = settledCanvas.width;
    const ch = settledCanvas.height;
    settledCtx.fillStyle = wallColor;
    settledCtx.fillRect(0, 0, cw, ch);

    const scale = ch / WALL_WORLD_HEIGHT;
    const cx = cw * 0.5;
    const cy = ch * 0.5;

    for (const cell of cells) {
      if (!drawAll && cell.revealRank > settledCutoffRank) continue;
      if (drawAll && !cell.inDonut) continue;

      const loaded = texturePool.getTexture(cell.assetId, safeMode ? 512 : 1024);
      const pxSize = cell.size * scale;
      const pxX = cx + cell.x * scale - pxSize * 0.5;
      const pxY = cy - cell.y * scale - pxSize * 0.5;

      const sourceImg = loaded?.texture.image as CanvasImageSource | undefined;
      if (sourceImg) {
        const sw = loaded!.width;
        const sh = loaded!.height;
        const crop = Math.min(sw, sh);
        const sx = (sw - crop) * 0.5;
        const sy = (sh - crop) * 0.5;
        settledCtx.drawImage(sourceImg, sx, sy, crop, crop, pxX, pxY, pxSize, pxSize);
      } else {
        settledCtx.fillStyle = '#CBD5E1';
        settledCtx.fillRect(pxX, pxY, pxSize, pxSize);
      }
    }

    settledTexture.needsUpdate = true;
  };

  const renderFrame = (project: Project, timeSec: number, frameCtx: FrameContext) => {
    ensureLayout(project);

    const g = project.globalParams;
    const wallColor = String(g.wallColor ?? '#F7F8FA');
    const cadence = Number(g.dropCadence ?? 0.1);
    const timeline = computeTimeline(project.sections);
    const buildEntry = timeline.entries.find((e) => e.section.typeId === 'mosaic_build');
    const outroEntry = timeline.entries.find((e) => e.section.typeId === 'ring_outro');

    const buildStart = buildEntry?.startTime ?? 0;
    const dropDuration = Number(buildEntry?.section.params.dropDuration ?? 0.55);
    const shadowStrength = Number(buildEntry?.section.params.shadowStrength ?? 0.36);

    const outroStart = outroEntry?.startTime ?? timeline.totalDuration;
    const inOutro = Boolean(outroEntry && timeSec >= outroStart);
    const outroDur = outroEntry?.section.duration ?? 10.5;
    const outroLocal = Math.max(0, timeSec - outroStart);
    const outroProg = inOutro ? clamp(outroLocal / Math.max(0.1, outroDur), 0, 1) : 0;

    renderer.setClearColor(wallColor, 1);

    rig.setFromKeyframes(keyframes, timeSec);
    rig.apply(camera);

    const su = settledMaterial.uniforms;
    (su.uWallColor!.value as THREE.Color).set(wallColor);

    if (inOutro && outroEntry) {
      const p = outroEntry.section.params;
      const outerPct = Number(p.outerDiameterPct ?? 84);
      const innerPct = Number(p.innerDiameterPct ?? 44);
      const flashMax = Number(p.flashIntensity ?? 0.95);
      const zoomScale = lerp(1.45, 1.0, applyEasing(outroProg, 'easeOutCubic'));
      const flashAlpha =
        outroLocal < 0.55
          ? Math.sin((outroLocal / 0.55) * Math.PI) * flashMax
          : 0;

      const ringKey = `ring_${ringCells.length}_${wallColor}_${safeMode ? 1 : 0}`;
      if (ringKey !== lastCanvasKey) {
        lastCanvasKey = ringKey;
        paintSettledCanvas(ringCells, ringCells.length, wallColor, true);
      }

      su.uUseDonut!.value = 1;
      su.uOuterRadius!.value = outerPct / 200;
      su.uInnerRadius!.value = innerPct / 200;
      su.uWallScale!.value = zoomScale;
      su.uFlashAlpha!.value = flashAlpha;

      for (const card of liveCardPool) card.mesh.visible = false;
      shadowBatch.update([]);

      const titleAlpha = applyEasing(clamp((outroProg - 0.14) / 0.25, 0, 1), 'easeOutCubic');
      outroTitleOverlay.setRect(0.29, 0.41, 0.42, 0.18);
      outroTitleOverlay.updateText({
        text: String(p.outroTitle ?? 'The Circle'),
        fontFamily: String(p.fontFamily ?? 'Barlow Condensed'),
        fontWeight: '400',
        color: String(p.titleColor ?? '#999999'),
        letterSpacingEm: 0.14,
        uppercase: false,
        maxLines: 2,
      });
      outroTitleOverlay.setAlpha(titleAlpha);

      vignette.update({
        color: '#D8DEE8',
        strength: 0.36,
        innerRadius: 0.48,
        outerRadius: 0.98,
      });
      visibleCount = ringCells.filter((c) => c.inDonut).length;
      return;
    }

    // Build phase: settled wall + up to MAX_LIVE_DROPPING_CARDS animated 3D PhotoCards
    outroTitleOverlay.setAlpha(0);
    su.uUseDonut!.value = 0;
    su.uFlashAlpha!.value = 0;

    const localBuildT = Math.max(0, timeSec - buildStart);
    let maxSettledRank = -1;
    const dropping: { cell: MosaicCellSpec; progress: number }[] = [];

    for (const cell of buildCells) {
      const startAt = cell.revealRank * cadence;
      const elapsed = localBuildT - startAt;
      if (elapsed < 0) continue;
      if (elapsed >= dropDuration) {
        if (cell.revealRank > maxSettledRank) maxSettledRank = cell.revealRank;
      } else {
        dropping.push({
          cell,
          progress: clamp(elapsed / Math.max(0.05, dropDuration), 0, 1),
        });
      }
    }

    const buildKey = `build_${maxSettledRank}_${buildCells.length}_${wallColor}_${safeMode ? 1 : 0}`;
    if (buildKey !== lastCanvasKey) {
      lastCanvasKey = buildKey;
      paintSettledCanvas(buildCells, maxSettledRank, wallColor, false);
    }

    const shadows: ShadowInstanceUpdate[] = [];
    const activeDropSlice = dropping.slice(0, MAX_LIVE_DROPPING_CARDS);

    for (let i = 0; i < liveCardPool.length; i += 1) {
      const card = liveCardPool[i]!;
      const item = activeDropSlice[i];
      if (!item) {
        card.mesh.visible = false;
        continue;
      }

      const eased = applyEasing(item.progress, 'easeOutCubic');
      const z = lerp(BUILD_Z_DROP_START, 1.5, eased);
      const heightFrac = 1 - eased;
      // Blur maps 22px @1080p -> 0px linearly/smoothly as tile lands on wall
      const blur = (1 - eased) * 0.88;

      card.mesh.visible = true;
      card.setDimensions(item.cell.size, item.cell.size);
      card.mesh.position.set(item.cell.x, item.cell.y, z);
      card.mesh.rotation.set(0, 0, 0);

      const loaded = texturePool.getTexture(item.cell.assetId, safeMode ? 512 : 1024);
      if (loaded) {
        card.setTexture(loaded.texture, loaded.width, loaded.height);
      }

      card.setStyle({
        cornerRadiusFrac: 0.01,
        borderWidthFrac: 0,
        alpha: clamp(item.progress * 3.2, 0, 1),
        blur,
        debugDof,
      });

      shadows.push({
        x: item.cell.x,
        y: item.cell.y,
        z: 0.4,
        width: item.cell.size,
        height: item.cell.size,
        heightAboveWall: heightFrac,
        cornerRadiusFrac: 0.015,
        opacity: shadowStrength,
      });
    }

    shadowBatch.update(shadows);
    vignette.update({
      color: '#D8DEE8',
      strength: 0.3,
      innerRadius: 0.44,
      outerRadius: 0.96,
    });
    visibleCount = activeDropSlice.length + Math.max(0, maxSettledRank + 1);
    void frameCtx;
  };

  return {
    async init() {},
    prepareFrame,
    renderFrame,
    getStats(): ThreeRuntimeStats {
      const texStats = texturePool.getStats();
      return {
        visibleCards: Math.min(visibleCount, 100),
        drawCalls: host.getDrawCalls(),
        textureMemoryBytes: texStats.totalBytes,
        budgetBytes: texStats.budgetBytes,
        activeTextures: texStats.activeTextures,
        isSoftwareGl: host.isSoftwareGl,
        frameMs: 0,
        videoFallbackCount: texStats.videoFallbackCount,
      };
    },
    getCameraKeyframes: () => keyframes,
    setDebugDof: (enabled: boolean) => {
      debugDof = enabled;
    },
    setSafeMode: (enabled: boolean) => {
      safeMode = enabled;
    },
    dispose() {
      for (const card of liveCardPool) {
        scene.remove(card.mesh);
        card.dispose();
      }
      shadowBatch.dispose();
      vignette.dispose();
      outroTitleOverlay.dispose();
      settledTexture.dispose();
      settledMaterial.dispose();
      texturePool.dispose();
    },
  };
}
