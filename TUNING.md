# TUNING.md — Tunable Visual & Performance Constants

Every heuristic/aesthetic constant (blur radii, glitch displacements, easing curves, transition durations, 3D FOV/DOF ranges, and VRAM thresholds) is cataloged below with its exact file path and line number so you can fine-tune the look without hunting through shaders.

---

## 1. Engine FX Toolkit (`src/engine/fx/*`)

| Parameter | Default / Value | File & Line | Notes |
| --- | --- | --- | --- |
| `FIXED_FX_CLOCK_HZ` | `30` Hz | `src/engine/fx/fxCommon.ts:9` | Master internal stepped clock so 30 fps & 60 fps exports step identically |
| `sliceDisplace` default `count` / `stepHz` / `maxOffsetPct` | `7` slices · `15` Hz · `0.08` (8%) | `src/engine/fx/sliceDisplace.ts:116-120` | Bottom-third mask spans `y: 0.68..1.0` (`line 125`) |
| `rgbSplit` green-yellow & crimson-cyan channel mix | `0.45` blend weights | `src/engine/fx/rgbSplit.ts:57-64` | Container filter padding expands by `effectiveAmountPx + 4` (`line 119`) |
| `radialZoomBlur` UV pull multiplier & tap counts | `2.2x` (`max 0.65`) · `12` preview / `8` degraded / `32` export taps | `src/engine/fx/radialZoomBlur.ts:76-79` | Triangular radial falloff `1.0 - frac * 0.55` (`line 56`) |
| `directionalBlur` tap counts & triangular weight | `12` preview / `8` degraded / `32` export taps | `src/engine/fx/directionalBlur.ts:54,80` | Scaled proportionally by `frameHeight / 1080` |
| `duotone` / `tintMultiply` default contrast | `1.08` (`1.12` in `tintMultiply`) | `src/engine/fx/duotone.ts:74,89` | Smoothstep luma curve `0.04..0.96` (`line 48`) |
| `vignetteGrain` smoothstep radii & grain amplitude | `smoothstep(0.30, 0.88, dist)` · `0.22` grain scale | `src/engine/fx/vignetteGrain.ts:52,59` | Grain grid normalized to `640x360` virtual cells (`line 57`) |
| `blockGlitch` block dimensions & 1080p horizontal shift | Width `15–40%`, Height `3–12%`, Shift `20–60 px` @ 1080p | `src/engine/fx/blockGlitch.ts:144-150` | Default `15` Hz (2-frame bursts on 30 Hz clock, `line 120`) |

---

## 2. Two-Scene Transitions (`src/engine/transitions/*`)

| Transition / Constant | Default / Value | File & Line | Notes |
| --- | --- | --- | --- |
| `sliceCutVertical` / `sliceCutHorizontal` duration & easing | `0.22s` (~6–7 frames @ 30 Hz) · `easeOutCubic` | `src/engine/transitions/transitionSchemas.ts:148` | Slice displacement amplitude `0.34` (`TwoSceneTransitionFilter.ts:119`) |
| `blockGlitchCut` duration & grid | `0.24s` · `6 x 11` block grid | `src/engine/transitions/transitionSchemas.ts:150`, `TwoSceneTransitionFilter.ts:130` | Midpoint flash threshold `env > 0.72` (`line 145`) |
| `flashCut` duration & apex curve | `0.14s` (~4 frames @ 30 Hz) · `pow(sin(p*PI), 1.35)` | `src/engine/transitions/transitionSchemas.ts:153`, `TwoSceneTransitionFilter.ts:212` | Uses theme accent color on `urban-opener` |
| `zoomPunch` scales & radial blur | Outgoing `1.0 -> 1.35`, Incoming `1.10 -> 1.0`, blur `0.22` | `src/engine/transitions/TwoSceneTransitionFilter.ts:106-109` | Default `0.26s` `easeInOutExpo` (`transitionSchemas.ts:155`) |
| `blockWipeUp` column count & stagger | `8` columns · `0.34` max stagger | `src/engine/transitions/TwoSceneTransitionFilter.ts:153-155` | Default `0.34s` `easeInOutCubic` (`transitionSchemas.ts:157`) |
| `spinZoomWhip` angle, scales & rotational blur | `+-45°` (`0.7854 rad`), A `1.0 -> 1.4`, B `1.32 -> 1.0`, arc `0.34 rad` | `src/engine/transitions/TwoSceneTransitionFilter.ts:167-174` | Default `0.38s` `easeInOutExpo` (`transitionSchemas.ts:159`) |
| `mirrorWhipVertical` / `mirrorWhipDiagonal` blur | `40 px` @ 1080p (`40 / 1080` UV) · `1.15` travel | `src/engine/transitions/TwoSceneTransitionFilter.ts:183-189,296` | Diagonal axis `normalize(vec2(1.0, 0.72))` (`line 182`) |
| `radialTileSpin` 3x3 shrink & settle | Outgoing scale `1.0 -> 0.3333` (`3x3` mirror), rot `45°`; B `1.42 -> 1.0` | `src/engine/transitions/TwoSceneTransitionFilter.ts:198-205` | Default `0.48s` `easeInOutCubic` (`transitionSchemas.ts:163`) |

---

## 3. Template `urban-opener` (`src/templates/urban-opener/*`)

