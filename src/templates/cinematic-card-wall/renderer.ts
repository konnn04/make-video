import * as THREE from 'three';
import type { ThreeRendererBridge } from '@/engine/three/ThreeBackend';
import {
  CameraRig,
  dutchTilt,
  evaluateCameraKeyframes,
  swoop,
} from '@/engine/three/camera/CameraRig';
import { blurFor, PhotoCard } from '@/engine/three/cards/PhotoCard';
import { cardWall } from '@/engine/three/layout/cardWall';
import { DustOverlay } from '@/engine/three/overlays/Dust';
import { LightLeakOverlay } from '@/engine/three/overlays/LightLeak';
import { SmokeBackdrop } from '@/engine/three/overlays/SmokeBackdrop';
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
  Vec3,
} from '@/engine/three/types';
import { computeTimeline } from '@/engine/timeline/timeline';
import type { FrameContext, Project, ThreeRendererContext } from '@/engine/types';
import { applyEasing } from '@/lib/easing';
import { clamp, lerp } from '@/lib/math';

const MAX_WALL_CARDS = 90;
const HERO_SPACING = 5.8;
const HERO_X0 = -7.2;

interface HeroStop {
  sectionId: string;
  startTime: number;
  endTime: number;
  pattern: 'landscape-tilted' | 'portrait-flanked' | 'dual-rack-focus';
  swoopDirection: 'left-to-right' | 'right-to-left' | 'up-arc';
  primaryPos: Vec3;
  primaryRotZ: number;
  secondaryPos: Vec3;
  primaryAssetId: string;
  secondaryAssetId: string;
  leak: boolean;
  caption: string;
}

