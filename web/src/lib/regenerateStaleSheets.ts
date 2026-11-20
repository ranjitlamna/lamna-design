import type { Sheet } from '@lamna/types';
import { isSheetStale } from './sheetViewportCache';

export interface SheetRegenDiff {
  viewportCountBefore: number;
  viewportCountAfter: number;
  titleChanged: boolean;
}

/** Summarize what will change when a stale sheet is regenerated (rev 12 P1). */
export function summarizeSheetRegenDiff(existing: Sheet, fresh: Sheet): SheetRegenDiff {
  return {
    viewportCountBefore: existing.viewports.length,
    viewportCountAfter: fresh.viewports.length,
    titleChanged: existing.name !== fresh.name,
  };
}

/** Merge freshly built sheets into existing list, preserving ids for stale entries (rev 11 P2). */
export function mergeRegeneratedSheets(
  existing: Sheet[],
  fresh: Sheet[],
  currentRevision: number
): { next: Sheet[]; regenerated: number; diffs: SheetRegenDiff[] } {
  const freshByKey = new Map<string, Sheet>();
  for (const sh of fresh) {
    const key = sh.titleBlock?.sheetNumber ?? sh.name;
    freshByKey.set(key, sh);
  }

  let regenerated = 0;
  const diffs: SheetRegenDiff[] = [];
  const next = existing.map((sh) => {
    if (!isSheetStale(sh, currentRevision)) return sh;
    const key = sh.titleBlock?.sheetNumber ?? sh.name;
    const rebuilt = freshByKey.get(key);
    if (!rebuilt) return sh;
    regenerated += 1;
    diffs.push(summarizeSheetRegenDiff(sh, rebuilt));
    return {
      ...rebuilt,
      id: sh.id,
      name: sh.name,
      linkedModelRevision: currentRevision,
      revisions: sh.revisions,
      symbols: sh.symbols ?? rebuilt.symbols,
    };
  });

  return { next, regenerated, diffs };
}

/** Regenerate a single stale sheet by key match (rev 12 P1). */
export function mergeSingleRegeneratedSheet(
  existing: Sheet[],
  sheetId: string,
  fresh: Sheet[],
  currentRevision: number
): { next: Sheet[]; regenerated: boolean; diff?: SheetRegenDiff } {
  const target = existing.find((s) => s.id === sheetId);
  if (!target || !isSheetStale(target, currentRevision)) {
    return { next: existing, regenerated: false };
  }
  const key = target.titleBlock?.sheetNumber ?? target.name;
  const rebuilt = fresh.find((sh) => (sh.titleBlock?.sheetNumber ?? sh.name) === key);
  if (!rebuilt) return { next: existing, regenerated: false };
  const diff = summarizeSheetRegenDiff(target, rebuilt);
  const next = existing.map((sh) =>
    sh.id === sheetId
      ? {
          ...rebuilt,
          id: sh.id,
          name: sh.name,
          linkedModelRevision: currentRevision,
          revisions: sh.revisions,
          symbols: sh.symbols ?? rebuilt.symbols,
        }
      : sh
  );
  return { next, regenerated: true, diff };
}
