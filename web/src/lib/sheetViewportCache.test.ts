import { describe, expect, it } from 'vitest';
import type { Sheet } from '@lamna/types';
import { countStaleSheets, isSheetStale, stampSheetsLinkedRevision } from './sheetViewportCache';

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
