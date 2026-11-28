import { describe, expect, it } from 'vitest';
import { emitDxf } from './emit.js';
import { apartmentEndpoints, buildWorktopFromModules, measuredApartment, withWindowPosition } from '@lamna/parametric';
import { firstSitePlotPolygon, parseDxf, dxfToSpace } from './parse.js';
import type { DesignState } from '@lamna/types';

let counter = 0;
const id = (p: string) => `${p}-${++counter}`;

const baseState = (): DesignState => ({
  designName: 'Test',
  rooms: [
    {
      id: 'room-1',
      name: 'Kitchen',
      walls: [
        { id: 'w-1', start: { x: 0, y: 0 }, end: { x: 5000, y: 0 }, height: 2700, thickness: 100 },
        { id: 'w-2', start: { x: 5000, y: 0 }, end: { x: 5000, y: 4000 }, height: 2700, thickness: 100 },
      ],
      modules: [
        {
          id: 'm-1',
          type: 'base',
          x: 100,
          y: 100,
          width: 600,
          depth: 580,
          height: 720,
          thick: 18,
          shelves: 1,
          drawers: 0,
          material: 'mdf-18',
          orientation: 0,
        },
      ],
      doors: [{ id: 'd-1', wallId: 'w-1', position: 800, width: 900, height: 2100 }],
    },
  ],
});

