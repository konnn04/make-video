import { createSeededRng } from '@/lib/math';

export interface MosaicCellSpec {
  index: number;
  col: number;
  row: number;
  assetId: string;
  x: number;
  y: number;
  size: number;
  revealRank: number;
  inDonut: boolean;
}

/**
 * Generates a deterministic serpentine reveal sequence across a cols x rows grid.
 */
export function serpentineOrder(cols: number, rows: number, seed: number): number[] {
  const rng = createSeededRng(seed);
  const reverseRows = rng() > 0.5;
  const startRight = rng() > 0.5;

  const order: number[] = [];
  for (let rStep = 0; rStep < rows; rStep += 1) {
    const r = reverseRows ? rows - 1 - rStep : rStep;
    const leftToRight = (rStep % 2 === 0) !== startRight;
    for (let cStep = 0; cStep < cols; cStep += 1) {
      const c = leftToRight ? cStep : cols - 1 - cStep;
      order.push(r * cols + c);
    }
  }
  return order;
}

/**
 * Returns true if a point normalized to frame height (center = 0,0) lies within the circular donut ring.
 */
export function donutMask(
  normX: number,
  normY: number,
  outerDiameterPct: number,
  innerDiameterPct: number,
): boolean {
  const dist = Math.hypot(normX, normY);
  const rOuter = outerDiameterPct / 200;
  const rInner = innerDiameterPct / 200;
  return dist <= rOuter && dist >= rInner;
}

export interface MosaicGridOptions {
  /** Total wall height in world units (normalized to 1.0 by default). */
  wallHeight?: number;
  /** Pixel gap at 1080p reference height (default 3px). */
  gapPxAt1080?: number;
  outerDiameterPct?: number;
  innerDiameterPct?: number;
  seed?: number;
}

/**
 * Builds a centered square-tile grid with scaled gaps, serpentine reveal order,
 * and donut mask visibility flags.
 */
export function mosaicGrid(
  tileAssetIds: string[],
  cols: number,
  rows: number,
  options: MosaicGridOptions = {},
): MosaicCellSpec[] {
  const safeCols = Math.max(1, cols);
  const safeRows = Math.max(1, rows);
  const wallHeight = options.wallHeight ?? 1.0;
  const gapFrac = (options.gapPxAt1080 ?? 3) / 1080;
  const gapWorld = gapFrac * wallHeight;

  const step = wallHeight / safeRows;
  const tileSize = Math.max(0.002, step - gapWorld);
  const totalW = safeCols * step;
  const totalH = safeRows * step;

  const order = serpentineOrder(safeCols, safeRows, options.seed ?? 909);
  const rankByCell = new Array<number>(safeCols * safeRows);
  order.forEach((cellIdx, rank) => {
    rankByCell[cellIdx] = rank;
  });

  const outerPct = options.outerDiameterPct ?? 84;
  const innerPct = options.innerDiameterPct ?? 44;

  const result: MosaicCellSpec[] = [];
  const safeAssets = tileAssetIds.length > 0 ? tileAssetIds : ['demo_sunset_01'];

  for (let row = 0; row < safeRows; row += 1) {
    for (let col = 0; col < safeCols; col += 1) {
      const idx = row * safeCols + col;
      const x = -totalW * 0.5 + (col + 0.5) * step;
      // Top row at positive Y, bottom row at negative Y
      const y = totalH * 0.5 - (row + 0.5) * step;

      const normX = x / wallHeight;
      const normY = y / wallHeight;
      const inDonut = donutMask(normX, normY, outerPct, innerPct);
      const rank = rankByCell[idx] ?? idx;

      result.push({
        index: idx,
        col,
        row,
        assetId: safeAssets[rank % safeAssets.length]!,
        x,
        y,
        size: tileSize,
        revealRank: rank,
        inDonut,
      });
    }
  }

  return result;
}
