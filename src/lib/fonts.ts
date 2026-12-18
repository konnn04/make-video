export interface FontOption {
  value: string;
  label: string;
  stack: string;
  defaultWeight?: string;
}

export const CURATED_FONTS: FontOption[] = [
  {
    value: 'Bebas Neue',
    label: 'Bebas Neue (Condensed)',
    stack: '"Bebas Neue", "Arial Narrow", "Impact", "Oswald", sans-serif',
    defaultWeight: '400',
  },
  {
    value: 'Montserrat',
    label: 'Montserrat Black (Wide)',
    stack: '"Montserrat", "Arial Black", "DejaVu Sans", system-ui, sans-serif',
    defaultWeight: '900',
  },
  {
    value: 'Barlow Condensed',
    label: 'Barlow Condensed',
    stack: '"Barlow Condensed", "Arial Narrow", "DejaVu Sans", sans-serif',
    defaultWeight: '400',
  },
  {
    value: 'Plus Jakarta Sans',
    label: 'Plus Jakarta Sans',
    stack: '"Plus Jakarta Sans", system-ui, sans-serif',
    defaultWeight: '700',
  },
  {
    value: 'Playfair Display',
    label: 'Playfair Display (Serif)',
    stack: '"Playfair Display", Georgia, serif',
    defaultWeight: '700',
  },
  {
    value: 'Oswald',
    label: 'Oswald (Condensed)',
    stack: '"Oswald", Impact, sans-serif',
    defaultWeight: '700',
  },
  {
    value: 'DM Sans',
    label: 'DM Sans',
    stack: '"DM Sans", system-ui, sans-serif',
    defaultWeight: '700',
  },
  {
    value: 'Lora',
    label: 'Lora (Editorial)',
    stack: '"Lora", Georgia, serif',
    defaultWeight: '700',
  },
  {
    value: 'JetBrains Mono',
    label: 'JetBrains Mono',
    stack: '"JetBrains Mono", monospace',
    defaultWeight: '700',
  },
];

export function resolveFontFamily(fontValue: string): string {
  const found = CURATED_FONTS.find((f) => f.value === fontValue);
  if (found) return found.stack;
  // Phông hệ thống do người dùng chọn: dùng đúng tên, có dự phòng
  if (fontValue && /^[\w \-.]+$/.test(fontValue)) return `"${fontValue}", "Plus Jakarta Sans", system-ui, sans-serif`;
  return '"Plus Jakarta Sans", system-ui, sans-serif';
}

let localFontsPromise: Promise<string[]> | null = null;

/** Phông cài trên máy (Chrome/Edge, cần cấp quyền). Trả về [] nếu không hỗ trợ / bị từ chối. */
export function listLocalFonts(): Promise<string[]> {
  if (!localFontsPromise) {
    const q = (window as unknown as { queryLocalFonts?: () => Promise<{ family: string }[]> }).queryLocalFonts;
    localFontsPromise = q
      ? q
          .call(window)
          .then((list) => [...new Set(list.map((f) => f.family))].sort((a, b) => a.localeCompare(b)))
          .catch(() => [])
      : Promise.resolve([]);
  }
  return localFontsPromise;
}

export const canListLocalFonts = (): boolean =>
  typeof window !== 'undefined' && 'queryLocalFonts' in window;

const TEMPLATE_FONT_WEIGHTS: Record<string, string[]> = {
  'Bebas Neue': ['400'],
  Montserrat: ['400', '500', '700', '900'],
  'Barlow Condensed': ['300', '400', '600', '700'],
  Oswald: ['400', '700'],
};

/**
 * Waits for document.fonts readiness (with a bounded timeout so offline/system-fallback renders never stall).
 */
export async function ensureFontsReady(
  families: string[] = ['Bebas Neue', 'Montserrat', 'Barlow Condensed', 'Oswald'],
  timeoutMs = 350,
): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;

  const fontSet = document.fonts;
  const loads: Promise<unknown>[] = [fontSet.ready];
  for (const family of families) {
    const weights = TEMPLATE_FONT_WEIGHTS[family] ?? ['400', '700'];
    for (const weight of weights) {
      try {
        loads.push(fontSet.load(`${weight} 48px "${family}"`));
      } catch {
        // Ignore FontFaceSet syntax issues on exotic environments
      }
    }
  }

  await Promise.race([
    Promise.allSettled(loads),
    new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
  ]);
}
