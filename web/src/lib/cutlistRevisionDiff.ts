import type { CutlistRow } from '@lamna/types';
import { projectSheetIdentity } from '@lamna/parametric';

export type CutlistRowDiff = {
  added: CutlistRow[];
  removed: CutlistRow[];
  changed: Array<{ before: CutlistRow; after: CutlistRow }>;
};

function rowKey(r: CutlistRow): string {
  return JSON.stringify([r.moduleId, r.panel, r.material, r.thick, r.width, r.length]);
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
    if (prev.copies !== row.copies || prev.f !== row.f || prev.b !== row.b || prev.l !== row.l || prev.r !== row.r ||
        projectSheetIdentity(prev.stockSelection) !== projectSheetIdentity(row.stockSelection)) {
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
    'action,panel,material,thick,width,length,copies,previous_sheet,current_sheet',
  ];
  const sheetLabel = (sheet: CutlistRow['stockSelection']) => sheet
    ? `Project ${sheet.projectId} #${sheet.materialId} ${sheet.catalogueName} ${sheet.thick}mm ${sheet.width}x${sheet.length} ${sheet.hasGrain ? 'grained' : 'no grain'}` : '';
  const append = (action: string, row: CutlistRow, copies: string | number, before?: CutlistRow, after?: CutlistRow) => {
    lines.push([action, row.panel, row.material, row.thick, row.width, row.length, copies,
      sheetLabel(before?.stockSelection), sheetLabel(after?.stockSelection)].map(field => {
      const value = String(field);
      return /[",\r\n]/.test(value) ? '"' + value.replaceAll('"', '""') + '"' : value;
    }).join(','));
  };
  for (const row of diff.added) append('added', row, row.copies, undefined, row);
  for (const row of diff.removed) append('removed', row, row.copies, row);
  for (const { before, after } of diff.changed) {
    append('changed', after, `${before.copies}->${after.copies}`, before, after);
  }
  return lines.join('\n');
}
