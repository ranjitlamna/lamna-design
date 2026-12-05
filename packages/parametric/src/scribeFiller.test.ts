import { describe, expect, it } from 'vitest';
import type { Filler, Wall } from '@lamna/types';
import { generateCutlistFromState } from './engine.js';
import { fillerDisplayBox, fillerToCutlistRow, nearestWallId, scribeFillerContour, scribedFillerDisplayMesh } from './scribeFiller.js';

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
  it('clips a presentation blank to the solid wall face without changing its height or cutlist', () => {
    const box = fillerDisplayBox(filler);
    const mesh = scribedFillerDisplayMesh(filler, [wall])!;
    const world = mesh.positions.flatMap((value, index) => index % 3 === 0 ? [value * 1000 + box.x] : []);
    expect(Math.min(...world)).toBeCloseTo(50);
    expect(Math.max(...world)).toBeCloseTo(90);
    expect(Math.max(...mesh.positions.filter((_, index) => index % 3 === 1))).toBeCloseTo(1.05);
    expect(mesh.uv).toHaveLength(mesh.positions.length / 3 * 2);
    expect(fillerToCutlistRow(filler, [wall]).width).toBe(50);
    expect(scribedFillerDisplayMesh({ ...filler, scribed: false }, [wall])).toBeUndefined();
    expect(scribedFillerDisplayMesh(filler, [{ ...wall, hidden: true }])).toBeUndefined();
    expect(scribedFillerDisplayMesh(filler, [wall], [
      { id: 'door-1', wallId: wall.id, position: 500, width: 800, height: 2100 },
    ])).toBeUndefined();
  });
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

  it('keeps a rotated blank against a diagonal wall and leaves curved scribes rectangular', () => {
    const rotate = ({ x, y }: { x: number; y: number }) => ({
      x: (x - y) / Math.SQRT2,
      y: (x + y) / Math.SQRT2,
    });
    const diagonal = { ...wall, start: rotate(wall.start), end: rotate(wall.end) };
    const blank = { ...filler, position: rotate(filler.position), orientation: 45 };
    const box = fillerDisplayBox(blank);
    const mesh = scribedFillerDisplayMesh(blank, [diagonal])!;
    const projected = mesh.positions.flatMap((value, i) => i % 3 === 0
      ? [((value + mesh.positions[i + 2]!) * 1000 + box.x + box.z) / Math.SQRT2]
      : []);
    expect(Math.min(...projected)).toBeCloseTo(50);
    expect(Math.max(...projected)).toBeCloseTo(90);
    expect(scribedFillerDisplayMesh(blank, [{ ...diagonal, shape: 'arc', arc: { bulge: 150 } }])).toBeUndefined();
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
