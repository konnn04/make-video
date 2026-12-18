import type { VideoCodec } from 'mediabunny';

export interface ExportPresetSpec {
  id: '1080p30' | '1080p60' | '1440p30' | '1440p60' | '4k30';
  label: string;
  width: number;
  height: number;
  fps: number;
  defaultBitrateMbps: number;
}

export const EXPORT_PRESETS: ExportPresetSpec[] = [
  { id: '1080p30', label: '1080p · 30 fps', width: 1920, height: 1080, fps: 30, defaultBitrateMbps: 8 },
  { id: '1080p60', label: '1080p · 60 fps', width: 1920, height: 1080, fps: 60, defaultBitrateMbps: 12 },
  { id: '1440p30', label: '1440p (2K) · 30 fps', width: 2560, height: 1440, fps: 30, defaultBitrateMbps: 16 },
  { id: '1440p60', label: '1440p (2K) · 60 fps', width: 2560, height: 1440, fps: 60, defaultBitrateMbps: 20 },
  { id: '4k30', label: '4K · 30 fps', width: 3840, height: 2160, fps: 30, defaultBitrateMbps: 35 },
];

export interface CodecProbeResult {
  supported: boolean;
  codecString: string;
  muxerCodec: VideoCodec;
  hardwareAcceleration: 'prefer-hardware' | 'no-preference';
  isHardware: boolean;
  reason?: string;
}

export interface PresetCapability {
  preset: ExportPresetSpec;
  targetWidth: number;
  targetHeight: number;
  supported: boolean;
  probe: CodecProbeResult | null;
  reason?: string;
}

export interface SystemCapabilitiesReport {
  webgl2Supported: boolean;
  webgpuAvailable: boolean;
  webcodecsSupported: boolean;
  rendererString: string;
  hardwareEncodeAvailable: boolean;
  presets: PresetCapability[];
}

const CODEC_CANDIDATES: {
  codecFor: (width: number, fps: number) => string[];
  muxerCodec: VideoCodec;
}[] = [
  {
    muxerCodec: 'avc',
    codecFor: (width, fps) => {
      if (width >= 2560 || fps >= 60) {
        return ['avc1.640034', 'avc1.640033', 'avc1.64002A', 'avc1.4D402A', 'avc1.42E01F'];
      }
      return ['avc1.64002A', 'avc1.640028', 'avc1.4D401F', 'avc1.42E01F'];
    },
  },
  {
    muxerCodec: 'hevc',
    codecFor: () => ['hvc1.1.6.L153.B0', 'hev1.1.6.L150.B0'],
  },
  {
    muxerCodec: 'vp9',
    codecFor: () => ['vp09.00.50.08', 'vp09.00.41.08'],
  },
  {
    muxerCodec: 'av1',
    codecFor: () => ['av01.0.12M.08', 'av01.0.08M.08'],
  },
];

export function evenDim(n: number): number {
  const rounded = Math.max(2, Math.round(n));
  return rounded % 2 === 0 ? rounded : rounded - 1;
}

export function resolvePresetDimensions(
  preset: ExportPresetSpec,
  projectWidth: number,
  projectHeight: number,
): { width: number; height: number } {
  const ratio = projectWidth / Math.max(1, projectHeight);
  // Keep long edge aligned with preset long edge while respecting aspect ratio
  const longEdge = Math.max(preset.width, preset.height);
  if (ratio >= 1) {
    return {
      width: evenDim(longEdge),
      height: evenDim(longEdge / ratio),
    };
  }
  return {
    width: evenDim(longEdge * ratio),
    height: evenDim(longEdge),
  };
}

export async function probeEncoderConfig(
  width: number,
  height: number,
  fps: number,
  bitrateBps: number,
): Promise<CodecProbeResult> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoEncoder.isConfigSupported !== 'function') {
    return {
      supported: false,
      codecString: 'avc1.64002A',
      muxerCodec: 'avc',
      hardwareAcceleration: 'no-preference',
      isHardware: false,
      reason: 'WebCodecs VideoEncoder không khả dụng trên trình duyệt này.',
    };
  }

  const accelModes: ('prefer-hardware' | 'no-preference')[] = [
    'prefer-hardware',
    'no-preference',
  ];

  for (const accel of accelModes) {
    for (const family of CODEC_CANDIDATES) {
      const candidates = family.codecFor(Math.max(width, height), fps);
      for (const codecString of candidates) {
        try {
          const support = await VideoEncoder.isConfigSupported({
            codec: codecString,
            width,
            height,
            bitrate: bitrateBps,
            framerate: fps,
            hardwareAcceleration: accel,
            latencyMode: 'quality',
          });
          if (support.supported) {
            return {
              supported: true,
              codecString,
              muxerCodec: family.muxerCodec,
              hardwareAcceleration: accel,
              isHardware: accel === 'prefer-hardware',
            };
          }
        } catch {
          // Try next codec candidate
        }
      }
    }
  }

  return {
    supported: false,
    codecString: 'avc1.64002A',
    muxerCodec: 'avc',
    hardwareAcceleration: 'no-preference',
    isHardware: false,
    reason: `Trình duyệt/GPU không hỗ trợ mã hóa ${width}x${height} @ ${fps}fps.`,
  };
}

export function detectWebGlInfo(): { webgl2Supported: boolean; rendererString: string } {
  if (typeof document === 'undefined') {
    return { webgl2Supported: false, rendererString: 'Unknown' };
  }

  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2');
  if (!gl) {
    return { webgl2Supported: false, rendererString: 'WebGL2 Unavailable' };
  }

  let rendererString = String(gl.getParameter(gl.RENDERER) ?? 'WebGL2 Renderer');
  const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
  if (debugExt) {
    const unmasked = gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL);
    if (typeof unmasked === 'string' && unmasked.trim().length > 0) {
      rendererString = unmasked;
    }
  }

  const loseCtx = gl.getExtension('WEBGL_lose_context');
  loseCtx?.loseContext();

  return { webgl2Supported: true, rendererString };
}

export async function runSystemCheck(
  projectWidth = 1920,
  projectHeight = 1080,
): Promise<SystemCapabilitiesReport> {
  const { webgl2Supported, rendererString } = detectWebGlInfo();
  const webgpuAvailable = typeof navigator !== 'undefined' && 'gpu' in navigator;
  const webcodecsSupported =
    typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined';

  const presets: PresetCapability[] = [];
  let hardwareEncodeAvailable = false;

  for (const preset of EXPORT_PRESETS) {
    const dims = resolvePresetDimensions(preset, projectWidth, projectHeight);
    const probe = webcodecsSupported
      ? await probeEncoderConfig(
          dims.width,
          dims.height,
          preset.fps,
          preset.defaultBitrateMbps * 1_000_000,
        )
      : null;

    if (probe?.supported && probe.isHardware) {
      hardwareEncodeAvailable = true;
    }

    presets.push({
      preset,
      targetWidth: dims.width,
      targetHeight: dims.height,
      supported: Boolean(probe?.supported),
      probe,
      reason: webcodecsSupported
        ? probe?.reason
        : 'WebCodecs VideoEncoder không khả dụng.',
    });
  }

  return {
    webgl2Supported,
    webgpuAvailable,
    webcodecsSupported,
    rendererString,
    hardwareEncodeAvailable,
    presets,
  };
}
