import type { CutlistRow } from '@lamna/types';
import type { BoardSpec } from './nesting.js';

/** Last-resort 4×8 ft sheet when a material has no catalog sizes. */
export const FALLBACK_BOARD_SIZE = { width: 1220, length: 2440, kerf: 4 };

export interface BoardSizeStock {
  length: number;
  width: number;
  /** Inventory hint — Plus nest still instantiates unlimited sheets of the first matching size. */
  qty?: number;
}

export interface BoardCatalogEntry {
  name: string;
  boardSizes?: BoardSizeStock[];
}

export interface StockSheetPreview {
  material: string;
  thick: number;
  length: number;
  width: number;
  qty?: number;
}

function sizeArea(s: BoardSizeStock): number {
  return s.length * s.width;
}

function matchCatalog(
  material: string,
  catalog: BoardCatalogEntry[] | undefined
): BoardSizeStock[] {
  if (!catalog?.length) return [];
  const needle = material.trim().toLowerCase();
  const hit = catalog.find((c) => c.name.trim().toLowerCase() === needle);
  return (hit?.boardSizes ?? []).filter((s) => s.length > 0 && s.width > 0);
}

/**
 * One Plus `BoardSpec` per unique material|thick × declared L×W.
 * Largest area first so Plus `boards.find(material+thick)` packs on the biggest sheet.
 * Qty is not sent — Plus `validateBoard` has no qty field.
 */
export function boardSpecsFromCatalog(
  rows: CutlistRow[],
  catalog?: BoardCatalogEntry[],
  fallback: { width: number; length: number; kerf?: number } = FALLBACK_BOARD_SIZE
): BoardSpec[] {
  const out: BoardSpec[] = [];
  const seen = new Set<string>();
  for ( const r of rows) {
    const sizes = matchCatalog(r.material, catalog);
    const list = sizes.length
      ? [...sizes].sort((a, b) => sizeArea(b) - sizeArea(a))
      : [{ length: fallback.length, width: fallback.width }];
    for (const s of list) {
      const k = `${r.material}|${r.thick}|${s.length}|${s.width}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({
        material: r.material,
        thick: r.thick,
        width: s.width,
        length: s.length,
        kerf: fallback.kerf ?? FALLBACK_BOARD_SIZE.kerf,
      });
    }
  }
  return out;
}

/** Stock cards for nest preview (one per declared size, including qty). */
export function stockSheetsFromCatalog(
  rows: CutlistRow[],
  catalog?: BoardCatalogEntry[],
  fallback: { width: number; length: number } = FALLBACK_BOARD_SIZE
): StockSheetPreview[] {
  const out: StockSheetPreview[] = [];
  const seen = new Set<string>();
  for (const r of rows) {
    const sizes = matchCatalog(r.material, catalog);
    const list = sizes.length ? sizes : [{ length: fallback.length, width: fallback.width }];
    for (const s of list) {
      const k = `${r.material}|${r.thick}|${s.length}|${s.width}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({
        material: r.material,
        thick: r.thick,
        length: s.length,
        width: s.width,
        qty: s.qty,
      });
    }
  }
  return out;
}

export function estimateSheetCount(areaMm2: number, sheet: { length: number; width: number }): number {
  const board = sheet.length * sheet.width;
  if (board <= 0 || areaMm2 <= 0) return 0;
  return Math.ceil(areaMm2 / board);
}
