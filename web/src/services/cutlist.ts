import type { CutlistRow } from '@lamna/types';
import {
  aggregateCutlist as aggregate,
  cutlistToCsv,
  expandCutlistQtyForFactory,
  panelsToCutlistRows,
  type CutlistCsvOptions,
} from '@lamna/parametric';

export { panelsToCutlistRows, aggregate as aggregateCutlist };
export type { CutlistCsvOptions };

/** Browser-side helper: trigger a CSV download. */
export function exportCutlistCsv(
  rows: CutlistRow[],
  filename = `cutlist-${Date.now()}.csv`,
  profile: 'human' | 'machine' = 'human',
  csvOptions?: CutlistCsvOptions
): void {
  if (!rows.length) return;
  const csv = cutlistToCsv(expandCutlistQtyForFactory(rows), profile, csvOptions ?? {});
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
