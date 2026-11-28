import { describe, expect, it } from 'vitest';
import type { Module, Space } from '@lamna/types';
import {
  elevationModuleFill,
  pickElevationWall,
  projectElevationFeatures,
  projectElevationScene,
  projectModuleToWall,
  wallLen,
} from './elevationProjection';
import { autoDimensionElevation } from '@lamna/parametric';

const room: Space = {
  id: 'r1',
  name: 'K',
  walls: [{ id: 'w1', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, thickness: 100, height: 2700 }],
  modules: [
    {
      id: 'm1',
      type: 'base',
      x: 200,
      y: 50,
      width: 600,
      height: 720,
      depth: 580,
      thick: 18,
      shelves: 0,
      drawers: 0,
      material: 'mdf-18',
    },
  ],
  doors: [],
  windows: [],
};

describe('elevationProjection', () => {
  it('projects base module onto horizontal wall', () => {
    const wall = pickElevationWall(room)!;
    const proj = projectModuleToWall(room.modules[0]!, wall);
    expect(proj).not.toBeNull();
    expect(proj!.w).toBeGreaterThan(0);
    expect(proj!.h).toBe(720);
  });

  it('returns material-aware fill colors', () => {
    expect(elevationModuleFill({ type: 'base', material: 'laminate-walnut' })).toContain('120');
    expect(elevationModuleFill({ type: 'wall', material: 'mdf-18' })).toContain('255');
  });

  it('builds elevation thumb geometry for PDF parity proof (rev 13 P1)', () => {
    const wall = pickElevationWall(room)!;
    const projections = room.modules
      .map((m) => projectModuleToWall(m, wall))
      .filter((p): p is NonNullable<typeof p> => p != null);
    expect(projections).toHaveLength(1);
    const span = wallLen(wall);
    const svg = [
      `<svg viewBox="0 0 ${span} ${wall.height}">`,
      ...projections.map(
        (p) =>
          `<rect x="${p.x}" y="${wall.height - p.z - p.h}" width="${p.w}" height="${p.h}" fill="${elevationModuleFill(room.modules[0]!)}" />`
      ),
      '</svg>',
    ].join('');
    expect(svg).toContain('<rect');
    expect(svg).toContain('viewBox');
    expect(svg.length).toBeGreaterThan(80);
  });

  it('projects wardrobe solids (shelves + back) and jaali, then auto-dims', () => {
    const wardrobe: Module = {
      id: 'ward-1',
      type: 'custom',
      x: 200,
      y: 50,
      width: 900,
      height: 2100,
      depth: 600,
      thick: 18,
      shelves: 0,
      drawers: 0,
      material: 'BWR Ply',
      customPanelsRaw: [
        {
          id: 'p-back',
          type: 'back',
          name: 'Back Panel',
          copies: 1,
          thick: 18,
          width: 864,
          length: 2064,
          material: 'BWR Ply',
          f: '',
          b: '',
          l: '',
          r: '',
        },
        {
          id: 'p-shelf-lo',
          type: 'shelf',
          name: 'Low Shelf',
          copies: 1,
          thick: 18,
          width: 864,
          length: 582,
          material: 'BWR Ply',
          f: '',
          b: '',
          l: '',
          r: '',
        },
        {
          id: 'p-shelf-mid',
          type: 'shelf',
          name: 'Mid Shelf',
          copies: 1,
          thick: 18,
          width: 864,
          length: 582,
          material: 'BWR Ply',
          f: '',
          b: '',
          l: '',
          r: '',
        },
      ],
      csgOps: [{ id: 'jaali-1', op: 'subtract', toolRef: { kind: 'module', entityId: 'cut-1' } }],
    };
    const cutter: Module = {
      id: 'cut-1',
      type: 'open',
      x: 350,
      y: 50,
      width: 200,
      height: 400,
      depth: 80,
      thick: 18,
      shelves: 0,
      drawers: 0,
      material: 'cutter',
    };
    const elevRoom: Space = {
      id: 'r-elev',
      name: 'K',
      walls: room.walls,
      modules: [wardrobe, cutter],
      doors: [{ id: 'd1', wallId: 'w1', position: 1300, width: 900, height: 2100 }],
      windows: [],
    };
    const wall = pickElevationWall(elevRoom)!;
    const features = projectElevationFeatures(elevRoom, wall);
    const panels = features.filter((f) => f.kind === 'panel');
    expect(panels.some((f) => f.name === 'Back Panel')).toBe(true);
    expect(panels.filter((f) => f.role === 'shelf')).toHaveLength(2);
    expect(features.some((f) => f.kind === 'jaali' && f.w > 0 && f.h > 0)).toBe(true);
    expect(features.some((f) => f.kind === 'opening')).toBe(true);

    const carcass = projectModuleToWall(wardrobe, wall)!;
    const shelfZs = panels.filter((f) => f.role === 'shelf').map((f) => f.z + f.h / 2);
    const dims = autoDimensionElevation({
      wallLength: wallLen(wall),
      wallHeight: wall.height ?? 2700,
      modules: [{ x: carcass.x, w: carcass.w, z: carcass.z, h: carcass.h, shelfZs }],
      openings: features
        .filter((f) => f.kind === 'opening')
        .map((f) => ({ x: f.x, w: f.w, z: f.z, h: f.h })),
    });
    expect(dims.filter((d) => d.kind === 'shelf').length).toBeGreaterThanOrEqual(2);
    expect(dims.length).toBeGreaterThanOrEqual(8);
  });

  it('projects bound shutter moulding as a profile feature', () => {
    const wardrobe: Module = {
      id: 'ward-1',
      type: 'custom',
      x: 200,
      y: 50,
      width: 900,
      height: 2100,
      depth: 600,
      thick: 18,
      shelves: 0,
      drawers: 0,
      material: 'BWR Ply',
      customPanelsRaw: [
        {
          id: 'p-shutter',
          type: 'shutter',
          name: 'Shutter',
          copies: 1,
          thick: 18,
          width: 864,
          length: 2064,
          widthExpr: 'width - 2*thick',
          lengthExpr: 'height - 2*thick',
          material: 'BWR Ply',
          f: '',
          b: '',
          l: '',
          r: '',
        },
      ],
    };
    const elevRoom: Space = {
      id: 'r-mould',
      name: 'K',
      walls: room.walls,
      modules: [wardrobe],
      sweepSolids: [
        {
          id: 'sw-mould',
          profileId: 'ogee',
          profileSizeMm: 20,
          path: [
            { x: 0, y: 0 },
            { x: 1, y: 0 },
            { x: 1, y: 1 },
            { x: 0, y: 1 },
          ],
          closedPath: true,
          bindTo: { kind: 'panel', moduleId: 'ward-1', panelId: 'p-shutter', face: 'front' },
        },
      ],
    };
    const features = projectElevationFeatures(elevRoom, pickElevationWall(elevRoom)!);
    expect(features.some((f) => f.kind === 'profile' && f.h > 1000)).toBe(true);
  });

  it('projects shutter-face grooves onto elevation (D1)', () => {
    const wardrobe: Module = {
      id: 'ward-1',
      type: 'custom',
      x: 200,
      y: 50,
      width: 900,
      height: 2100,
      depth: 600,
      thick: 18,
      shelves: 0,
      drawers: 0,
      material: 'BWR Ply',
      shutterFace: {
        grooveWidthMm: 6,
        regions: [
          { id: 'g-h', kind: 'groove', poly: [{ x: 0, y: 0.5 }, { x: 1, y: 0.5 }] },
          { id: 'g-v', kind: 'groove', poly: [{ x: 0.5, y: 0 }, { x: 0.5, y: 1 }] },
        ],
      },
      customPanelsRaw: [
        {
          id: 'p-shutter',
          type: 'shutter',
          name: 'Shutter',
          copies: 1,
          thick: 18,
          width: 100,
          length: 100,
          widthExpr: 'width - 2*thick',
          lengthExpr: 'height - 2*thick',
          material: 'BWR Ply',
          f: '',
          b: '',
          l: '',
          r: '',
        },
      ],
    };
    const elevRoom: Space = {
      id: 'r-groove',
      name: 'K',
      walls: room.walls,
      modules: [wardrobe],
    };
    const features = projectElevationFeatures(elevRoom, pickElevationWall(elevRoom)!);
    expect(features.filter((f) => f.kind === 'groove')).toHaveLength(2);
    const host = pickElevationWall(elevRoom)!;
    const route = features.find(f => f.name === 'g-h')!.path!;
    expect(route).toHaveLength(2);
    expect(route[1]![0] - route[0]![0]).toBeCloseTo(864);
    expect(route[1]![1]).toBeCloseTo(route[0]![1]);
    const reverse = projectElevationFeatures(elevRoom, { ...host, start: host.end, end: host.start });
    const other = reverse.find(f => f.name === 'g-h')!.path!;
    for (const [i, point] of route.entries()) {
      expect(other[i]![0]).toBeCloseTo(wallLen(host) - point[0]);
      expect(other[i]![1]).toBeCloseTo(point[1]);
    }

  });

  it('one-click elevation scene includes hardware centre dims (D4)', () => {
    const { dims } = projectElevationScene(room, pickElevationWall(room)!);
    expect(dims.some((d) => d.kind === 'hardware')).toBe(true);
    expect(dims.filter((d) => d.kind === 'hardware').length).toBeGreaterThanOrEqual(4);
    expect(dims.some((d) => d.kind === 'overall')).toBe(true);
    expect(dims.some((d) => d.kind === 'module')).toBe(true);
  });

  it('unrolls arc-wall length for elevation overall (D5)', () => {
    const arc: Space['walls'][number] = {
      id: 'arc-w',
      start: { x: 0, y: 0 },
      end: { x: 2000, y: 0 },
      thickness: 100,
      height: 2700,
      shape: 'arc',
      arc: { bulge: 400 },
    };
    const chord = Math.hypot(2000, 0);
    expect(wallLen(arc)).toBeGreaterThan(chord);
  });
});

