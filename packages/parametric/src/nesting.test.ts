import { describe, expect, it } from 'vitest';
import type { CutlistRow } from '@lamna/types';
import { nestPanels } from './nesting.js';

const make = (panel: string, w: number, l: number, copies = 1): CutlistRow => ({
  panel,
  copies,
  thick: 18,
  width: w,
  length: l,
  material: 'White Laminate',
  f: '',
  b: '',
  l: '',
  r: '',
  info: '',
});

describe('nestPanels', () => {
  it('places panels onto a single board when they fit', () => {
    const rows: CutlistRow[] = [make('A', 400, 600), make('B', 400, 600)];
    const result = nestPanels(rows, [
      { material: 'White Laminate', thick: 18, width: 1220, length: 2440, kerf: 4 },
    ]);
    expect(result.boards).toHaveLength(1);
    expect(result.boards[0]?.placed).toHaveLength(2);
    expect(result.unplaced).toHaveLength(0);
    expect(result.summary.sheetCount).toBe(1);
    expect(result.summary.overallUtilization).toBeGreaterThan(0);
    expect(result.summary.overallUtilization).toBeLessThanOrEqual(1);
    expect(result.summary.placedRectCount).toBe(2);
    expect(result.boards[0]?.remnants.length).toBeGreaterThan(0);
  });

  it('flows onto multiple boards when needed', () => {
    const rows: CutlistRow[] = [make('Big', 1000, 2000, 4)];
    const result = nestPanels(rows, [
      { material: 'White Laminate', thick: 18, width: 1220, length: 2440, kerf: 4 },
    ]);
    expect(result.boards.length).toBeGreaterThan(1);
    expect(result.unplaced).toHaveLength(0);
    expect(result.summary.unplacedPanelCount).toBe(0);
    expect(result.summary.sheetCount).toBeGreaterThan(1);
  });

  it('reports unplaced when no matching board', () => {
    const rows: CutlistRow[] = [make('Mystery', 300, 300)];
    const result = nestPanels(rows, []);
    expect(result.boards).toHaveLength(0);
    expect(result.unplaced).toHaveLength(1);
    expect(result.summary.sheetCount).toBe(0);
    expect(result.summary.unplacedPanelCount).toBe(1);
  });
});
