import { describe, expect, it } from 'vitest';
import type { Wall } from '@lamna/types';
import { detachedInteriorJoints, solveConstraints } from './constraints.js';
import { autoDimensionWall, identifyLegacyDimensions, rebuildMeasuredWallDimensions, refreshDimensionsAfterWallEdit, replaceGeneratedDimensions } from './autoDim.js';
import type { Dimension } from '@lamna/types';

const rectangle = (): Wall[] => [
  { id: 'A', start: { x: 0, y: 0 }, end: { x: 5000, y: 0 }, thickness: 150, height: 2700 },
  { id: 'B', start: { x: 5000, y: 0 }, end: { x: 5000, y: 4000 }, thickness: 150, height: 2700 },
  { id: 'C', start: { x: 5000, y: 4000 }, end: { x: 0, y: 4000 }, thickness: 150, height: 2700 },
  { id: 'D', start: { x: 0, y: 4000 }, end: { x: 0, y: 0 }, thickness: 150, height: 2700 },
];

it('moves only the attached end of a survey tape and preserves it when rebuilding an opening chain', () => {
  const before = rectangle();
  const wall = before[0]!;
  const start = { x: 0, y: 250 };
  const tape: Dimension = { id: 'diagonal', start: wall.start, end: before[1]!.end,
    tape: { start: { wallId: wall.id, endpoint: 'start' } } };
  const after = [{ ...wall, start }, ...before.slice(1)];
  expect(refreshDimensionsAfterWallEdit([tape], before, after)).toEqual([{ ...tape, start }]);
  const freeTape = { ...tape, end: wall.end, tape: {} };
  expect(rebuildMeasuredWallDimensions([freeTape], wall)).toEqual([freeTape]);
});

it('keeps legacy measurements alongside a refreshed opening chain and retains unchanged IDs', () => {
  const wall = rectangle()[0]!;
  const generated = autoDimensionWall(wall, [{ id: 'door', wallId: wall.id, position: 500, width: 900, height: 2100 }])
    .map((d, i) => ({ ...d, id: 'next-' + i }));
  const { autoWallId: _owner, ...overall } = generated[0]!;
  const { autoWallId: _jambOwner, ...jamb } = generated[1]!;
  const partial = { ...jamb, id: 'site-mark' };
  expect(identifyLegacyDimensions([partial], generated)).toEqual([{ ...partial, tape: {} }]);
  const note = { ...jamb, id: 'written-note', label: 'Hold for site check' };
  const prior = [{ ...overall, id: 'old-overall' }, note];
  const result = replaceGeneratedDimensions(prior, generated);
  expect(result).toContainEqual({ ...note, tape: {} });
  expect(result).toContainEqual({ ...overall, id: 'old-overall', autoWallId: wall.id });
  const second = generated.map(d => ({ ...d, id: 'redo-' + d.id }));
  expect(replaceGeneratedDimensions(result, second)).toEqual(result);
});

function gap(walls: Wall[]): number {
  let max = 0;
  for (const wall of walls) {
    for (const other of walls) {
      if (other.id === wall.id) continue;
      const d = Math.hypot(wall.end.x - other.start.x, wall.end.y - other.start.y);
      if (d < 1) continue;
      const near =
        Math.hypot(wall.end.x - other.end.x, wall.end.y - other.end.y) < 1 ||
        Math.hypot(wall.start.x - other.start.x, wall.start.y - other.start.y) < 1 ||
        Math.hypot(wall.start.x - other.end.x, wall.start.y - other.end.y) < 1;
      if (!near && d < 2000) max = Math.max(max, 0);
    }
  }
  const joints = walls.map((w) => w.end);
  for (const joint of joints) {
    const hit = walls.some(
      (w) =>
        (Math.hypot(w.start.x - joint.x, w.start.y - joint.y) <= 0.1 && w.end !== joint) ||
        Math.hypot(w.start.x - joint.x, w.start.y - joint.y) <= 0.1,
    );
    if (!hit) max = Math.max(max, 800);
  }
  return max;
}

