import { describe, expect, it } from 'vitest';
import type { Space } from '@lamna/types';
import { arcGeometry, autoDimensionWall, wallLength, wallPointAtDistance } from '@lamna/parametric';
import { applyConnectedWallEdit, splitPartition } from './sharedPartition';

describe('applyConnectedWallEdit', () => {
  const wall = (id: string, x1: number, y1: number, x2: number, y2: number) => ({
    id, start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: 150, height: 2700,
  });
  const kitchen: Space = {
    id: 'A', name: 'Kitchen', modules: [],
    walls: [wall('east', 5000, 0, 5000, 4000), wall('stem', 2400, 850, 5000, 2150)],
  };
  const study: Space = {
    id: 'B', name: 'Study', modules: [],
    walls: [wall('west', 5000, 4000, 5000, 0), wall('north', 5000, 0, 8500, 0)],
  };

  it.each([1000, -1000, 3500, -3500])('preserves a split curve and its reversed shared copy for bulge %i', bulge => {
    const arc = { ...wall('bow', 0, 0, 4000, 3000), shape: 'arc' as const, arc: { bulge } };
    const reversed = { ...arc, id: 'other', start: arc.end, end: arc.start, arc: { bulge: -bulge } };
    const rooms = [{ ...kitchen, walls: [arc] }, { ...study, walls: [reversed] }].map(room => ({
      ...room, dimensions: autoDimensionWall(room.walls[0]!).map(dim => ({ ...dim, id: 'overall-' + room.id })),
    }));
    const cut = wallLength(arc) * 0.74;
    let id = 0;
    const result = splitPartition(rooms, kitchen.id, arc.id, cut, () => String(++id));
    if ('error' in result) throw Error(result.error);
    for (const [i, room] of result.rooms.entries()) {
      const original = rooms[i]!.walls[0]!;
      const offset = i ? wallLength(arc) - cut : cut;
      expect(wallLength(room.walls[0]!)).toBeCloseTo(offset, 6);
      for (const [j, segment] of room.walls.entries()) {
        const chain = room.dimensions!.filter(d => d.autoWallId === segment.id);
        expect(chain).toHaveLength(1);
        expect(chain[0]!.label).toBe(wallLength(segment).toFixed(1));
        expect(arcGeometry(segment)!.radius).toBeCloseTo(arcGeometry(original)!.radius, 6);
        for (const fraction of [0, 0.5, 1]) {
          const distance = fraction * wallLength(segment);
          const sampled = wallPointAtDistance(segment, distance);
          const reference = wallPointAtDistance(original, distance + (j ? offset : 0));
          expect(sampled.x).toBeCloseTo(reference.x, 6);
          expect(sampled.y).toBeCloseTo(reference.y, 6);
        }
      }
    }
  });

  it('splits both copies of a reversed partition and retains their independent opening set-outs', () => {
    const a = { ...kitchen, doors: [{ id: 'd', wallId: 'east', position: 1500, width: 800, height: 2100 }] };
    const b = { ...study, windows: [{ id: 'w', wallId: 'west', position: 3100, width: 600, height: 1000 }] };
    let id = 0;
    const run = (at: number) => splitPartition([a,b], a.id, 'east', at, () => 'part' + (++id));
    expect(run(1800)).toHaveProperty('error');
    expect(run(600)).toHaveProperty('error'); // Opposite room window crosses the station.
    const result = run(1000);
    if ('error' in result) throw Error(result.error);
    const [first, second] = result.rooms;
    expect(first!.doors![0]).toMatchObject({ wallId: first!.walls[1]!.id, position: 500 });
    expect(second!.windows![0]).toMatchObject({ wallId: second!.walls[1]!.id, position: 100 });
    expect(first!.walls[1]!.start).toEqual(second!.walls[1]!.start);
    expect(first!.walls.map(w => w.drawingWallIndex)).toEqual([0,2,1]);
    expect(a.walls).toHaveLength(2);
  });

  it('intersects an oblique stem on its surveyed line and closes the adjoining room corner', () => {
    const next = [wall('east', 4300, 0, 4300, 4000), kitchen.walls[1]!];
    const result = applyConnectedWallEdit([kitchen, study], 'A', next);
    if ('error' in result) throw Error(result.error);
    expect(result.rooms[0]!.walls[1]!.end).toEqual({ x: 4300, y: 1800 });
    expect(result.rooms[1]!.walls[0]!.end).toEqual({ x: 4300, y: 0 });
    expect(result.rooms[1]!.walls[1]!.start).toEqual({ x: 4300, y: 0 });
    expect(result.rooms[1]!.walls[1]!.end).toEqual({ x: 8500, y: 0 });
    expect(study.walls[1]!.start.x).toBe(5000);
  });

  it('refuses the full edit if the neighbouring room has a conflicting length lock', () => {
    const locked: Space = { ...study, constraints: [{ id: 'width', kind: 'lockDim', refs: ['north'], value: 3500 }] };
    expect(applyConnectedWallEdit([kitchen, locked], 'A', [wall('east', 4300, 0, 4300, 4000), kitchen.walls[1]!]))
      .toEqual({ error: expect.stringContaining('Study') });
    expect(study.walls[0]!.start.x).toBe(5000);
  });

  it('refuses to push a door through the end even if its start jamb still fits', () => {
    const room: Space = { ...kitchen, walls: [wall('north', 0, 0, 5000, 0)],
      doors: [{ id: 'leaf', wallId: 'north', width: 900, height: 2100, position: 3200 }] };
    expect(applyConnectedWallEdit([room], 'A', [wall('north', 0, 0, 3500, 0)]))
      .toEqual({ error: expect.stringContaining('opening') });
    expect(room.walls[0]!.end.x).toBe(5000);
  });

  it('moves a curved shared wall with its openings and intersects a straight stem on the finite arc', () => {
    const host = { ...wall('bow', 0, 0, 5000, 0), shape: 'arc' as const, arc: { bulge: 500 } };
    const other = { ...host, id: 'twin', start: host.end, end: host.start, arc: { bulge: -500 } };
    const a: Space = { ...kitchen, walls: [host, wall('tee', 2500, -900, 2500, 500)],
      doors: [{ id: 'entry', wallId: host.id, position: 400, width: 800, height: 2100 }] };
    const b: Space = { ...study, walls: [other], windows: [{ id: 'glass', wallId: other.id, position: 1100, width: 600, height: 1000 }] };
    const moved = { ...host, start: { x: 100, y: 250 }, end: { x: 5100, y: 250 } };
    const result = applyConnectedWallEdit([a,b], a.id, [moved,a.walls[1]!]);
    if ('error' in result) throw Error(result.error);
    const [one,two] = result.rooms;
    expect(one!.doors![0].position).toBe(400);
    expect(two!.windows![0].position).toBe(1100);
    expect(two!.walls[0]!.start).toEqual(moved.end);
    const joint = one!.walls[1]!.end;
    expect(joint.x).toBeCloseTo(2500);
    expect(joint.y).toBeCloseTo(250 - 6000 + Math.sqrt(6500 ** 2 - 100 ** 2), 6);
  });

  it('refuses a rotation that would project a window into a door', () => {
    const host = wall('host', 0, 0, 5000, 0);
    const room: Space = { ...kitchen, walls: [host],
      doors: [{ id: 'door', wallId: host.id, position: 1000, width: 800, height: 2100 }],
      windows: [{ id: 'win', wallId: host.id, position: 2000, width: 500, height: 1100, sillHeight: 850 }] };
    expect(applyConnectedWallEdit([room], room.id, [{ ...host, end: { x: 2500, y: 4330.127 } }]))
      .toEqual({ error: expect.stringContaining('overlaps') });
  });

  it('lengthens the reversed copy and keeps the opening in world space', () => {
    const rooms: Space[] = [
      {
        id: 'kitchen',
        name: 'Kitchen',
        walls: [{ id: 'w1', start: { x: 0, y: 0 }, end: { x: 5000, y: 0 }, thickness: 100, height: 2700 }],
        modules: [],
        doors: [{ id: 'd1', wallId: 'w1', position: 900, width: 900, height: 2100 }],
      },
      {
        id: 'living',
        name: 'Living',
        walls: [{ id: 'w-share', start: { x: 4000, y: 0 }, end: { x: 0, y: 0 }, thickness: 100, height: 2700 }],
        modules: [],
        windows: [{ id: 'win1', wallId: 'w-share', position: 500, width: 1200, height: 1200, sillHeight: 900 }],
      },
    ];
    const next = rooms[0]!.walls[0]!;
    rooms[0]!.walls = [{ ...next, end: { x: 4000, y: 0 } }];
    const result = applyConnectedWallEdit(rooms, 'kitchen', [next]);
    if ('error' in result) throw Error(result.error);
    const updated = result.rooms;
    const twin = updated[1]!.walls[0]!;
    expect(twin.start).toEqual({ x: 5000, y: 0 });
    expect(twin.end).toEqual({ x: 0, y: 0 });
    // Window was 500 mm back from x=4000, so world x stays 3500. New start is x=5000.
    expect(updated[1]!.windows?.[0]?.position).toBeCloseTo(1500, 5);
    expect(updated[0]!.doors?.[0]?.position).toBe(900);
  });
});