export async function createCinematicWallThreeRenderer(
  ctx: ThreeRendererContext,
): Promise<ThreeRendererBridge> {
  const { host, height } = ctx;
  const { scene, camera, renderer } = host;

  const texturePool = new ThreeTexturePool(renderer);
  const rig = new CameraRig();

  const backdrop = new SmokeBackdrop('#141720', '#090A0E', 0.25);
  const dust = new DustOverlay({
    count: 48,
    seed: 707,
    bounds: [26, 14, 18],
    zCenter: 0,
    color: '#FCD9A8',
    opacity: 0.55,
  });
  const lightLeak = new LightLeakOverlay('#F29938', '#FFE0A3', 0.45);
  const vignette = new VignetteOverlay('#050608', 0.62, 0.35, 0.94);

  const mainTextOverlay = new ScreenTextOverlay(1280, 260, 960);
  const captionOverlay = new ScreenTextOverlay(1024, 120, 962);

  // Foreground wiper cards cross edges during camera swoops for tactile parallax
  const wiperCardLeft = new PhotoCard(0.72);
  const wiperCardRight = new PhotoCard(1.45);
  wiperCardLeft.setDimensions(3.2, 4.4);
  wiperCardRight.setDimensions(4.8, 3.3);
  wiperCardLeft.mesh.visible = false;
  wiperCardRight.mesh.visible = false;

  // Dedicated hero cards + outro tall portrait card
  const heroPrimaryMap = new Map<string, PhotoCard>();
  const heroSecondaryMap = new Map<string, PhotoCard>();
  const outroCard = new PhotoCard(0.72);
  outroCard.mesh.visible = false;

  scene.add(backdrop.mesh);
  scene.add(dust.points);
  scene.add(wiperCardLeft.mesh);
  scene.add(wiperCardRight.mesh);
  scene.add(outroCard.mesh);
  scene.add(lightLeak.mesh);
  scene.add(vignette.mesh);
  scene.add(mainTextOverlay.mesh);
  scene.add(captionOverlay.mesh);

  const wallGroup = new THREE.Group();
  scene.add(wallGroup);

  let bgSpecs: ThreeCardSpec[] = [];
  const bgMeshes = new Map<string, PhotoCard>();
  let heroStops: HeroStop[] = [];
  let keyframes: CameraKeyframe[] = [];
  let outroPos: Vec3 = [0, 0, 2.2];
  let layoutHash = '';
  let debugDof = false;
  let safeMode = false;
  let visibleCount = 0;

  const buildLayout = (project: Project) => {
    const g = project.globalParams;
    const seed = Number(g.seed ?? 707);
    const availableImgs = Object.values(project.assets)
      .filter((a) => a.kind === 'image')
      .map((a) => ({
        id: a.id,
        assetId: a.id,
        aspectRatio: a.width / Math.max(1, a.height),
      }));

    // Wall spans the whole camera journey (heroes are spaced so they never overlap each other)
    const heroCount = project.sections.filter((sec) => sec.typeId === 'photo_card').length;
    const lastHeroX = HERO_X0 + Math.max(0, heroCount - 1) * HERO_SPACING;
    const wallMinX = -19;
    const wallMaxX = lastHeroX + 7 + 9;
    const wallCols = Math.min(24, Math.max(11, Math.ceil((wallMaxX - wallMinX) / 3.1) + 1));
    const wallShiftX = (wallMinX + wallMaxX) / 2;
    bgSpecs = cardWall(availableImgs, {
      seed,
      cols: wallCols,
      rows: 4,
      spacingX: 3.1,
      spacingY: 2.35,
      zLayers: [-5.5, -3.6, -2.0],
      baseHeight: 1.9,
    }).slice(0, MAX_WALL_CARDS);
    for (const spec of bgSpecs) {
      spec.position = [spec.position[0] + wallShiftX, spec.position[1], spec.position[2]];
    }

    for (const old of bgMeshes.values()) {
      wallGroup.remove(old.mesh);
      old.dispose();
    }
    bgMeshes.clear();

    for (const spec of bgSpecs) {
      const card = new PhotoCard(spec.aspectRatio);
      card.setDimensions(spec.width, spec.height);
      card.mesh.position.set(spec.position[0], spec.position[1], spec.position[2]);
      card.mesh.rotation.set(spec.rotation[0], spec.rotation[1], spec.rotation[2]);
      wallGroup.add(card.mesh);
      bgMeshes.set(spec.id, card);
    }

    // Clear previous hero cards
    for (const m of heroPrimaryMap.values()) {
      scene.remove(m.mesh);
      m.dispose();
    }
    for (const m of heroSecondaryMap.values()) {
      scene.remove(m.mesh);
      m.dispose();
    }
    heroPrimaryMap.clear();
    heroSecondaryMap.clear();

    const timeline = computeTimeline(project.sections);
    const introEntry = timeline.entries.find((e) => e.section.typeId === 'title_intro');
    const outroEntry = timeline.entries.find((e) => e.section.typeId === 'outro_title');
    const photoEntries = timeline.entries.filter((e) => e.section.typeId === 'photo_card');

    heroStops = [];
    const fallbackAsset = availableImgs[0]?.assetId ?? '';
    
    photoEntries.forEach((entry, idx) => {
      const p = entry.section.params;
      const pattern = (p.pattern as HeroStop['pattern']) ?? 'landscape-tilted';
      const swoopDir = (p.swoopDirection as HeroStop['swoopDirection']) ?? 'left-to-right';
      const primaryAssetId =
        entry.section.slots.heroPhoto ??
        availableImgs[idx % Math.max(1, availableImgs.length)]?.assetId ??
        fallbackAsset;
      const secondaryAssetId =
        entry.section.slots.secondaryPhoto ??
        availableImgs[(idx + 1) % Math.max(1, availableImgs.length)]?.assetId ??
        primaryAssetId;

      const xPos = HERO_X0 + idx * HERO_SPACING;
      const yPos = idx % 2 === 0 ? 0.45 : -0.35;
      const zPos = 1.2 + (idx % 2) * 0.45;
      const tilt = pattern === 'landscape-tilted' ? dutchTilt(idx % 2 === 0 ? -4 : 4) : 0;

      const primaryMeta = project.assets[primaryAssetId];
      const primaryAspect =
        pattern === 'portrait-flanked'
          ? 0.72
          : primaryMeta
            ? clamp(primaryMeta.width / Math.max(1, primaryMeta.height), 0.65, 1.8)
            : 1.5;

      const primaryCard = new PhotoCard(primaryAspect);
      const h = pattern === 'portrait-flanked' ? 3.25 : 2.75;
      primaryCard.setDimensions(h * primaryAspect, h);
      primaryCard.mesh.position.set(xPos, yPos, zPos);
      primaryCard.mesh.rotation.set(0, 0, tilt);
      scene.add(primaryCard.mesh);
      heroPrimaryMap.set(entry.section.id, primaryCard);

      const secondaryPos: Vec3 = [xPos + 2.35, yPos - 0.15, zPos - 0.45];
      if (pattern === 'dual-rack-focus') {
        const secCard = new PhotoCard(1.45);
        secCard.setDimensions(3.1, 2.15);
        secCard.mesh.position.set(secondaryPos[0], secondaryPos[1], secondaryPos[2]);
        secCard.mesh.rotation.set(0, -0.06, dutchTilt(3));
        scene.add(secCard.mesh);
        heroSecondaryMap.set(entry.section.id, secCard);
      }

      heroStops.push({
        sectionId: entry.section.id,
        startTime: entry.startTime,
        endTime: entry.endTime,
        pattern,
        swoopDirection: swoopDir,
        primaryPos: [xPos, yPos, zPos],
        primaryRotZ: tilt,
        secondaryPos,
        primaryAssetId,
        secondaryAssetId,
        leak: Boolean(p.leak ?? true),
        caption: String(p.caption ?? ''),
      });
    });

    // Position tall tilted portrait outro card cleanly at end of journey
    outroPos = [HERO_X0 + Math.max(0, photoEntries.length - 1) * HERO_SPACING + 7, 0.0, 2.2];
    // At zCam = outroPos[2] + 4.95 and fov=42deg, visible frame height ~ 3.8
    // h = 94% of 3.8 = 3.57; w = 68% of 16:9 frame width (3.8 * 1.778 = 6.75) -> 4.59?
    // Wait: tall portrait card tilted -5deg at center: keep natural portrait ratio (~0.72 * 3.55 = 2.55) or scaled cleanly within w68%
    outroCard.setDimensions(2.55, 3.55);
    outroCard.mesh.position.set(outroPos[0], outroPos[1], outroPos[2]);
    outroCard.mesh.rotation.set(0, 0, dutchTilt(-5));
    outroCard.mesh.visible = true;

    // Build unified smooth Catmull-Rom camera trajectory across Intro -> Hero Stops -> Outro
    const kfs: CameraKeyframe[] = [];
    const introDur = introEntry?.section.duration ?? 10;
    kfs.push({
      time: 0,
      position: [-12.5, 0.8, 9.5],
      target: [-6.0, 0.0, -1.5],
      roll: dutchTilt(-3),
      fov: 46,
    });
    kfs.push({
      time: introDur * 0.65,
      position: [-10.0, 0.2, 7.6],
      target: [-4.5, 0.1, -0.5],
      roll: dutchTilt(-1.5),
      fov: 44,
      easing: 'easeInOutSine',
    });

    heroStops.forEach((stop, idx) => {
      const dur = Math.max(0.5, stop.endTime - stop.startTime);
      const settleDist = stop.pattern === 'portrait-flanked' ? 5.6 : 5.0;
      const fromPos: Vec3 =
        idx === 0
          ? [-10.0, 0.2, 7.6]
          : [
              heroStops[idx - 1]!.primaryPos[0],
              heroStops[idx - 1]!.primaryPos[1],
              heroStops[idx - 1]!.primaryPos[2] + 5.2,
            ];
      const fromTarget: Vec3 =
        idx === 0 ? [-4.5, 0.1, -0.5] : heroStops[idx - 1]!.primaryPos;

      const toPos: Vec3 =
        stop.pattern === 'dual-rack-focus'
          ? [stop.primaryPos[0] + 1.0, stop.primaryPos[1], stop.primaryPos[2] + settleDist]
          : [stop.primaryPos[0], stop.primaryPos[1], stop.primaryPos[2] + settleDist];
      const toTarget: Vec3 =
        stop.pattern === 'dual-rack-focus'
          ? [stop.primaryPos[0] + 0.9, stop.primaryPos[1], stop.primaryPos[2]]
          : stop.primaryPos;

      const arcSide =
        stop.swoopDirection === 'left-to-right'
          ? -0.6
          : stop.swoopDirection === 'right-to-left'
            ? 0.6
            : 0;
      const arcLift = stop.swoopDirection === 'up-arc' ? 0.9 : 0.35;

      const swoopSeg = swoop(fromPos, toPos, fromTarget, toTarget, stop.startTime, dur * 0.42, {
        easing: 'easeOutCubic',
        arcLift,
        arcSide,
        fovFrom: 45,
        fovTo: 41,
        rollFromDeg: idx % 2 === 0 ? -2.5 : 2.5,
        rollToDeg: stop.pattern === 'landscape-tilted' ? (idx % 2 === 0 ? -2 : 2) : 0,
      });

      kfs.push(...swoopSeg.slice(1));
      kfs.push({
        time: stop.endTime - 0.05,
        position: [toPos[0], toPos[1], toPos[2] - 0.45],
        target: toTarget,
        roll: 0,
        fov: 40,
        easing: 'linear',
      });
    });

    if (outroEntry) {
      const lastPos = kfs[kfs.length - 1]?.position ?? [0, 0, 7];
      const lastTarget = kfs[kfs.length - 1]?.target ?? [0, 0, 0];
      const oSwoop = swoop(
        lastPos,
        [outroPos[0], outroPos[1], outroPos[2] + 4.95],
        lastTarget,
        outroPos,
        outroEntry.startTime,
        Math.min(3.2, outroEntry.section.duration * 0.35),
        {
          easing: 'easeInOutCubic',
          arcLift: 0.4,
          fovFrom: 42,
          fovTo: 42,
          rollToDeg: -2,
        },
      );
      kfs.push(...oSwoop.slice(1));
      kfs.push({
        time: timeline.totalDuration,
        position: [outroPos[0], outroPos[1], outroPos[2] + 4.4],
        target: outroPos,
        roll: dutchTilt(-1),
        fov: 41,
        easing: 'easeOutSine',
      });
    }

    keyframes = kfs;
  };

  const ensureLayout = (project: Project) => {
    const nextHash = JSON.stringify({
      g: project.globalParams,
      sections: project.sections.map((s) => ({
        id: s.id,
        typeId: s.typeId,
        duration: s.duration,
        params: s.params,
        slots: s.slots,
      })),
      assetIds: Object.keys(project.assets),
    });
    if (nextHash !== layoutHash) {
      layoutHash = nextHash;
      buildLayout(project);
    }
  };

  const prepareFrame = async (project: Project, timeSec: number) => {
    ensureLayout(project);
    const needed: Array<{ spec: ThreeCardSpec; tier: TextureTier }> = [];
    const pose = evaluateCameraKeyframes(keyframes, timeSec);

    for (const spec of bgSpecs) {
      const dist = Math.hypot(
        spec.position[0] - pose.position[0],
        spec.position[2] - pose.position[2],
      );
      needed.push({
        spec,
        tier: selectTierForDistance(dist, { safeMode, isHero: false }),
      });
    }

    for (const stop of heroStops) {
      needed.push({
        spec: {
          id: `hero_${stop.sectionId}`,
          assetId: stop.primaryAssetId,
          position: stop.primaryPos,
          rotation: [0, 0, 0],
          width: 3,
          height: 2,
          aspectRatio: 1.5,
        },
        tier: safeMode ? 1024 : 2048,
      });
      if (stop.pattern === 'dual-rack-focus' && stop.secondaryAssetId) {
        needed.push({
          spec: {
            id: `hero_sec_${stop.sectionId}`,
            assetId: stop.secondaryAssetId,
            position: stop.secondaryPos,
            rotation: [0, 0, 0],
            width: 3,
            height: 2,
            aspectRatio: 1.5,
          },
          tier: safeMode ? 1024 : 2048,
        });
      }
    }

    const outroSec = project.sections.find((s) => s.typeId === 'outro_title');
    const outroAsset = outroSec?.slots.heroPhoto ?? heroStops[heroStops.length - 1]?.primaryAssetId ?? '';
    if (outroAsset) {
      needed.push({
        spec: {
          id: 'outro_tall_card',
          assetId: outroAsset,
          position: outroPos,
          rotation: [0, 0, 0],
          width: 2.55,
          height: 3.55,
          aspectRatio: 0.72,
        },
        tier: safeMode ? 1024 : 2048,
      });
    }

    await texturePool.prepareTexturesForCards(project, needed);
  };

  const renderFrame = (project: Project, timeSec: number, frameCtx: FrameContext) => {
    ensureLayout(project);
    const g = project.globalParams;
    const bgColor = String(g.bgColor ?? '#090A0E');
    const leakColor = String(g.leakColor ?? '#F29938');
    const leakIntensity = Number(g.leakIntensity ?? 0.45);
    const bgDesat = clamp(Number(g.bgDesat ?? 0.9), 0, 1);
    const cornerR = clamp(Number(g.cornerRadius ?? 0.045), 0, 0.15);
    const dustDensity = clamp(Number(g.dustDensity ?? 0.65), 0, 1);
    const seed = Number(g.seed ?? 707);

    const timeline = computeTimeline(project.sections);
    const introEntry = timeline.entries.find((e) => e.section.typeId === 'title_intro');
    const outroEntry = timeline.entries.find((e) => e.section.typeId === 'outro_title');

    rig.setFromKeyframes(keyframes, timeSec);
    rig.addDrift(seed, timeSec, 0.035, 0.003);
    rig.apply(camera);

    const activeStop =
      heroStops.find((s) => timeSec >= s.startTime && timeSec <= s.endTime) ?? null;

    // Determine exact focal Z plane & hero ID so ONLY the hero card is razor-sharp & full color
    let focusZ = 1.4;
    let focusSecond = false;
    if (outroEntry && timeSec >= outroEntry.startTime) {
      focusZ = outroPos[2];
    } else if (activeStop) {
      if (activeStop.pattern === 'dual-rack-focus') {
        const localP =
          (timeSec - activeStop.startTime) /
          Math.max(0.1, activeStop.endTime - activeStop.startTime);
        focusSecond = localP > 0.52;
        focusZ = focusSecond ? activeStop.secondaryPos[2] : activeStop.primaryPos[2];
      } else {
        focusZ = activeStop.primaryPos[2];
      }
    }

    let currentlyVisible = 0;

    // Occlusion: anything between the camera and the focused point is faded out so
    // it can never cover the hero (smooth: pose is continuous so the fade is too).
    const camP = rig.position;
    const tgt = rig.target;
    const dir: Vec3 = [tgt[0] - camP[0], tgt[1] - camP[1], tgt[2] - camP[2]];
    const focusDist = Math.max(0.5, Math.hypot(dir[0], dir[1], dir[2]));
    dir[0] /= focusDist;
    dir[1] /= focusDist;
    dir[2] /= focusDist;
    const clearOf = (p: ArrayLike<number>, radius: number): number => {
      const vx = p[0]! - camP[0];
      const vy = p[1]! - camP[1];
      const vz = p[2]! - camP[2];
      const along = vx * dir[0] + vy * dir[1] + vz * dir[2];
      if (along <= 0.2 || along >= focusDist - 0.35) return 1;
      const px = vx - along * dir[0];
      const py = vy - along * dir[1];
      const pz = vz - along * dir[2];
      const d = Math.hypot(px, py, pz);
      const need = radius + 2.1 * (along / focusDist) + 0.5;
      return clamp((d - need) / 1.4, 0, 1);
    };

    // Background cards: blurred & 0.9 desaturated so the focused hero card pops cleanly
    for (const spec of bgSpecs) {
      const card = bgMeshes.get(spec.id);
      if (!card) continue;

      const dx = Math.abs(spec.position[0] - rig.target[0]);
      const isNearFrustum = dx < 16.5;
      card.mesh.visible = isNearFrustum;
      if (!isNearFrustum) continue;

      currentlyVisible += 1;
      const loaded = texturePool.getTexture(spec.assetId, safeMode ? 512 : 1024);
      if (loaded) {
        card.setTexture(loaded.texture, loaded.width, loaded.height);
      }

      const blur = Math.max(0.45, blurFor(spec.position[2], focusZ, 5.2, 0.95));
      const clear = clearOf(spec.position, Math.hypot(spec.width, spec.height) * 0.5);
      if (clear < 0.02) {
        card.mesh.visible = false;
        currentlyVisible -= 1;
        continue;
      }
      card.setStyle({
        cornerRadiusFrac: cornerR,
        borderWidthFrac: 0,
        alpha: 0.72 * clear,
        desat: bgDesat,
        blur,
        brightness: 0.58,
        tint: spec.tint ?? '#FFFFFF',
        tintStrength: spec.tintStrength ?? 0.08,
        cropScale: spec.cropScale ?? [1, 1],
        cropOffset: spec.cropOffset ?? [0, 0],
        debugDof,
      });
    }

    // Hero section cards
    for (const stop of heroStops) {
      const pCard = heroPrimaryMap.get(stop.sectionId);
      const sCard = heroSecondaryMap.get(stop.sectionId);
      const isActive = activeStop?.sectionId === stop.sectionId;

      if (pCard) {
        currentlyVisible += 1;
        const loaded = texturePool.getTexture(stop.primaryAssetId, safeMode ? 1024 : 2048);
        if (loaded) pCard.setTexture(loaded.texture, loaded.width, loaded.height);

        const pBlurred = !isActive || (stop.pattern === 'dual-rack-focus' && focusSecond);
        const pClear =
          isActive && !(stop.pattern === 'dual-rack-focus' && focusSecond)
            ? 1
            : clearOf(stop.primaryPos, 2.4);
        pCard.mesh.visible = pClear > 0.02;
        pCard.setStyle({
          cornerRadiusFrac: cornerR,
          borderWidthFrac: 0,
          alpha: pClear,
          desat: pBlurred ? bgDesat * 0.85 : 0,
          blur: pBlurred ? 0.62 : 0,
          brightness: pBlurred ? 0.72 : 1.04,
          debugDof,
        });
      }

      if (sCard) {
        currentlyVisible += 1;
        const loaded = texturePool.getTexture(stop.secondaryAssetId, safeMode ? 1024 : 2048);
        if (loaded) sCard.setTexture(loaded.texture, loaded.width, loaded.height);

        const sBlurred = !isActive || !focusSecond;
        const sClear = isActive && focusSecond ? 1 : clearOf(stop.secondaryPos, 2.0);
        sCard.mesh.visible = sClear > 0.02;
        sCard.setStyle({
          cornerRadiusFrac: cornerR,
          borderWidthFrac: 0,
          alpha: sClear,
          desat: sBlurred ? bgDesat * 0.85 : 0,
          blur: sBlurred ? 0.68 : 0,
          brightness: sBlurred ? 0.7 : 1.04,
          debugDof,
        });
      }
    }

    // Foreground blurred edge wipers during swoop transitions
    let wiperAlpha = 0;
    if (activeStop) {
      const localU =
        (timeSec - activeStop.startTime) /
        Math.max(0.1, activeStop.endTime - activeStop.startTime);
      if (localU < 0.36) {
        const wU = localU / 0.36;
        wiperAlpha = Math.sin(wU * Math.PI) * 0.3;
        const sideSign = activeStop.swoopDirection === 'right-to-left' ? -1 : 1;
        wiperCardLeft.mesh.visible = true;
        wiperCardLeft.mesh.position.set(
          rig.position[0] + sideSign * lerp(5.2, -5.2, wU),
          rig.position[1] - 0.95,
          rig.position[2] - 2.35,
        );
        wiperCardLeft.mesh.rotation.set(0, 0, dutchTilt(7 * sideSign));
        const loadedWiper = texturePool.getTexture(
          activeStop.secondaryAssetId || activeStop.primaryAssetId,
          512,
        );
        if (loadedWiper) {
          wiperCardLeft.setTexture(loadedWiper.texture, loadedWiper.width, loadedWiper.height);
        }
        wiperCardLeft.setStyle({
          cornerRadiusFrac: cornerR,
          desat: bgDesat,
          blur: 0.92,
          brightness: 0.45,
          alpha: wiperAlpha,
          debugDof,
        });
        currentlyVisible += 1;
      } else {
        wiperCardLeft.mesh.visible = false;
      }
    } else {
      wiperCardLeft.mesh.visible = false;
    }

    // Outro tall tilted portrait card & fade to black
    let fadeOutMul = 1;
    const inOutro = Boolean(outroEntry && timeSec >= outroEntry.startTime);
    const outroSec = outroEntry?.section;
    const outroAsset = outroSec?.slots.heroPhoto ?? heroStops[heroStops.length - 1]?.primaryAssetId ?? '';
    const loadedOutro = outroAsset
      ? texturePool.getTexture(outroAsset, safeMode ? 1024 : 2048)
      : null;
    if (loadedOutro) {
      outroCard.setTexture(loadedOutro.texture, loadedOutro.width, loadedOutro.height);
    }
    outroCard.setStyle({
      cornerRadiusFrac: cornerR,
      desat: inOutro ? 0 : bgDesat,
      blur: inOutro ? 0 : 0.7,
      brightness: inOutro ? 1.02 : 0.65,
      alpha: 1,
      debugDof,
    });
    currentlyVisible += 1;

    // Typography overlays: Intro ("PHOTO SLIDESHOW" -> "THIS IS YOUR STORY"), Captions, Outro ("THANKS FOR WATCHING!")
    let showCaption = false;
    if (introEntry && timeSec < introEntry.endTime) {
      const ip = introEntry.section.params;
      const localT = timeSec - introEntry.startTime;
      const mid = introEntry.section.duration * 0.5;
      const isFirst = localT < mid;
      const subU = isFirst
        ? clamp(localT / Math.max(0.5, mid), 0, 1)
        : clamp((localT - mid) / Math.max(0.5, introEntry.section.duration - mid), 0, 1);
      const alpha = Math.sin(subU * Math.PI);

      mainTextOverlay.setRect(0.1, 0.4, 0.8, 0.2);
      mainTextOverlay.updateText({
        text: String(isFirst ? (ip.title1 ?? 'PHOTO SLIDESHOW') : (ip.title2 ?? 'THIS IS YOUR STORY')),
        fontFamily: String(ip.fontFamily ?? 'Barlow Condensed'),
        fontWeight: '600',
        color: '#FFFFFF',
        letterSpacingEm: Number(ip.letterSpacingEm ?? 0.2),
        uppercase: true,
        maxLines: 1,
        shadowColor: 'rgba(0,0,0,0.75)',
        shadowBlur: 18,
      });
      mainTextOverlay.setAlpha(alpha);
    } else if (inOutro && outroEntry) {
      const op = outroEntry.section.params;
      const localT = timeSec - outroEntry.startTime;
      const dur = outroEntry.section.duration;
      const fadeDur = Number(op.fadeOutDuration ?? 3.5);
      const fadeStart = Math.max(0.5, dur - fadeDur);
      if (localT > fadeStart) {
        fadeOutMul = 1 - applyEasing(clamp((localT - fadeStart) / fadeDur, 0, 1), 'easeInOutSine');
      }

      const textIn = applyEasing(clamp((localT - 0.6) / 1.1, 0, 1), 'easeOutCubic');
      mainTextOverlay.setRect(0.12, 0.42, 0.76, 0.18);
      mainTextOverlay.updateText({
        text: String(op.outroTitle ?? 'THANKS FOR WATCHING!'),
        fontFamily: String(op.fontFamily ?? 'Barlow Condensed'),
        fontWeight: '600',
        color: '#FFFFFF',
        letterSpacingEm: 0.2,
        uppercase: true,
        maxLines: 2,
        shadowColor: 'rgba(0,0,0,0.85)',
        shadowBlur: 24,
      });
      mainTextOverlay.setAlpha(textIn * fadeOutMul);
    } else if (activeStop?.caption) {
      showCaption = true;
      mainTextOverlay.setAlpha(0);
      captionOverlay.setRect(0.18, 0.84, 0.64, 0.08);
      captionOverlay.updateText({
        text: activeStop.caption,
        fontFamily: 'Barlow Condensed',
        fontWeight: '500',
        color: '#F8FAFC',
        letterSpacingEm: 0.16,
        uppercase: true,
        maxLines: 1,
        shadowColor: 'rgba(0,0,0,0.85)',
        shadowBlur: 12,
      });
      captionOverlay.setAlpha(0.92);
    } else {
      mainTextOverlay.setAlpha(0);
    }

    if (!showCaption) {
      captionOverlay.setAlpha(0);
    }

    const leakActive = inOutro || !activeStop || activeStop.leak;
    backdrop.update({
      innerColor: '#171923',
      outerColor: bgColor,
      timeSec,
      seed,
      hazeStrength: 0.24,
    });
    lightLeak.update({
      color: leakColor,
      secondaryColor: '#FFE0A3',
      intensity: (leakActive ? leakIntensity : 0) * fadeOutMul,
      timeSec,
      seed,
      edgeBias: inOutro ? 0.25 : 0,
    });
    dust.update(timeSec, frameCtx.height || height, dustDensity * 0.65 * fadeOutMul);
    vignette.update({
      color: '#030407',
      strength: clamp(0.64 + (1 - fadeOutMul) * 0.36, 0, 1),
      innerRadius: 0.34,
      outerRadius: 0.94,
    });

    visibleCount = Math.min(currentlyVisible, 60);
  };

  return {
    async init() {},
    prepareFrame,
    renderFrame,
    getStats(): ThreeRuntimeStats {
      const texStats = texturePool.getStats();
      return {
        visibleCards: visibleCount,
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
      for (const card of bgMeshes.values()) {
        wallGroup.remove(card.mesh);
        card.dispose();
      }
      bgMeshes.clear();
      for (const card of heroPrimaryMap.values()) {
        scene.remove(card.mesh);
        card.dispose();
      }
      for (const card of heroSecondaryMap.values()) {
        scene.remove(card.mesh);
        card.dispose();
      }
      heroPrimaryMap.clear();
      heroSecondaryMap.clear();
      wiperCardLeft.dispose();
      wiperCardRight.dispose();
      outroCard.dispose();
      backdrop.dispose();
      dust.dispose();
      lightLeak.dispose();
      vignette.dispose();
      mainTextOverlay.dispose();
      captionOverlay.dispose();
      texturePool.dispose();
    },
  };
}