describe('lockDim keeps a closed room closed', () => {
  it('shortens wall A from 5000 to 4200 without an 800 mm gap', () => {
    const next = solveConstraints(rectangle(), [{ id: 'lock', kind: 'lockDim', refs: ['A'], value: 4200 }]);
    const A = next.find((w) => w.id === 'A')!;
    const B = next.find((w) => w.id === 'B')!;
    const C = next.find((w) => w.id === 'C')!;
    expect(Math.hypot(A.end.x - A.start.x, A.end.y - A.start.y)).toBeCloseTo(4200, 3);
    expect(A.end).toEqual({ x: 4200, y: 0 });
    expect(B.start).toEqual({ x: 4200, y: 0 });
    expect(B.end).toEqual({ x: 4200, y: 4000 });
    expect(C.start).toEqual({ x: 4200, y: 4000 });
    expect(gap(next)).toBe(0);
  });

  it('keeps a reversed wall closed by moving the drawn end', () => {
    const walls: Wall[] = [
      { id: 'A', start: { x: 5000, y: 0 }, end: { x: 0, y: 0 }, thickness: 150, height: 2700 },
      { id: 'B', start: { x: 0, y: 0 }, end: { x: 0, y: 4000 }, thickness: 150, height: 2700 },
      { id: 'C', start: { x: 0, y: 4000 }, end: { x: 5000, y: 4000 }, thickness: 150, height: 2700 },
      { id: 'D', start: { x: 5000, y: 4000 }, end: { x: 5000, y: 0 }, thickness: 150, height: 2700 },
    ];
    const next = solveConstraints(walls, [{ id: 'lock', kind: 'lockDim', refs: ['A'], value: 4200 }]);
    expect(next.find((w) => w.id === 'A')!.end).toEqual({ x: 800, y: 0 });
    expect(next.find((w) => w.id === 'B')!.start).toEqual({ x: 800, y: 0 });
    expect(next.find((w) => w.id === 'B')!.end).toEqual({ x: 800, y: 4000 });
    expect(next.find((w) => w.id === 'C')!.start).toEqual({ x: 800, y: 4000 });
    expect(gap(next)).toBe(0);
  });

  it('ignores thickness when closing a centreline joint', () => {
    const walls = rectangle().map((wall, index) => ({ ...wall, thickness: [100, 220, 80, 150][index]! }));
    const next = solveConstraints(walls, [{ id: 'lock', kind: 'lockDim', refs: ['A'], value: 4200 }]);
    expect(next.find((w) => w.id === 'B')!.start).toEqual({ x: 4200, y: 0 });
    expect(next.find((w) => w.id === 'B')!.thickness).toBe(220);
    expect(gap(next)).toBe(0);
  });

  it('does not join a corner that misses by half a millimetre', () => {
    const walls = rectangle();
    walls[1] = { ...walls[1]!, start: { x: 5000.5, y: 0 } };
    const next = solveConstraints(walls, [{ id: 'lock', kind: 'lockDim', refs: ['A'], value: 4200 }]);
    expect(next.find((w) => w.id === 'A')!.end).toEqual({ x: 4200, y: 0 });
    expect(next.find((w) => w.id === 'B')!.start).toEqual({ x: 5000.5, y: 0 });
  });

  it('does not pull an open wall that never shared the corner', () => {
    const stray: Wall = { id: 'S', start: { x: 100, y: 200 }, end: { x: 100, y: 800 }, thickness: 150, height: 2700 };
    const next = solveConstraints([...rectangle(), stray], [{ id: 'lock', kind: 'lockDim', refs: ['A'], value: 4200 }]);
    expect(next.find((w) => w.id === 'S')).toEqual(stray);
  });

  it('flags a mid-wall stem that the shortened host no longer reaches', () => {
    const host: Wall = { id: 'H', start: { x: 0, y: 0 }, end: { x: 5000, y: 0 }, thickness: 150, height: 2700 };
    const stem: Wall = { id: 'S', start: { x: 2500, y: 0 }, end: { x: 2500, y: 2000 }, thickness: 150, height: 2700 };
    const kept = solveConstraints([host, stem], [{ id: 'lock', kind: 'lockDim', refs: ['H'], value: 4200 }]);
    expect(detachedInteriorJoints([host, stem], kept)).toEqual([]);
    const lost = solveConstraints([host, stem], [{ id: 'lock', kind: 'lockDim', refs: ['H'], value: 2000 }]);
    expect(detachedInteriorJoints([host, stem], lost)).toEqual(['S']);
  });
});

