import type { CutlistRow } from '@lamna/types';

export type CutlistRowDiff = {
  added: CutlistRow[];
  removed: CutlistRow[];
  changed: Array<{ before: CutlistRow; after: CutlistRow }>;
};

function rowKey(r: CutlistRow): string {
  return `${r.panel}|${r.material}|${r.thick}|${r.width}|${r.length}`;
}

/** Delta between two cutlist snapshots for factory revision packs (rev 10 P3). */
export function diffCutlistRows(before: CutlistRow[], after: CutlistRow[]): CutlistRowDiff {
  const beforeMap = new Map(before.map((r) => [rowKey(r), r]));
  const afterMap = new Map(after.map((r) => [rowKey(r), r]));
  const added: CutlistRow[] = [];
  const removed: CutlistRow[] = [];
  const changed: Array<{ before: CutlistRow; after: CutlistRow }> = [];

  for (const [key, row] of afterMap) {
    const prev = beforeMap.get(key);
    if (!prev) {
      added.push(row);
      continue;
    }
    if (prev.copies !== row.copies || prev.f !== row.f || prev.b !== row.b || prev.l !== row.l || prev.r !== row.r) {
      changed.push({ before: prev, after: row });
    }
  }
  for (const [key, row] of beforeMap) {
    if (!afterMap.has(key)) removed.push(row);
  }
  return { added, removed, changed };
}

export function cutlistDiffToCsv(diff: CutlistRowDiff, fromRevision: number, toRevision: number): string {
  const lines = [
    `# revision-diff from r${fromRevision} to r${toRevision}`,
    'action,panel,material,thick,width,length,copies',
  ];
  for (const r of diff.added) {
    lines.push(`added,${r.panel},${r.material},${r.thick},${r.width},${r.length},${r.copies}`);
  }
  for (const r of diff.removed) {
    lines.push(`removed,${r.panel},${r.material},${r.thick},${r.width},${r.length},${r.copies}`);
  }
  for (const { before, after } of diff.changed) {
    lines.push(
      `changed,${after.panel},${after.material},${after.thick},${after.width},${after.length},${before.copies}->${after.copies}`
    );
  }
  return lines.join('\n');
}
