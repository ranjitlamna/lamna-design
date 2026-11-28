import type { Sheet } from '@lamna/types';

/** Capture this alongside the model, before fetching logos or building a PDF. */
export function drawingRevisionStamp(snapshot: { serverRevision: number; revision: number; lastSavedRevision: number }) {
  return snapshot.serverRevision > 0 && snapshot.revision === snapshot.lastSavedRevision
    ? 'r' + snapshot.serverRevision : 'DRAFT';
}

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
