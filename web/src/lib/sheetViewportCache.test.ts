import { describe, expect, it } from 'vitest';
import type { Sheet } from '@lamna/types';
import { drawingRevisionStamp, countStaleSheets, isSheetStale, stampSheetsLinkedRevision } from './sheetViewportCache';

const sheet = (rev?: number): Sheet =>
  ({
    id: 's1',
    name: 'Plan',
    paper: 'A3',
    orientation: 'landscape',
    viewports: [],
    linkedModelRevision: rev,
  }) as Sheet;

describe('sheetViewportCache', () => {
  it('prints the saved server version after reopen and marks unpersisted edits as drafts', () => {
    expect(drawingRevisionStamp({ revision: 0, lastSavedRevision: 0, serverRevision: 3 })).toBe('r3');
    expect(drawingRevisionStamp({ revision: 5, lastSavedRevision: 5, serverRevision: 12 })).toBe('r12');
    expect(drawingRevisionStamp({ revision: 6, lastSavedRevision: 5, serverRevision: 12 })).toBe('DRAFT');
    expect(drawingRevisionStamp({ revision: 0, lastSavedRevision: 0, serverRevision: 0 })).toBe('DRAFT');
  });
  it('marks sheets stale when linked revision differs', () => {
    expect(isSheetStale(sheet(3), 4)).toBe(true);
    expect(isSheetStale(sheet(4), 4)).toBe(false);
    expect(isSheetStale(sheet(undefined), 4)).toBe(false);
  });

  it('stamps all sheets with current revision', () => {
    const stamped = stampSheetsLinkedRevision([sheet(), sheet(1)], 7);
    expect(stamped.every((s) => s.linkedModelRevision === 7)).toBe(true);
    expect(countStaleSheets(stamped, 7)).toBe(0);
  });
});