describe('refreshDimensionsAfterWallEdit', () => {
  it('replaces the stale 5000 chain with 4200 and a 1404 mm last jamb', () => {
    const before = rectangle();
    const wall = before[0]!;
    const dims = autoDimensionWall(wall, [
      { id: 'd1', wallId: 'A', position: 1896, width: 900, height: 2100 },
    ]).map(
      (dim, i) => ({ ...dim, id: `dim-${i}` }),
    );
    const after = solveConstraints(before, [{ id: 'lock', kind: 'lockDim', refs: ['A'], value: 4200 }]);
    const refreshed = refreshDimensionsAfterWallEdit(dims, before, after);
    const lengths = refreshed.map((dim) => Math.hypot(dim.end.x - dim.start.x, dim.end.y - dim.start.y));
    expect(lengths[0]).toBeCloseTo(4200, 1);
    expect(lengths.map((n) => Math.round(n))).toEqual([4200, 1896, 900, 1404, 900]);
  });

  it('keeps a written note and leaves a dimension whose wall was deleted', () => {
    const before = rectangle();
    const note: Dimension = {
      id: 'note',
      start: { x: 0, y: 0 },
      end: { x: 5000, y: 0 },
      label: 'check site',
    };
    const orphan: Dimension = {
      id: 'orphan',
      start: { x: 0, y: 10 },
      end: { x: 800, y: 10 },
      label: '1200',
    };
    const after = solveConstraints(before, [{ id: 'lock', kind: 'lockDim', refs: ['A'], value: 4200 }]);
    const refreshed = refreshDimensionsAfterWallEdit([note, orphan], before, after);
    expect(refreshed.find((dim) => dim.id === 'note')!.label).toBe('check site');
    expect(refreshed.find((dim) => dim.id === 'note')!.end.x).toBeCloseTo(4200, 1);
    expect(refreshed.find((dim) => dim.id === 'orphan')).toEqual(orphan);
  });

  it('does not move a chain onto the next collinear wall', () => {
    const before: Wall[] = [
      { id: 'A', start: { x: 0, y: 0 }, end: { x: 3000, y: 0 }, thickness: 150, height: 2700 },
      { id: 'B', start: { x: 3000, y: 0 }, end: { x: 5000, y: 0 }, thickness: 150, height: 2700 },
    ];
    const dim: Dimension = { id: 'a', start: { x: 0, y: 0 }, end: { x: 3000, y: 0 } };
    const after = before.map((wall) =>
      wall.id === 'A' ? { ...wall, end: { x: 2800, y: 0 } } : wall,
    );
    const refreshed = refreshDimensionsAfterWallEdit([dim], before, after);
    expect(refreshed[0]!.end).toEqual({ x: 2800, y: 0 });
    expect(refreshed[0]!.end.x).not.toBe(5000);
  });

  it('rebuilds the opening chain when the door moves and keeps a written note', () => {
    const wall = rectangle()[0]!;
    const shortened = { ...wall, end: { x: 4200, y: 0 } };
    const generated = autoDimensionWall(shortened, [
      { id: 'd1', wallId: 'A', position: 1896, width: 900, height: 2100 },
    ]).map((dim, index) => ({ ...dim, id: `dim-${index}` }));
    const note: Dimension = { id: 'note', start: { x: 100, y: 0 }, end: { x: 400, y: 0 }, label: 'check site' };
    const rebuilt = rebuildMeasuredWallDimensions(
      [...generated, note],
      shortened,
      [{ id: 'd1', wallId: 'A', position: 1000, width: 900, height: 2100 }],
    );
    const lengths = rebuilt
      .filter((dim) => dim.id !== 'note')
      .map((dim) => Math.round(Math.hypot(dim.end.x - dim.start.x, dim.end.y - dim.start.y)));
    expect(lengths).toEqual([4200, 1000, 900, 2300, 900]);
    expect(rebuilt.find((dim) => dim.id === 'note')!.label).toBe('check site');
  });

  it('anchor start keeps the end and moves the start', () => {
    const walls = rectangle();
    const next = solveConstraints(walls, [{ id: 'c', kind: 'lockDim', refs: ['A'], value: 4200, anchor: 'start' }]);
    const a = next.find((w) => w.id === 'A')!;
    expect(a.end).toEqual({ x: 5000, y: 0 });
    expect(a.start.x).toBeCloseTo(800, 1);
    expect(a.start.y).toBeCloseTo(0, 1);
    const d = next.find((w) => w.id === 'D')!;
    expect(d.end.x).toBeCloseTo(800, 1);
  });
});
