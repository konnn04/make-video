# TemplateStudio

**TemplateStudio** is a 100% client-side, GPU-accelerated video template editor built with **Vite 8**, **React 19**, **TypeScript (strict)**, **Tailwind CSS v4**, **Zustand**, **Zod**, **PixiJS v8** (2D WebGL), **Three.js** (lazy-loaded 3D WebGL), **WebCodecs**, and **Mediabunny**. Every byte of user media stays inside the browser (IndexedDB) — no backend, no uploads, no external API calls, and self-hosted `@fontsource/*` typography.

## How to Run

Works with either `pnpm` or `npm`:

```bash
pnpm install      # or: npm install
pnpm dev          # Start Vite 8 dev server at http://localhost:3000
pnpm test         # Run Vitest unit test suite
pnpm typecheck    # Run strict TypeScript check (tsc --noEmit)
pnpm lint         # Run ESLint 9 flat config check
pnpm build        # Typecheck + produce static SPA build in ./dist
pnpm preview      # Serve production ./dist build at http://localhost:3000
```

Developer inspection routes:
- `/` — Full single-page studio editor (Gallery & Sample Projects, Media Library, Preview Canvas, Auto-Generated Inspector, Beat-Snapped Timeline, System Check, WebCodecs MP4 Exporter).
- `/dev/fx` — 30 Hz GLSL FX shader testbench on a calibration pattern, Preview-vs-Export `renderFrameToPng` comparator, and 1080p/1440p 32-tap `spinZoomWhip` GPU benchmark.
- `/dev/three` — 3D Catmull-Rom camera spline viewer, DOF blur heatmap, live VRAM/tier HUD, 20x rebuild leak check, and 5-timestamp PNG render gallery.

## Architecture

```
+-----------------------------------------------------------------------+
|  UI Layer (src/features/*, src/store/*, src/App.tsx)                  |
|  TopBar · Gallery & Samples · MediaLibrary · Preview · Inspector      |
|  Timeline (0.1s & 1/2-beat snap) · SystemCheck · ExportDialog         |
+-----------------------------------+-----------------------------------+
                                    | Backend-agnostic TemplateRenderSession
                                    | Deterministic renderFrame(project, t)
                                    v
+-----------------------------------------------------------------------+
|  Template Plugin Layer (src/templates/*)                              |
|  registry.ts (1 line per template):                                   |
|    2D PixiJS v8: urban-opener · split-grid-slideshow ·                |
|                  kinetic-typography · starter                         |
|    3D Three.js : photo-cloud-logo · mosaic-wall · cinematic-card-wall |
|  Zod schemas + field() UI metadata + pure deterministic renderers     |
+-----------------------------------+-----------------------------------+
                                    |
                                    v
+-----------------------------------------------------------------------+
|  Framework-Agnostic Engine (src/engine/* — zero React imports)        |
|  clock/ timeline/  Pure playback clock, beatGrid & transition overlap |
|  renderer/         Unified TemplateRenderSession, StageHost, fitText  |
|  fx/               8 deterministic 30Hz GLSL shaders + ping-pong stack|
|  transitions/      11 two-scene GLSL transitions (<= 3 RenderTextures)|
|  decor/ text/      Seeded Graphics primitives + per-char KineticText  |
|  three/            Lazy-loaded ThreeBackend, CameraRig, PhotoCard DOF,|
|                    procedural overlays & 1.0 GB LRU TexturePool       |
|  media/            ImageBitmap cache + per-slot VideoSampleSink       |
|  capabilities/     WebGL2 / WebGPU / WebCodecs isConfigSupported()    |
|  export/           Offscreen WebGL + VideoEncoder + Mediabunny MP4    |
+-----------------------------------+-----------------------------------+
                                    |
                                    v
+-----------------------------------------------------------------------+
|  Browser Storage & Bundled Typography (src/lib/*)                     |
|  IndexedDB (media blobs + Project JSON v1) · @fontsource/*.woff2      |
+-----------------------------------------------------------------------+
```

## Coherent Core Data Model (Merged M1–M5 Contract)

All milestones share a single plain-JSON serializable `Project` schema (`version: 1`, validated by `src/engine/schema/projectSchema.ts`):

- **`Project`**: `{ version: 1, name, templateId, output: { width, height, fps }, globalParams, sections, assets }` — persisted to `.templatestudio.json` and IndexedDB; media `Blob`s live in IndexedDB keyed by `assetId`.
- **`SectionInstance`**: `{ id, typeId, duration, params, slots, mediaLists?, transitionIn, videoOptions?, slotVideoOptions? }`
  - `slots`: named `slotId -> assetId | null` bindings (`hero`, `media`, `secondMedia`, `logo`, etc.).
  - `mediaLists`: ordered multi-photo arrays (`string[]`) used by 3D templates (`cloud_flythrough`, `mosaic_build`), reorderable by drag in the Inspector.
  - `transitionIn`: `{ type, duration, easing, direction?, intensity? }` covering both classic 2D transitions and the 11 two-scene GLSL whip/slice/glitch transitions.
  - `slotVideoOptions`: `{ trimStart, speed (0.5x..2x), endBehavior ('loop' | 'freeze') }`, decoded by independent per-slot decoder instances during transition overlaps.
