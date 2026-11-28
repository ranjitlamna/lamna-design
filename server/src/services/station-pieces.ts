import { factoryCopies, packingKey } from '@lamna/parametric';
import type { CutlistRow } from '@lamna/types';

/** Legacy batch marks use the dimensions/material key. New marks identify one physical label. */
export function stationPieces(rows: CutlistRow[]) {
  return Array.from(factoryCopies(rows), ({ row, copyId }) => ({ copyId, rowKey: packingKey(row), row }));
}

type Pieces = ReturnType<typeof stationPieces>;

export function stationProgress(pieces: Pieces, recorded: string[]) {
  const marks = new Set(recorded);
  const missing = new Set<string>();
  const groups = new Set<string>();
  let completed = 0;
  for (const { copyId, rowKey } of pieces) {
    groups.add(rowKey);
    if (marks.has(copyId) || marks.has(rowKey)) completed++;
    else missing.add(rowKey);
  }
  const completeGroups = [...groups].filter(key => !missing.has(key));
  return { completed, completeGroups, missing: [...missing], keys: [...new Set([...recorded, ...completeGroups])] };
}

export function stationMarkTarget(pieces: Pieces, key: string) {
  const copy = pieces.find(piece => piece.copyId === key);
  const group = copy ? [copy] : pieces.filter(piece => piece.rowKey === key);
  const first = group[0];
  if (!first) return;
  return { panel: first.row.panel, batchKey: first.rowKey, copyKeys: group.map(piece => piece.copyId) };
}