| Section / Feature | Guessed / Tuned Values | File & Line |
| --- | --- | --- |
| Theme presets (`street-yellow` / `hiphop-crimson`) | `128 BPM` (`#F7E800`, vignette `0.22`) vs `96 BPM` (`#D90B31`, cyan `#00E5FF`, vignette `0.42`) | `src/templates/urban-opener/themes.ts:34-70` |
| Section hold rescaling clamp | Entry & exit clamped to `<= 45%` of total section duration on micro-edits | `src/templates/urban-opener/sectionAnimator.ts:29-30` |
| `intro_zoom_title` | Hold `0.7s`, title scale `1.0 -> 6.5` (`easeInExpo`), opacity `1.0 -> 0.35`, footage zoom `1.0 -> 1.35`, radial blur `0 -> 32 px` | `src/templates/urban-opener/renderer.ts:348-381` |
| `giant_marquee` | Sweep `x: 70% -> 30%` (or `30% -> 70%`), scale `1.04 -> 0.98`, end slice burst `0.26s` (`maxOffsetPct: 0.09`) | `src/templates/urban-opener/renderer.ts:401-452` |
| `stacked_title` | `secondMedia` swap at `55%` (`+-0.14s` vertical slice burst), mask slide-up `6% h` in `0.25s` `easeOutExpo`, `0.3s` ghost jitter `+-10 px`, `4 px` RGB split | `src/templates/urban-opener/renderer.ts:457-534` |
| `center_title` | Pop scale `1.25 -> 1.0` (`0.2s`), `22 px` entry directional blur, lower-30% slice displace (`0.6s`), spin-out `-45°` & `1.45x` in last `0.5s` | `src/templates/urban-opener/renderer.ts:569-672` |
| `tracking_title` | Expand: `0.20 -> 1.80 em` in `0.38s` `easeOutExpo` + `0.5s` green/yellow RGB glitch (`10 px`); Compress: `2.0 -> 0.05 em` in `0.8s` `easeOutCubic` + accent bar at `0.48s` | `src/templates/urban-opener/renderer.ts:682-798` |
| `matte_box_title` | Box wipe `0.28s` `easeOutExpo`, per-char stagger `0.05s` + scramble `0.14s` | `src/templates/urban-opener/renderer.ts:815-836` |
| `duotone_title` | `tintMultiply` strength `0.78`, scale `1.15 -> 1.0` (`0.25s`), shear `-10°`, tracking `30%`, `5` stripes at `20°` | `src/templates/urban-opener/renderer.ts:930-965` |
| `glitch_interlude` | `blockGlitch` `15 Hz` (2-frame bursts), `6` blocks, flash chance `0.28`, `6 px` RGB split, punch `1.0 -> 1.10` | `src/templates/urban-opener/renderer.ts:992-1013` |
| `outro_triptych` | `0.9s` darkened pre-cut, `0.5s` pullback `140% -> 100%` (`easeOutExpo`), panels `0–14% / 18–82% / 86–100%` inside `18–82%` letterbox dimmed `60%`, logo `1.3 -> 1.0` with `12 -> 0 px` RGB split (`0.4s`) | `src/templates/urban-opener/renderer.ts:1019-1085` |
| `outro_logo_wash` | Lead word scales `1.0 -> 2.35` out at `~1.0s`, radial crimson grunge wash fills in `0.4s`, logo `0.85 -> 1.0` over `0.55s` | `src/templates/urban-opener/renderer.ts:1108-1154` |

---

## 4. Three.js 3D Engine & 3D Templates (`src/engine/three/*`, `src/templates/*`)

| Component / Template | Guessed / Tuned Values | File & Line |
| --- | --- | --- |
| `PhotoCard` DOF curve & 9-tap mipmap LOD blur | Hermite smoothstep `u^2*(3 - 2u)` in `blurFor()`, max LOD `5.5` + 9-tap ring | `src/engine/three/cards/PhotoCard.ts:21-35,88-118` |
| `ThreeTexturePool` VRAM budget & distance tiers | `1.0 GB` default budget, tier `2048` (`< 2.2` units), `1024` (`< 8.5` units), `512` (`>= 8.5` units), cap `60` visible cards | `src/engine/three/textures/TexturePool.ts:7,24,39-49` |
| `photo-cloud-logo` tunnel & FOV | `MAX_VISIBLE_CARDS = 60`, tunnel Z `16 -> -26`, default `fov: 35°`, convergence box `~18% x 32%`, logo flip `1.0s` `easeOutBack` | `src/templates/photo-cloud-logo/renderer.ts:30-32,195-228` |
| `mosaic-wall` drop & donut ring | `10 x 10` grid, `dropCadence: 1.0s`, drop Z `-14 -> 0` (FOV-matched scene units), ring outer `84%` / inner `44%` height, pullback `145% -> 100%` in `3.3s` | `src/templates/mosaic-wall/schemas.ts:8-65`, `src/templates/mosaic-wall/renderer.ts:182-242` |
| `cinematic-card-wall` rack focus & swoop | Rounded radius `4.5%` height, `desaturateInactive: 0.9`, `swoopDuration: 1.0s` (`easeInOutCubic`), hold push-in `100% -> 106%`, Dutch tilt max `6°` | `src/templates/cinematic-card-wall/schemas.ts:6-68`, `src/templates/cinematic-card-wall/renderer.ts:230-340` |