- **`TemplateDefinition`**: declares `renderBackend: 'pixi' | 'three'`, `globalSchema`, `sectionTypes`, `createDefaultProject()`, optional `onGlobalParamChange()`, and its renderer factory. Both `PixiBackendSession` and `ThreeBackend` implement `TemplateRenderer` (`init()`, `renderFrame(project, timeSec, frameCtx)`, `dispose()`) and expose `.canvas` to `PreviewCanvas` and `exportProjectToMp4`, so preview and export never branch on which backend is active.

## How to Add a New Template in 5 Steps

1. **Create a folder** under `src/templates/<your-template>/` (use `src/templates/starter/index.ts` as the heavily commented minimal reference).
2. **Define Zod schemas with UI metadata** using `field(z.number()..., { control: 'slider', label: '...', group: '...' })` for `globalSchema` and each `sectionTypes[typeId].schema`. The Inspector generates all controls automatically.
3. **Declare media slots & section bounds** (`slots`, optional `listSlots`, `minDuration`, `maxDuration`, `defaultDuration`, `repeatable`).
4. **Implement the deterministic renderer** (`renderBackend: 'pixi'` via `createRenderer` or `renderBackend: 'three'` via lazy `createThreeRenderer`). Never call `Date.now()`, `performance.now()`, or `Math.random()` inside `renderFrame()` — derive every visual state strictly from `(project, timeSec, frameCtx)` and `mulberry32(seed)`.
5. **Register in `src/templates/registry.ts`** by adding **one line** to `TEMPLATE_REGISTRY`.

## Browser Support Matrix

| Browser | WebGL2 Preview (Pixi v8 & Three.js) | WebCodecs MP4 Export | Hardware Encoding | Known Limitations & Notes |
| --- | --- | --- | --- | --- |
| **Chrome 114+ (Desktop)** | Full | Full (1080p30/60, 1440p30/60, 4K30 depending on GPU) | Supported (`prefer-hardware`) | Recommended browser; verify via `chrome://gpu` |
| **Edge 114+ (Desktop)** | Full | Full | Supported | Identical Chromium WebCodecs & ANGLE stack |
| **Firefox 130+ (Desktop)** | Full | Partial (H.264 High Level 5.2 / codec support varies by OS) | Limited / OS-dependent | Unsupported presets auto-disable with reason; Safe Mode 1080p30 fallback available |
| **Safari 17.4+ (macOS)** | Full | Partial (`avc1` level & framerate caps on some Macs) | Apple Silicon VideoToolbox | 1440p60 may disable if Level 5.2 fails `isConfigSupported()`; use 1080p30/60 |
| **Mobile Browsers (iOS/Android)** | Supported (desktop-first UI) | Constrained VRAM / thermal throttling | Device-dependent | Enable 25% preview quality + Safe Mode (1080p30, 512/1024 texture tiers) |

## Riskiest Parts to Test First on Real Hardware

1. **WebCodecs Codec/Level Negotiation (`src/engine/capabilities/systemCheck.ts`)**: `avc1.640034` (H.264 High Level 5.2, required for 2560×1440@60) and hardware encoder availability vary across Windows D3D11 / macOS VideoToolbox / Linux VA-API drivers. Test `System Check` and `Export Dialog` preset probing across discrete vs integrated GPUs first.
2. **Mediabunny Frame-Accurate Seeking & Muxing (`src/engine/media/mediaRuntime.ts`, `src/engine/export/exportMp4.ts`)**: Test long variable-framerate (VFR) smartphone `.mp4` / `.mov` files with `VideoSampleSink.getSample(targetTime)` when two overlapping sections decode the same clip simultaneously during transitions, and verify `encoder.encodeQueueSize < 4` back-pressure on 60fps exports.
3. **GPU VRAM Pressure on Large Media Sets (`src/engine/three/textures/TexturePool.ts`, `src/engine/transitions/TransitionComposer.ts`)**: Test 3D templates with 100+ uploaded 4000px photos and `urban-opener` at 1440p60 to confirm LRU mipmapped tier eviction (`2048` / `1024` / `512`) and the `<= 3` full-frame `RenderTexture` cap keep GPU memory flat.

## Phase 2 Ideas

- **Background Music & Audio Ducking**: Decode user audio via Web Audio / `AudioSampleSink`, apply trim & fade-out, and mux via WebCodecs `AudioEncoder` (AAC/Opus) into `Mp4OutputFormat` (extension point marked in `src/engine/export/exportMp4.ts`).
- **Sub-Frame Motion Blur**: Accumulate `N` shutter sub-frames per exported frame using `FrameContext.subFrameIndex` / `subFrameCount`.
- **9:16 & 4:5 Aspect Variants for All Templates**: Responsive portrait layout presets for Reels/TikTok/Shorts.
- **Mobile Touch Drawer Layout**: Collapsible bottom sheets for Media Library & Inspector on tablets/phones.
- **Portable `.templatestudio.zip` Project Bundles**: Package `project.json` + IndexedDB media blobs into a single shareable archive.
