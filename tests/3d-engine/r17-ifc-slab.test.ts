import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Point2D, Space as Room, Wall } from '@lamna/types';
import { designToIfc } from '../../packages/parametric/src/ifcExport';
import { designFromRooms, rectRoom } from '../../fixtures/helpers';
import { openIfc, topFacePlanTriangles, type IfcModel } from './oracles/ifc';

/**
 * R-17 — IfcSlab footprint must equal the union of room footprints on the
 * floor (area + coverage), measured on web-ifc's tessellated slab body.
 */

type Tri = [[number, number], [number, number], [number, number]];

function polygonRoom(id: string, pts: Point2D[]): Room {
  const walls: Wall[] = pts.map((p, i) => ({
    id: `${id}-w${i}`,
    start: p,
    end: pts[(i + 1) % pts.length]!,
    height: 2700,
    thickness: 120,
  }));
  return { id, name: id, walls, modules: [] };
}

function roomArea(r: Room): number {
  let a = 0;
  for (const w of r.walls) a += w.start.x * w.end.y - w.end.x * w.start.y;
  return Math.abs(a) / 2;
}

function triArea([a, b, c]: Tri): number {
  return Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
}

function inTri(p: Point2D, [a, b, c]: Tri): boolean {
  const s = (u: [number, number], v: [number, number]) => (v[0] - u[0]) * (p.y - u[1]) - (v[1] - u[1]) * (p.x - u[0]);
  const d1 = s(a, b);
  const d2 = s(b, c);
  const d3 = s(c, a);
  const neg = d1 < 0 || d2 < 0 || d3 < 0;
  const pos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(neg && pos);
}

interface Layout {
  name: string;
  rooms: Room[];
  /** Points that must be on the slab. */
  inside: Point2D[];
  /** Points within the rooms' AABB that must NOT be on the slab. */
  outside: Point2D[];
}

const LAYOUTS: Layout[] = [
  {
    name: 'single rectangle',
    rooms: [rectRoom({ id: 'rect', name: 'Rect', originX: 0, originY: 0, width: 4200, depth: 3200 })],
    inside: [{ x: 300, y: 300 }, { x: 3900, y: 2900 }, { x: 2100, y: 1600 }],
    outside: [{ x: -300, y: 1600 }, { x: 4500, y: 1600 }],
  },
  {
    name: 'L-shaped room',
    rooms: [
      polygonRoom('L', [
        { x: 0, y: 0 },
        { x: 6000, y: 0 },
        { x: 6000, y: 3000 },
        { x: 3000, y: 3000 },
        { x: 3000, y: 5000 },
        { x: 0, y: 5000 },
      ]),
    ],
    inside: [{ x: 500, y: 500 }, { x: 5500, y: 2500 }, { x: 1500, y: 4500 }],
    outside: [{ x: 4500, y: 4000 }],
  },
  {
    name: 'two adjacent rooms',
    rooms: [
      rectRoom({ id: 'a', name: 'A', originX: 0, originY: 0, width: 4000, depth: 3000 }),
      rectRoom({ id: 'b', name: 'B', originX: 4000, originY: 0, width: 4000, depth: 3000 }),
    ],
    inside: [{ x: 2000, y: 1500 }, { x: 6000, y: 1500 }],
    outside: [{ x: 8500, y: 1500 }],
  },
  {
    name: 'disconnected rooms',
    rooms: [
      rectRoom({ id: 'p', name: 'P', originX: 0, originY: 0, width: 3000, depth: 3000 }),
      rectRoom({ id: 'q', name: 'Q', originX: 6000, originY: 0, width: 3000, depth: 3000 }),
    ],
    inside: [{ x: 1500, y: 1500 }, { x: 7500, y: 1500 }],
    outside: [{ x: 4500, y: 1500 }],
  },
];

describe.each(LAYOUTS)('R-17 IFC slab — $name', (layout) => {
  let ifc: IfcModel;
  let tris: Tri[];
  const expectedArea = layout.rooms.reduce((s, r) => s + roomArea(r), 0);

  beforeAll(async () => {
    ifc = await openIfc(designToIfc(designFromRooms(`R-17 ${layout.name}`, layout.rooms)));
    tris = ifc.idsOfType('IFCSLAB').flatMap((id) => {
      const m = ifc.mesh(id);
      return m ? topFacePlanTriangles(m) : [];
    });
  });
  afterAll(() => ifc?.close());

  it('emits at least one IfcSlab with tessellable geometry', () => {
    expect(ifc.idsOfType('IFCSLAB').length).toBeGreaterThan(0);
    expect(tris.length).toBeGreaterThan(0);
  });

  it('slab plan area equals total room area', () => {
    const slabArea = tris.reduce((s, t) => s + triArea(t), 0);
    expect(Math.abs(slabArea - expectedArea) / expectedArea).toBeLessThan(0.01);
  });

  it('slab covers every room interior and nothing outside the rooms', () => {
    for (const p of layout.inside) expect(tris.some((t) => inTri(p, t)), `inside ${JSON.stringify(p)}`).toBe(true);
    for (const p of layout.outside) expect(tris.some((t) => inTri(p, t)), `outside ${JSON.stringify(p)}`).toBe(false);
  });
});
