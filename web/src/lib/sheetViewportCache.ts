import type { Sheet } from '@lamna/types';

/** True when sheet was generated against an older design revision (rev 10 P2). */
export function isSheetStale(sheet: Sheet, currentRevision: number): boolean {
  const linked = sheet.linkedModelRevision;
  if (linked == null) return false;
  return linked !== currentRevision;
}

export function stampSheetsLinkedRevision(sheets: Sheet[], revision: number): Sheet[] {
  return sheets.map((s) => ({ ...s, linkedModelRevision: revision }));
}

export function countStaleSheets(sheets: Sheet[], currentRevision: number): number {
  return sheets.filter((s) => isSheetStale(s, currentRevision)).length;
}
