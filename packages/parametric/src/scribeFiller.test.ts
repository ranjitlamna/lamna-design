import { describe, expect, it } from 'vitest';
import type { Filler, Wall } from '@lamna/types';
import { generateCutlistFromState } from './engine.js';
import { fillerToCutlistRow, nearestWallId, scribeFillerContour } from './scribeFiller.js';

const wall: Wall = {
  id: 'w-scribe',
  start: { x: 0, y: 0 },
  end: { x: 0, y: 3000 },
  thickness: 100,
  height: 2700,
};

const filler: Filler = {
  id: 'fil-1',
  position: { x: 40, y: 400 },
  width: 50,
  depth: 600,
  bottom: 0,
  top: 2100,
  orientation: 0,
  material: 'mdf-18',
  scribed: true,
};

describe('scribeFiller (F6)', () => {
  it('picks the nearest wall and emits a contour when scribed', () => {
    expect(nearestWallId(filler, [wall])).toBe('w-scribe');
    const shape = scribeFillerContour(filler, [wall]);
    expect(shape?.kind).toBe('contour');
    expect(shape && 'outlineMm' in shape ? shape.outlineMm.length : 0).toBeGreaterThanOrEqual(3);
    const row = fillerToCutlistRow(filler, [wall]);
    expect(row.info).toMatch(/scribe:wall:w-scribe/);
    expect(row.shape?.kind).toBe('contour');
    expect(row.length).toBe(2100);
  });

  it('unscribed filler is a rectangle row with no contour', () => {
    const row = fillerToCutlistRow({ ...filler, scribed: false }, [wall]);
    expect(row.info).toBe('filler');
    expect(row.shape).toBeUndefined();
  });

  it('generateCutlistFromState includes scribed filler', () => {
    const rows = generateCutlistFromState({
      designName: 'f6',
      rooms: [
        {
          id: 'r1',
          name: 'Kitchen',
          walls: [wall],
          modules: [],
          fillers: [filler],
        },
      ],
    });
    const f = rows.find((r) => r.info.includes('scribe:wall'));
    expect(f).toBeDefined();
    expect(f?.shape?.kind).toBe('contour');
  });
});
