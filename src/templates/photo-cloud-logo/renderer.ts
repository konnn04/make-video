import * as THREE from 'three';
import type { ThreeRendererBridge } from '@/engine/three/ThreeBackend';
import { CameraRig, evaluateCameraKeyframes } from '@/engine/three/camera/CameraRig';
import { blurFor, getSharedUnitPlaneGeometry, PhotoCard } from '@/engine/three/cards/PhotoCard';
import { scatterCloud } from '@/engine/three/layout/scatterCloud';
import { AnamorphicFlareOverlay } from '@/engine/three/overlays/AnamorphicFlare';
import { DustOverlay } from '@/engine/three/overlays/Dust';
import { SmokeBackdrop } from '@/engine/three/overlays/SmokeBackdrop';
import {
  createLogoRingCanvasTexture,
  ScreenTextOverlay,
} from '@/engine/three/overlays/TextOverlayQuad';
import { VignetteOverlay } from '@/engine/three/overlays/Vignette';
import {
  computeVisibilityPlan,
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
import { clamp, createSeededRng, lerp } from '@/lib/math';

const MAX_VISIBLE_CARDS = 60;
const TUNNEL_Z_START = 16;
const TUNNEL_Z_END = -26;

export async function createPhotoCloudThreeRenderer(
  ctx: ThreeRendererContext,
): Promise<ThreeRendererBridge> {
  const { host, height } = ctx;
  const { scene, camera, renderer } = host;

  const texturePool = new ThreeTexturePool(renderer);
  const rig = new CameraRig();

  const backdrop = new SmokeBackdrop('#252A32', '#0B0C0E', 0.42);
  const flare = new AnamorphicFlareOverlay('#4D7EC7', 0.85);
  const dust = new DustOverlay({ count: 36, seed: 404, bounds: [18, 10, 44], zCenter: -6, color: '#9FC2F5', opacity: 0.4 });
  const vignette = new VignetteOverlay('#0B0C0E', 0.68, 0.34, 0.94);

  const heroTitleOverlay = new ScreenTextOverlay(1024, 220, 960);
  const outroTitleOverlay = new ScreenTextOverlay(1024, 200, 965);
  const outroTagOverlay = new ScreenTextOverlay(1024, 140, 966);

  const logoRingAsset = createLogoRingCanvasTexture(512, Math.PI * 0.58);
  const logoRingMat = new THREE.MeshBasicMaterial({
    map: logoRingAsset.texture,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    side: THREE.DoubleSide,
  });
  const logoRingMesh = new THREE.Mesh(getSharedUnitPlaneGeometry(), logoRingMat);
  logoRingMesh.visible = false;
  logoRingMesh.renderOrder = 910;

  const outroEmblemCard = new PhotoCard(1);
  outroEmblemCard.mesh.visible = false;
  outroEmblemCard.mesh.renderOrder = 905;

  scene.add(backdrop.mesh);
  scene.add(dust.points);
  scene.add(flare.mesh);
  scene.add(vignette.mesh);
  scene.add(outroEmblemCard.mesh);
  scene.add(logoRingMesh);
  scene.add(heroTitleOverlay.mesh);
  scene.add(outroTitleOverlay.mesh);
  scene.add(outroTagOverlay.mesh);

  const cardGroup = new THREE.Group();
  scene.add(cardGroup);

  const cardMeshes = new Map<string, PhotoCard>();
  let cardSpecs: ThreeCardSpec[] = [];
  let keyframes: CameraKeyframe[] = [];
  let layoutHash = '';
  let debugDof = false;
  let safeMode = false;
  let visibleCount = 0;

  const buildLayout = (project: Project) => {
    const g = project.globalParams;
    const seed = Number(g.seed ?? 404);
    const requestedCount = clamp(Number(g.photoCount ?? 24), 8, 120);
    const flySection = project.sections.find((s) => s.typeId === 'cloud_flythrough');
    const outroSection = project.sections.find((s) => s.typeId === 'logo_flip_outro');
    const rawList = flySection?.mediaLists?.photos ?? [];
    const availableImgs = Object.values(project.assets)
      .filter((a) => a.kind === 'image')
      .map((a) => a.id);
    const sourcePool = rawList.length > 0 ? rawList : availableImgs;
    const finalAssetId =
      flySection?.slots.finalPhoto ??
      outroSection?.slots.logoImage ??
      sourcePool[sourcePool.length - 1] ??
      '';

    // Shuffle repeats deterministically when source photos < 40 so tunnel stays full
    const rng = createSeededRng(seed);
    const tunnelAssets: string[] = [];
    if (sourcePool.length > 0) {
      for (let i = 0; i < requestedCount; i += 1) {
        if (i < sourcePool.length) {
          tunnelAssets.push(sourcePool[i]!);
        } else {
          tunnelAssets.push(sourcePool[Math.floor(rng() * sourcePool.length)]!);
        }
      }
    }

    const scatterInputs = tunnelAssets.map((assetId, idx) => {
      const meta = project.assets[assetId];
      const aspectRatio = meta ? meta.width / Math.max(1, meta.height) : 1.5;
      return {
        id: `cloud_card_${idx}`,
        assetId,
        aspectRatio,
      };
    });

    if (finalAssetId) {
      const finalMeta = project.assets[finalAssetId];
      scatterInputs.push({
        id: 'cloud_final_card',
        assetId: finalAssetId,
        aspectRatio: finalMeta ? finalMeta.width / Math.max(1, finalMeta.height) : 1.0,
      });
    }

    const timeline = computeTimeline(project.sections);
    const flyEntry = timeline.entries.find((e) => e.section.typeId === 'cloud_flythrough');
    const outroEntry = timeline.entries.find((e) => e.section.typeId === 'logo_flip_outro');
    const flyStart = flyEntry?.startTime ?? 0;
    const flyDur = flyEntry?.section.duration ?? 10;
    const finalArriveTime = outroEntry?.startTime ?? flyStart + flyDur;

    // Height at Z = TUNNEL_Z_END chosen so final card sits at ~32% of frame height (18% width)
    const rawSpecs = scatterCloud(scatterInputs, {
      seed,
      zStart: TUNNEL_Z_END,
      zEnd: TUNNEL_Z_START,
      tunnelRadiusX: 7.4,
      tunnelRadiusY: 4.3,
      innerClearRadius: 1.55,
      cardBaseHeight: 1.75,
      finalCardId: 'cloud_final_card',
    });

    // Assign deterministic visibility windows so peak simultaneous cards stay <= MAX_VISIBLE_CARDS
    cardSpecs = rawSpecs.map((spec, idx) => {
      if (spec.id === 'cloud_final_card') {
        return {
          ...spec,
          startTime: Math.max(0, flyStart + flyDur * 0.55),
          endTime: finalArriveTime + 1.4,
        };
      }
      const normZ = clamp((TUNNEL_Z_START - spec.position[2]) / (TUNNEL_Z_START - TUNNEL_Z_END), 0, 1);
      const passTime = lerp(0, finalArriveTime, normZ);
      const windowHalf = clamp(4.2 + (idx % 3) * 0.6, 3.2, 6.5);
      return {
        ...spec,
        startTime: Math.max(-1, passTime - windowHalf),
        endTime: Math.min(timeline.totalDuration + 1, passTime + windowHalf * 0.7),
      };
    });

    // Rebuild meshes cleanly
    for (const old of cardMeshes.values()) {
      cardGroup.remove(old.mesh);
      old.dispose();
    }
    cardMeshes.clear();

    for (const spec of cardSpecs) {
      const card = new PhotoCard(spec.aspectRatio);
      card.setDimensions(spec.width, spec.height);
      card.mesh.position.set(spec.position[0], spec.position[1], spec.position[2]);
      card.mesh.rotation.set(spec.rotation[0], spec.rotation[1], spec.rotation[2]);
      card.mesh.visible = false;
      cardGroup.add(card.mesh);
      cardMeshes.set(spec.id, card);
    }

    // Build continuous backward dolly keyframes from front of tunnel to final converged card
    keyframes = [
      { time: 0, position: [0, 0.12, 24], target: [0, 0, 8], roll: 0, fov: 46 },
      {
        time: flyStart + flyDur * 0.45,
        position: [0.3, -0.06, 6.5],
        target: [0, 0, -10],
        roll: 0.015,
        fov: 44,
        easing: 'linear',
      },
      {
        time: flyStart + flyDur * 0.82,
        position: [-0.15, 0.04, -13.5],
        target: [0, 0, TUNNEL_Z_END],
        roll: -0.01,
        fov: 42,
        easing: 'easeInOutSine',
      },
      {
        time: finalArriveTime,
        position: [0, 0, TUNNEL_Z_END + 6.9],
        target: [0, 0, TUNNEL_Z_END],
        roll: 0,
        fov: 40,
        easing: 'easeOutCubic',
      },
      {
        time: timeline.totalDuration,
        position: [0, 0, TUNNEL_Z_END + 7.2],
        target: [0, 0, TUNNEL_Z_END],
        roll: 0,
        fov: 40,
        easing: 'easeInOutSine',
      },
    ];
  };

  const ensureLayout = (project: Project) => {
    const flySection = project.sections.find((s) => s.typeId === 'cloud_flythrough');
    const outroSection = project.sections.find((s) => s.typeId === 'logo_flip_outro');
    const nextHash = JSON.stringify({
      g: project.globalParams,
      flyPhotos: flySection?.mediaLists?.photos ?? [],
      finalPhoto: flySection?.slots.finalPhoto ?? null,
      logoImage: outroSection?.slots.logoImage ?? null,
      durations: project.sections.map((s) => [s.typeId, s.duration]),
      assetIds: Object.keys(project.assets),
    });
    if (nextHash !== layoutHash) {
      layoutHash = nextHash;
      buildLayout(project);
    }
  };

  const prepareFrame = async (project: Project, timeSec: number, _frameCtx: FrameContext) => {
    ensureLayout(project);
    const activeIds = computeVisibilityPlan(cardSpecs, timeSec, 1.5, MAX_VISIBLE_CARDS);
    const pose = evaluateCameraKeyframes(keyframes, timeSec);
    const focusZ = pose.position[2] - 7.0;

    const needed: Array<{ spec: ThreeCardSpec; tier: TextureTier }> = [];
    for (const spec of cardSpecs) {
      if (!activeIds.has(spec.id)) continue;
      const dist = Math.abs(spec.position[2] - focusZ);
      const tier = selectTierForDistance(dist, {
        safeMode,
        isHero: spec.id === 'cloud_final_card',
      });
      needed.push({ spec, tier });
    }

    const outroSec = project.sections.find((s) => s.typeId === 'logo_flip_outro');
    const flySec = project.sections.find((s) => s.typeId === 'cloud_flythrough');
    const logoAssetId = outroSec?.slots.logoImage ?? flySec?.slots.finalPhoto;
    if (logoAssetId && project.assets[logoAssetId]) {
      needed.push({
        spec: {
          id: 'outro_emblem',
          assetId: logoAssetId,
          position: [0, 0, 0],
          rotation: [0, 0, 0],
          width: 1,
          height: 1,
          aspectRatio: 1,
        },
        tier: safeMode ? 1024 : 2048,
      });
    }

    await texturePool.prepareTexturesForCards(project, needed);
  };

  const renderFrame = (project: Project, timeSec: number, frameCtx: FrameContext) => {
    ensureLayout(project);

    const g = project.globalParams;
    const bgInner = String(g.bgInnerColor ?? '#252A32');
    const bgOuter = String(g.bgOuterColor ?? '#0B0C0E');
    const flareColor = String(g.flareColor ?? '#4D7EC7');
    const flareBase = Number(g.flareIntensity ?? 0.85);
    const dofStrength = clamp(Number(g.dofStrength ?? 0.75), 0, 1);
    const seed = Number(g.seed ?? 404);

    const activeSlice = frameCtx.activeSlices[0];
    const timeline = computeTimeline(project.sections);
    const heroEntry = timeline.entries.find((e) => e.section.typeId === 'hero_fade_in');
    const flyEntry = timeline.entries.find((e) => e.section.typeId === 'cloud_flythrough');
    const outroEntry = timeline.entries.find((e) => e.section.typeId === 'logo_flip_outro');

    const fadeInMul = heroEntry
      ? applyEasing(clamp((timeSec - heroEntry.startTime) / Math.max(0.5, heroEntry.section.duration * 0.75), 0, 1), 'easeOutCubic')
      : 1;

    rig.setFromKeyframes(keyframes, timeSec);
    rig.addDrift(seed, timeSec, 0.045, 0.004);
    rig.apply(camera);

    const focusZ = rig.position[2] - 7.0;
    const borderW = Number(flyEntry?.section.params.borderWidth ?? 0.024);

    const activeIds = computeVisibilityPlan(cardSpecs, timeSec, 0, MAX_VISIBLE_CARDS);
    const outroStart = outroEntry?.startTime ?? timeline.totalDuration;
    const outroLocal = Math.max(0, timeSec - outroStart);
    const inOutro = Boolean(outroEntry && timeSec >= outroStart);
    const outroDur = outroEntry?.section.duration ?? 6.5;
    const outroProg = inOutro ? clamp(outroLocal / Math.max(0.1, outroDur), 0, 1) : 0;

    let currentlyVisible = 0;
    for (const spec of cardSpecs) {
      const card = cardMeshes.get(spec.id);
      if (!card) continue;

      const isFinal = spec.id === 'cloud_final_card';
      const isVisible = activeIds.has(spec.id) && (!inOutro || (isFinal && outroProg < 0.22));
      card.mesh.visible = isVisible;
      if (!isVisible) continue;

      currentlyVisible += 1;
      const dist = Math.abs(spec.position[2] - focusZ);
      const tier = selectTierForDistance(dist, { safeMode, isHero: isFinal });
      const loaded = texturePool.getTexture(spec.assetId, tier);
      if (loaded) {
        card.setTexture(loaded.texture, loaded.width, loaded.height);
      }

      const blur = isFinal
        ? 0
        : blurFor(spec.position[2], focusZ, 9.5, 0.85 * dofStrength);
      const cardFade = isFinal && inOutro ? 1 - clamp(outroProg / 0.22, 0, 1) : fadeInMul;

      card.setStyle({
        cornerRadiusFrac: 0.015,
        borderWidthFrac: borderW,
        borderColor: '#FFFFFF',
        alpha: cardFade,
        desat: isFinal ? 0 : blur * 0.25,
        blur,
        brightness: 0.96,
        debugDof,
      });
    }

    // Outro 3D flip into circular logo + animated white arcs + brand name
    if (inOutro && outroEntry) {
      const p = outroEntry.section.params;
      const flipProgress = applyEasing(clamp(outroProg / 0.35, 0, 1), 'easeInOutCubic');
      const flipAxis = String(p.logoFlipAxis ?? 'Y');
      const ringColor = String(p.ringColor ?? '#FFFFFF');
      const flySec = flyEntry?.section;
      const logoAssetId = outroEntry.section.slots.logoImage ?? flySec?.slots.finalPhoto ?? '';
      const loadedLogo = logoAssetId
        ? texturePool.getTexture(logoAssetId, safeMode ? 1024 : 2048)
        : null;

      outroEmblemCard.mesh.visible = true;
      currentlyVisible += 1;
      const emblemZ = TUNNEL_Z_END + 0.05;
      const emblemScale = 2.15;
      outroEmblemCard.setDimensions(emblemScale, emblemScale);
      outroEmblemCard.mesh.position.set(0, 0.22, emblemZ);
      outroEmblemCard.mesh.rotation.set(
        flipAxis === 'X' ? Math.PI * (1 - flipProgress) : 0,
        flipAxis === 'Y' ? Math.PI * (1 - flipProgress) : 0,
        0,
      );
      if (loadedLogo) {
        outroEmblemCard.setTexture(loadedLogo.texture, loadedLogo.width, loadedLogo.height);
      }
      outroEmblemCard.setStyle({
        cornerRadiusFrac: lerp(0.04, 0.5, flipProgress),
        borderWidthFrac: 0.028,
        borderColor: ringColor,
        alpha: clamp(outroProg / 0.14, 0, 1),
        blur: 0,
        debugDof,
      });

      const arcProg = applyEasing(clamp((outroProg - 0.18) / 0.45, 0, 1), 'easeOutCubic');
      logoRingAsset.redraw(arcProg, ringColor);
      logoRingMesh.visible = arcProg > 0.01;
      logoRingMesh.position.set(0, 0.22, emblemZ + 0.02);
      logoRingMesh.scale.set(emblemScale * 1.24, emblemScale * 1.24, 1);

      const textAlpha = applyEasing(clamp((outroProg - 0.3) / 0.28, 0, 1), 'easeOutCubic');
      outroTitleOverlay.setRect(0.15, 0.67, 0.7, 0.12);
      outroTitleOverlay.updateText({
        text: String(p.companyName ?? 'STUDIO HORIZON'),
        fontFamily: String(p.fontFamily ?? 'Barlow Condensed'),
        fontWeight: '600',
        color: '#FFFFFF',
        letterSpacingEm: 0.22,
        uppercase: true,
        maxLines: 1,
      });
      outroTitleOverlay.setAlpha(textAlpha);

      outroTagOverlay.setRect(0.2, 0.79, 0.6, 0.07);
      outroTagOverlay.updateText({
        text: String(p.tagline ?? 'CRAFTED IN MOTION'),
        fontFamily: String(p.fontFamily ?? 'Barlow Condensed'),
        fontWeight: '400',
        color: '#CBD5E1',
        letterSpacingEm: 0.24,
        uppercase: true,
        maxLines: 1,
      });
      outroTagOverlay.setAlpha(textAlpha * 0.9);
    } else {
      outroEmblemCard.mesh.visible = false;
      logoRingMesh.visible = false;
      outroTitleOverlay.setAlpha(0);
      outroTagOverlay.setAlpha(0);
    }

    // Optional hero intro headline
    const heroHeadline = String(heroEntry?.section.params.headline ?? '').trim();
    if (heroEntry && heroHeadline && activeSlice?.section.typeId === 'hero_fade_in') {
      const hProg = activeSlice.localProgress;
      const hAlpha = Math.sin(clamp(hProg, 0, 1) * Math.PI);
      heroTitleOverlay.setRect(0.15, 0.42, 0.7, 0.16);
      heroTitleOverlay.updateText({
        text: heroHeadline,
        fontFamily: 'Barlow Condensed',
        fontWeight: '600',
        color: '#FFFFFF',
        letterSpacingEm: 0.22,
        uppercase: true,
        maxLines: 2,
      });
      heroTitleOverlay.setAlpha(hAlpha);
    } else {
      heroTitleOverlay.setAlpha(0);
    }

    backdrop.update({
      innerColor: bgInner,
      outerColor: bgOuter,
      timeSec,
      seed,
      hazeStrength: 0.42,
    });
    const flareBoost =
      activeSlice?.section.typeId === 'hero_fade_in'
        ? Number(activeSlice.section.params.flareBoost ?? 1.1)
        : 1.0;
    flare.update({
      color: flareColor,
      intensity: flareBase * flareBoost,
      yNorm: 0.5 + Math.sin(timeSec * 0.35) * 0.04,
      xNorm: 0.5 + Math.cos(timeSec * 0.28) * 0.12,
      opacity: inOutro ? 1 - clamp(outroProg * 1.4, 0, 0.72) : fadeInMul,
      timeSec,
    });
    dust.update(timeSec, frameCtx.height || height, inOutro ? 0.22 : 0.42 * fadeInMul);
    vignette.update({
      color: bgOuter,
      strength: inOutro ? 0.84 : 0.65,
    });

    visibleCount = currentlyVisible;
  };

  return {
    async init() {
      // Scene builds deterministically on first prepareFrame/renderFrame
    },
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
      for (const card of cardMeshes.values()) {
        cardGroup.remove(card.mesh);
        card.dispose();
      }
      cardMeshes.clear();
      backdrop.dispose();
      flare.dispose();
      dust.dispose();
      vignette.dispose();
      heroTitleOverlay.dispose();
      outroTitleOverlay.dispose();
      outroTagOverlay.dispose();
      outroEmblemCard.dispose();
      logoRingAsset.texture.dispose();
      logoRingMat.dispose();
      texturePool.dispose();
    },
  };
}
