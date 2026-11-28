import type { CutlistRow } from '@lamna/types';
import { projectSheetIdentity } from './boardStock.js';

export type HashableCutlistRow = Pick<
  CutlistRow,
  'panel' | 'copies' | 'thick' | 'width' | 'length' | 'material' | 'f' | 'b' | 'l' | 'r'
> & Pick<CutlistRow, 'stockSelection' | 'finishCatalogue'> & { qty?: number; kind?: CutlistRow['kind'] };

/** Stable JSON of cutlist identity fields (order-independent). */
export function canonicalizeCutlistRows(rows: HashableCutlistRow[]): string {
  const canon = rows
    .map((r) => ({
      panel: r.panel,
      copies: r.copies,
      qty: r.qty ?? 1,
      kind: r.kind ?? 'panel',
      thick: r.thick,
      width: r.width,
      length: r.length,
      material: r.material,
      ...(r.finishCatalogue && { finish: [
        r.finishCatalogue.manufacturer,
        r.finishCatalogue.code,
        r.finishCatalogue.laminateMasterId ?? null,
      ] }),
      ...(r.stockSelection && { sheet: projectSheetIdentity(r.stockSelection) }),
      f: r.f,
      b: r.b,
      l: r.l,
      r: r.r,
    }))
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  return JSON.stringify(canon);
}