describe('dxf — round trip', () => {
  it('exports exact corner arcs only while the template still describes the saved opening', () => {
    const state = baseState(), room = state.rooms[0]!, mod = room.modules[0]!;
    mod.worktopCutout = { reference: 'R24', width: 400, depth: 300, radiusMm: 24 };
    const top = { ...buildWorktopFromModules([mod])!, id: 'slab', sourceModuleIds: [mod.id] };
    room.worktops = [top];
    const quarterArcs = (file: string) => file.split('\n42\n' + String(-Math.tan(Math.PI / 8)) + '\n').length - 1;
    expect(quarterArcs(emitDxf(state))).toBe(4);
    top.cutouts![0]![0]!.x += 1;
    expect(quarterArcs(emitDxf(state))).toBe(0);
  });

  it.each([1000, -1000, 3500, -3500])('retains wall endpoints and signed sagitta %i in a classic polyline', bulge => {
    const state = baseState();
    const wall = { ...state.rooms[0]!.walls[0]!, shape: 'arc' as const, arc: { bulge } };
    state.rooms[0]!.walls = [wall];
    const parsed = parseDxf(emitDxf(state));
    expect(parsed.walls).toHaveLength(1);
    expect(parsed.walls[0]!.arc?.bulge).toBeCloseTo(bulge, 6);
    expect(parsed.walls[0]!.end.x).toBe(wall.end.x);
  });

  it('emits walls + modules + dimensions and parses walls back', () => {
    const dxf = emitDxf(baseState());
    expect(dxf).toContain('SECTION');
    expect(dxf).toContain('ENTITIES');
    expect(dxf).toContain('LMN_WALLS');
    expect(dxf).toContain('LMN_CABINETS');
    expect(dxf).toContain('POLYLINE');
    expect(dxf).not.toContain('LWPOLYLINE');

    const parsed = parseDxf(dxf);
    // Two walls + door opening on the wall layer.
    expect(parsed.walls.length).toBeGreaterThanOrEqual(2);
    // Module footprint -> 1 cabinet + 4 polyline edges as stray context.
    expect(parsed.modules).toHaveLength(1);
    const mod = parsed.modules[0]!;
    expect(mod.width).toBeCloseTo(600);
    expect(mod.depth).toBeCloseTo(580);
    expect(mod.x).toBeCloseTo(100);
    expect(mod.y).toBeCloseTo(100);
  });

  it('emits only supplied rooms so workscope-filtered state hides bedroom (E6)', () => {
    const kitchen = baseState().rooms[0]!;
    const both: DesignState = {
      designName: 'Two rooms',
      rooms: [
        kitchen,
        {
          id: 'room-2',
          name: 'Bedroom',
          walls: [{ id: 'w-b', start: { x: 6000, y: 0 }, end: { x: 9000, y: 0 }, height: 2700, thickness: 100 }],
          modules: [],
        },
      ],
    };
    const full = emitDxf(both);
    expect(full).toContain('6000');
    const scoped = emitDxf({ ...both, rooms: [kitchen] });
    expect(scoped).toContain('5000');
    expect(scoped).not.toContain('6000');
    expect(scoped).not.toContain('9000');
  });

  it('embeds display unit in HEADER $COMMENT and dimension TEXT when requested', () => {
    const state: DesignState = {
      ...baseState(),
      rooms: [
        {
          ...baseState().rooms[0]!,
          dimensions: [{ id: 'dim-1', start: { x: 0, y: 0 }, end: { x: 1000, y: 0 } }],
        },
      ],
    };
    const dxf = emitDxf(state, { displayLengthUnit: 'cm' });
    expect(dxf).toContain('$COMMENT');
    expect(dxf).toContain('dimension labels: cm');
    expect(dxf).toContain('100 cm');
  });

  it('preserves wall coordinates within float tolerance', () => {
    const dxf = emitDxf(baseState());
    const parsed = parseDxf(dxf);
    const ww1 = parsed.walls.find((w) => w.start.x === 0 && w.start.y === 0);
    expect(ww1).toBeDefined();
    expect(ww1!.end.x).toBeCloseTo(5000);
    expect(ww1!.end.y).toBeCloseTo(0);
  });

  it('AIA layer convention emits A-WALL / A-FURN / A-ROOM and round-trips walls + cabinets', () => {
    const dxf = emitDxf(baseState(), { layerConvention: 'aia' });
    expect(dxf).toContain('A-WALL');
    expect(dxf).toContain('A-DOOR');
    expect(dxf).toContain('A-GLAZ');
    expect(dxf).toContain('A-FURN');
    expect(dxf).toContain('A-DIMS');
    expect(dxf).toContain('A-ROOM');
    expect(dxf).toMatch(/Kitchen/);

    const parsed = parseDxf(dxf);
    expect(parsed.walls.length).toBeGreaterThanOrEqual(2);
    expect(parsed.modules).toHaveLength(1);
  });

  it('useLayerNamesAsTags maps entities to design layer names (rev 16 P2)', () => {
    const dxf = emitDxf(baseState(), { useLayerNamesAsTags: true });
    expect(dxf).toContain('Walls');
    expect(dxf).toContain('Cabinets');
    expect(dxf).not.toMatch(/\n8\nLMN_WALLS\n/);
  });

  it('captures closed LWPOLYLINE on site/plot layer for world.plotPolygon', () => {
    const dxf = `0
SECTION
2
HEADER
0
ENDSEC
0
SECTION
2
ENTITIES
0
LWPOLYLINE
8
SITE_BOUNDARY
70
1
10
0
20
0
10
10000
20
0
10
10000
20
8000
10
0
20
8000
0
ENDSEC
0
EOF
`;
    const parsed = parseDxf(dxf);
    const poly = firstSitePlotPolygon(parsed);
    expect(poly).not.toBeNull();
    expect(poly!.length).toBe(4);
    expect(poly![0]).toEqual({ x: 0, y: 0 });
  });

  it('dxfToSpace produces a Lamna-shaped Space', () => {
    const dxf = emitDxf(baseState());
    counter = 0;
    const space = dxfToSpace(dxf, { name: 'From DXF', idFactory: () => id('imp') });
    expect(space.name).toBe('From DXF');
    expect(space.walls.length).toBeGreaterThanOrEqual(2);
    expect(space.modules).toHaveLength(1);
    expect(space.modules[0]!.material).toBe('mdf-18');
  });

  it('imports dimension LINE + TEXT from dim layers into Space.dimensions', () => {
    const dxf = `0
SECTION
2
HEADER
0
ENDSEC
0
SECTION
2
ENTITIES
0
LINE
8
LMN_DIMS
10
0
20
0
11
3000
21
0
0
TEXT
8
LMN_DIMS
10
1500
20
0
40
80
1
3000 mm
0
ENDSEC
0
EOF
`;
    const parsed = parseDxf(dxf);
    expect(parsed.dimensionHints.length).toBeGreaterThanOrEqual(1);
    counter = 0;
    const space = dxfToSpace(dxf, { name: 'Dims', idFactory: () => id('imp') });
    expect(space.dimensions?.length).toBe(1);
    expect(space.dimensions![0]!.end.x).toBeCloseTo(3000);
    expect(space.dimensions![0]!.label).toMatch(/3000/);
  });

  it('parses HATCH boundary vertices into hatchLoops → drafts', () => {
    const dxf = `0
SECTION
2
HEADER
0
ENDSEC
0
SECTION
2
ENTITIES
0
HATCH
8
A-ANNO
10
0
20
0
10
1000
20
0
10
1000
20
1000
10
0
20
1000
0
ENDSEC
0
EOF
`;
    const parsed = parseDxf(dxf);
    expect(parsed.hatchLoops.length).toBe(1);
    expect(parsed.hatchLoops[0]!.points.length).toBeGreaterThanOrEqual(3);
    counter = 0;
    const space = dxfToSpace(dxf, { name: 'H', idFactory: () => id('imp') });
    expect(space.drafts?.length).toBe(1);
    expect(space.drafts![0]!.kind).toBe('polyline');
  });

  it('names unsupported entities and a non-millimetre unit header', () => {
    const parsed = parseDxf(`0\nSECTION\n2\nHEADER\n9\n$INSUNITS\n70\n1\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n0\nCIRCLE\n8\n0\n10\n0\n20\n0\n40\n10\n0\nENDSEC\n0\nEOF\n`);
    expect(parsed.unsupported).toEqual([{ type: 'CIRCLE', layer: '0' }]);
    expect(parsed.unitAssumption).toContain('$INSUNITS 1');
  });

  it('keeps the measured apartment in millimetres, including the column and a moved window', () => {
    const home = measuredApartment();
    const dxf = emitDxf(home);
    const parsed = parseDxf(dxf);
    expect(parsed.unitAssumption).toContain('$INSUNITS 4');
    const ends = [...parsed.walls, ...parsed.strayLines.map(line => ({
      start: { x: line.x1, y: line.y1 }, end: { x: line.x2, y: line.y2 },
    }))];
    const near = (x: number, y: number) => ends.some(line =>
      [line.start, line.end].some(point => Math.hypot(point.x - x, point.y - y) < 0.5));
    for (const point of apartmentEndpoints(home).filter(item => item.floorId === 'f1')) {
      expect(near(point.x, point.y), point.name).toBe(true);
    }
    const upstairs = { ...home, rooms: home.floors?.find(floor => floor.id === 'f2')?.rooms ?? [] };
    const upper = parseDxf(emitDxf(upstairs));
    const upperEnds = upper.walls;
    for (const point of apartmentEndpoints(home).filter(item => item.floorId === 'f2')) {
      expect(upperEnds.some(line => [line.start, line.end].some(end => Math.hypot(end.x - point.x, end.y - point.y) < 0.5)), point.name).toBe(true);
    }
    const moved = withWindowPosition(home, 900);
    const movedEnds = parseDxf(emitDxf(moved)).strayLines;
    const window = apartmentEndpoints(moved).find(point => point.name === 'win-north:start')!;
    expect(movedEnds.some(line => Math.hypot(line.x1 - window.x, line.y1 - window.y) < 0.5 || Math.hypot(line.x2 - window.x, line.y2 - window.y) < 0.5)).toBe(true);
  });
});
