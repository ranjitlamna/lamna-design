import type { CutlistRow } from './types.js';

/** Stable identity for a cutlist row (ignores copies). Matches edgebandingProgram panelKey. */
export function cutlistRowKey(row: CutlistRow): string {
  return `${row.panel}|${row.length}|${row.width}|${row.thick}|${row.material}`;
}

/** Nest panel id for one copy of a row (`rowKey::copyIndex`). */
export function nestPanelId(row: CutlistRow, copyIndex: number): string {
  return `${cutlistRowKey(row)}::${copyIndex}`;
}

/** Row key encoded in a nest panel id, or null for legacy `panelName#counter` ids. */
export function rowKeyFromNestPanelId(panelId: string): string | null {
  const sep = panelId.lastIndexOf('::');
  if (sep >= 0) return panelId.slice(0, sep);
  return null;
}
