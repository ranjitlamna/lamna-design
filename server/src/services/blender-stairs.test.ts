import { expect, it } from 'vitest';
import type { Stair } from '@lamna/types';
import { computeStair } from '@lamna/parametric';
import { projectStateToScene } from './blender-renderer.js';

const base: Stair = { id: 'stair', kind: 'straight', position: { x: 1300, y: 200 },
  orientation: 90, width: 880, steps: 8, treadDepth: 270, riserHeight: 175,
  railing: { sides: 'both', height: 910, style: 'horizontal-cable' }, stringerStyle: 'closed' };

it.each(['straight', 'L', 'U', 'spiral'] as const)('exports visible %s geometry in the native scene', kind => {
  const stair = { ...base, kind };
  const room = projectStateToScene(JSON.stringify({ rooms: [{ id: 'room', stairs: [stair,
    { ...base, id: 'hidden', hidden: true }, { ...base, id: 'bad', width: 0 }] }] })).rooms[0]!;
  const shared = computeStair(stair);
  expect(room.stairs).toHaveLength(1);
  expect(room.stairs![0]).toMatchObject({ id: stair.id, riserHeight: stair.riserHeight,
    railing: stair.railing, stringerStyle: stair.stringerStyle, treads: shared.treads, railPath: shared.railPath });
  expect(room.stairs![0]!.treads.filter(t => t.isLanding)).toHaveLength(kind === 'L' || kind === 'U' ? 1 : 0);
  expect(room.stairs![0]!.treads.filter(t => !t.isLanding).every(t => t.front?.length === 3)).toBe(true);
});

it('puts straight rails across the tread width and omits stair data entirely from other rooms', () => {
  const [a,b] = projectStateToScene(JSON.stringify({ rooms: [{ id: 'one', stairs: [base] }, { id: 'two' }] })).rooms;
  const paths = a!.stairs![0]!.railPath;
  expect(paths.left[0]!.p).toEqual(base.position);
  expect(paths.right[0]!.p.x).toBeCloseTo(base.position.x - base.width);
  expect(paths.right[0]!.p.y).toBeCloseTo(base.position.y);
  expect(b).not.toHaveProperty('stairs');
});

it('exports triangulated coverage around a linked stair only for its landing floor', () => {
  const corners = [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3500 }, { x: 0, y: 3500 }];
  const walls = corners.map((start, i) => ({ id: 'wall-' + i, start, end: corners[(i + 1) % 4], height: 2700, thickness: 120 }));
  const upper = { id: 'landing', walls };
  const lower = { id: 'entrance', walls, stairs: [{ ...base, toFloorId: 'upper' }] };
  const scene = projectStateToScene(JSON.stringify({
    activeFloorId: 'upper', rooms: [upper], floors: [
      { id: 'lower', rooms: [lower] }, { id: 'upper', rooms: [upper] },
    ],
  }));
  const [landing, entrance] = scene.rooms;
  expect(landing?.floorOutline).toEqual(corners);
  const coverage = landing?.floorCoverage?.[0];
  expect(coverage).toBeDefined();
  const { positions, indices } = coverage!;
  let area = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i]! * 2, b = indices[i + 1]! * 2, c = indices[i + 2]! * 2;
    area += Math.abs((positions[b]! - positions[a]!) * (positions[c + 1]! - positions[a + 1]!)
      - (positions[b + 1]! - positions[a + 1]!) * (positions[c]! - positions[a]!)) / 2;
  }
  expect(area).toBeCloseTo(4000 * 3500 - base.width * base.treadDepth * base.steps);
  expect(entrance?.floorCoverage).toBeUndefined();
});
