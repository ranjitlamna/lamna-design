import { describe, expect, it } from 'vitest';
import type { Sheet } from '@lamna/types';
import { mergeRegeneratedSheets, mergeSingleRegeneratedSheet } from './regenerateStaleSheets';

const sheet = (id: string, num: string, linked?: number): Sheet =>
  ({
    id,
    name: num,
    paper: 'A3',
    orientation: 'landscape',
    viewports: [{ id: 'v1', kind: 'plan', position: { x: 0, y: 0 }, width: 100, height: 100, scale: 50 }],
    titleBlock: { projectName: 'P', sheetNumber: num },
    linkedModelRevision: linked,
  }) as Sheet;

describe('mergeRegeneratedSheets', () => {
  it('updates stale sheets from fresh build while preserving id', () => {
    const existing = [sheet('s1', 'A-01', 2), sheet('s2', 'A-02', 5)];
    const fresh = [
      { ...sheet('new1', 'A-01', 5), viewports: [{ id: 'v2', kind: 'plan', position: { x: 1, y: 1 }, width: 200, height: 200, scale: 50 }] },
      sheet('new2', 'A-02', 5),
    ] as Sheet[];
    const { next, regenerated, diffs } = mergeRegeneratedSheets(existing, fresh, 5);
    expect(regenerated).toBe(1);
    expect(diffs.length).toBe(1);
    expect(next[0]!.id).toBe('s1');
    expect(next[0]!.linkedModelRevision).toBe(5);
    expect(next[0]!.viewports[0]!.width).toBe(200);
    expect(next[1]).toBe(existing[1]);
  });
});

describe('mergeSingleRegeneratedSheet', () => {
  it('regenerates one stale sheet by id', () => {
    const existing = [sheet('s1', 'A-01', 2)];
    const fresh = [{ ...sheet('new1', 'A-01', 5), viewports: [{ id: 'v2', kind: 'plan', position: { x: 0, y: 0 }, width: 220, height: 100, scale: 50 }] }] as Sheet[];
    const { next, regenerated } = mergeSingleRegeneratedSheet(existing, 's1', fresh, 5);
    expect(regenerated).toBe(true);
    expect(next[0]!.viewports[0]!.width).toBe(220);
  });
});
