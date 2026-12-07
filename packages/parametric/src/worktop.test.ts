import { describe, expect, it } from 'vitest';
import { WorktopSchema, type Module } from '@lamna/types';
import { buildWorktopFromModules, buildWorktopRun, connectedBaseModules, matchesCutoutTemplate, refreshLinkedWorktops, roomWorktopBacksplashRegions, translateCabinetsWithWorktops, worktopBacksplashRegions } from './worktop.js';
import { wallFinishSlices, wallSolidChords } from './wallSolids.js';

it('fits the backsplash to a reversed wall and the slab top, respecting window openings and layer order', () => {
  const wall = { id: 'north', start: { x: 4000, y: 0 }, end: { x: 0, y: 0 }, height: 2700, thickness: 150 };
  const polygon = [{ x: 500, y: 75 }, { x: 2200, y: 75 }, { x: 2200, y: 675 }, { x: 500, y: 675 }];
  const top = WorktopSchema.parse({ id: 'stone', polygon, topZ: 900 });
  const boundary = [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, { x: 0, y: 3000 }];
  const island = { ...top, polygon: polygon.map(p => ({ ...p, y: p.y + 500 })) };
  const outside = { ...top, polygon: polygon.map(p => ({ ...p, y: -p.y })) };
  const regions = worktopBacksplashRegions(wall, [top, island, outside, { ...top, hidden: true }], boundary);
  expect(regions).toEqual([{ worktopId: 'stone', start: 1800, end: 3500,
    shapeMask: { u0: .45, u1: .875, v0: 900 / 2700, v1: 1500 / 2700 } }]);
  const upper = { ...base('upper', 500, 75, 800, 350), type: 'wall' as const, mountBottomMm: 1670 };
  const other = { ...upper, id: 'upper-b', x: 1300, width: 900 };
  const fit = (units: Module[]) => worktopBacksplashRegions(wall, [top], boundary, units)[0]!;
  expect(fit([upper, other]).cabinetBottom).toBe(1670);
  expect(fit([upper, other]).shapeMask.v1 * wall.height).toBeCloseTo(1670);
  expect(fit([upper, { ...other, y: 900 }]).cabinetBottom).toBeUndefined();
  expect(fit([upper, { ...other, mountBottomMm: 1400 }]).shapeMask.v1 * wall.height).toBeCloseTo(1400);
  const tilePattern = { tileWidth: 600, tileHeight: 300, grout: 2, color: '#ffffff' };
  const slices = wallSolidChords(wall, [], [{ id: 'window', wallId: wall.id, position: 2000, width: 1200, sillHeight: 1000, height: 1000 }])
    .flatMap(part => wallFinishSlices(part, wall, [{ wallId: wall.id, shapeMask: regions[0]!.shapeMask, tilePattern },
      { wallId: wall.id, tilePattern }], boundary));
  const splash = slices.filter(s => s.layer === 1);
  expect(splash.every(s => s.side === -1)).toBe(true);
  expect(splash.reduce((area, s) => area + s.width * (s.top - s.bottom), 0)).toBeCloseTo(1700 * 600 - 1200 * 500);
});

function base(id: string, x: number, y: number, width = 600, depth = 580): Module {
  return {
    id,
    type: 'base',
    x,
    y,
    width,
    height: 720,
    depth,
    thick: 18,
    shelves: 0,
    drawers: 0,
    material: 'BWP',
    catalogItemId: id.startsWith('sink') ? 'ksink-600' : 'kbase-600',
  };
}

it('joins adjacent automatic tops without replacing an authored top or bridging a cabinet gap', () => {
  const wall = { id: 'north', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, height: 2700, thickness: 150 };
  const boundary = [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, { x: 0, y: 3000 }];
  const covered = base('covered', 2050, 75);
  const top = WorktopSchema.parse({ id: 'authored', topZ: 890,
    polygon: [{ x: 2050, y: 75 }, { x: 2650, y: 75 }, { x: 2650, y: 655 }, { x: 2050, y: 655 }] });
  const modules = [base('a', 200, 75), base('b', 800, 75), base('gap', 1420, 75),
    covered, base('island', 1400, 1000)];
  const runs = roomWorktopBacksplashRegions(wall, { modules, worktops: [top] }, boundary);
  expect(runs.map(({ start, end }) => [start, end]).sort((a, b) => a[0]! - b[0]!))
    .toEqual([[200, 1400], [1420, 2020], [2050, 2650]]);
  expect(runs.find(run => run.worktopId === 'authored')?.shapeMask.v0).toBe(890 / 2700);
});

function inside(poly: { x: number; y: number }[], x: number, y: number): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    const cross = a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y || Number.EPSILON) + a.x;
    if (cross) hit = !hit;
  }
  return hit;
}

it('follows the clicked cabinet stock and joins only compatible support levels', () => {
  const spec = { material: 'Grey Quartz', thicknessMm: 30, edgeProfile: 'square' as const };
  const anchor: Module = { ...base('source', 0, 0), countertopSpec: spec,
    worktopCutout: { reference: 'S1', width: 420, depth: 400 } };
  const same = { ...base('same', 615, 0), countertopSpec: spec };
  const step = { ...base('step', 1215, 0), height: 760, countertopSpec: spec };
  const different = { ...base('different', 0, 580), countertopSpec: { ...spec, material: 'Granite' } };
  const room = { walls: [], modules: [anchor, same, step, different] };
  const result = buildWorktopRun(room, anchor, { material: 'White Quartz', thicknessMm: 40, edgeProfile: 'eased' })!;
  expect(result).toMatchObject({ material: 'Grey Quartz', thickness: 30, edgeProfile: 'square', sourceModuleIds: ['source', 'same'] });
  expect(result.cutouts).toHaveLength(1);
  expect(inside(result.polygon, 607, 300)).toBe(true);
  expect(inside(result.polygon, 400, 590)).toBe(false);
  expect(inside(result.polygon, 900, 590)).toBe(true);
  expect(result.outlineLocked).toBe(true);
  expect(result.topZ).toBe(buildWorktopFromModules([anchor], { thickness: 30 })!.topZ);
  const placed = { ...room, worktops: [{ ...result, id: 'placed' }] };
  expect(buildWorktopRun(placed, anchor)).toBeNull();
  const second = buildWorktopRun(placed, different)!;
  expect(second.sourceModuleIds).toEqual(['different']);
  expect(inside(second.polygon, 400, 570)).toBe(false);
  expect(inside(second.polygon, 400, 590)).toBe(true);
});

describe('buildWorktopFromModules', () => {
  it('rebuilds a continuous slab on a partial cabinet move and rejects a disconnected run', () => {
    const modules = [base('sink', 0, 0), base('right', 600, 0)];
    const top = { ...buildWorktopFromModules(modules)!, id: 'top', sourceModuleIds: ['sink','right'] };
    const room = { id: 'room', name: 'Kitchen', walls: [], modules, worktops: [top] };
    const partial = translateCabinetsWithWorktops(room, new Set(['right']), 10, 0);
    if ('error' in partial) throw Error(partial.error);
    expect(Math.max(...partial.worktops![0]!.polygon.map(p => p.x))).toBe(1230);
    expect(partial.worktops![0]!.cutouts).toEqual(top.cutouts);
    expect(translateCabinetsWithWorktops(room, new Set(['right']), 400, 0)).toHaveProperty('error');
    expect(room.modules[1]!.x).toBe(600);
  });
  it('retains a radiused opening referenced to two cabinet edges when the support grows', () => {
    const spec = { reference: 'R24', width: 482, depth: 372, leftMm: 112, backMm: 71, radiusMm: 24 };
    const mod = { ...base('sink-offset', 0, 0, 800, 600), orientation: 30, worktopCutout: spec };
    const hole = buildWorktopFromModules([mod])!.cutouts![0]!;
    expect(hole.length).toBeGreaterThan(16);
    expect(buildWorktopFromModules([{ ...mod, width: 900 }])!.cutouts![0]).toEqual(hole);
    expect(matchesCutoutTemplate([...hole].reverse(), mod)).toBe(true);
    expect(buildWorktopFromModules([{ ...mod, width: 580 }])).toBeNull();
    expect(buildWorktopFromModules([{ ...mod, worktopCutout: { ...spec, radiusMm: 200 } }])).toBeNull();
    expect(WorktopSchema.safeParse({ ...buildWorktopFromModules([mod]), id: 'top' }).success).toBe(true);
  });
  it('uses the referenced cut size after rotation and rejects a slab clipped through the appliance', () => {
    const hob = { ...base('hob', 2000, 1000, 900, 600), orientation: 30,
      worktopCutout: { reference: 'QA', width: 560, depth: 485 } };
    const slab = buildWorktopFromModules([hob])!;
    const opening = slab.cutouts![0]!;
    expect(matchesCutoutTemplate([...opening.slice(1), opening[0]!].reverse(), hob)).toBe(true);
    expect(buildWorktopFromModules([{ ...hob, width: 550 }])).toBeNull();
    const wall = { id: 'wall', start: { x: 1950, y: -1000 }, end: { x: 1950, y: 4000 }, thickness: 120, height: 2600 };
    expect(buildWorktopFromModules([hob], { room: { walls: [wall] } })).toBeNull();
  });
  it('keeps a straight run as one rectangle and an L as six sides', () => {
    const straight = buildWorktopFromModules([base('a', 0, 0), base('b', 600, 0)]);
    expect(straight?.polygon).toHaveLength(4);
    expect(inside(straight!.polygon, 300, 200)).toBe(true);

    const leg = buildWorktopFromModules([base('a', 0, 0), base('c', 0, 580, 580, 600)], { overhang: 0 });
    expect(leg?.polygon).toHaveLength(6);
    expect(inside(leg!.polygon, 100, 100)).toBe(true);
    expect(inside(leg!.polygon, 100, 800)).toBe(true);
    expect(inside(leg!.polygon, 590, 800)).toBe(false);
  });

  it.each([0, 30, 90])('preserves the corner return and rotated sink at %i degrees', orientation => {
    const a = orientation * Math.PI / 180;
    const world = (x:number,y:number) => [x*Math.cos(a)-y*Math.sin(a), x*Math.sin(a)+y*Math.cos(a)] as const;
    const corner = { ...base('corner',0,0,1050,900), type: 'corner' as const, orientation, catalogItemId: 'pack:kcorn-base-L-900' };
    const slab = buildWorktopFromModules([corner])!;
    expect(slab.polygon).toHaveLength(6);
    expect(inside(slab.polygon, ...world(610,610))).toBe(false);
    expect(inside(slab.polygon, ...world(590,610))).toBe(true);
    const island = { ...base('other',0,0,120,120), orientation, x: world(750,700)[0], y: world(750,700)[1] };
    expect(connectedBaseModules([corner,island],[corner])).toEqual([corner]);
    expect(buildWorktopFromModules([corner,island])).toBeNull();
    const sink = buildWorktopFromModules([{ ...base('sink-A',0,0), orientation }])!;
    expect(sink.cutouts?.[0]?.[0]?.x).toBeCloseTo(world(80,80)[0],5);
    expect(sink.cutouts?.[0]?.[0]?.y).toBeCloseTo(world(80,80)[1],5);
  });

  it('stops the overhang at a wall face and retains it at the exposed return', () => {
    const mod = { ...base('corner', 4125, 75, 1050, 900), orientation: 90, type: 'corner' as const, catalogItemId: 'pack:kcorn-base-L-900' };
    const east = { id:'east', start:{x:4200,y:0}, end:{x:4200,y:3000}, thickness:150, height:2700 };
    const north = { ...east, id:'north', start:{x:0,y:0}, end:east.start };
    const top = buildWorktopFromModules([mod], { room:{walls:[east,north]} })!;
    expect(top.polygon).toHaveLength(6);
    expect(Math.max(...top.polygon.map(p=>p.x))).toBe(4125);
    expect(Math.min(...top.polygon.map(p=>p.y))).toBe(75);
    expect(Math.max(...top.polygon.map(p=>p.y))).toBe(1145);
  });

  it('saves a sink cutout on a sink base and follows a touching run', () => {
    const sink = base('sink-1', 0, 0);
    const mid = base('mid', 600, 0);
    const far = base('far', 1200, 0);
    const run = connectedBaseModules([sink, mid, far], [sink]);
    expect(run.map((m) => m.id).sort()).toEqual(['far', 'mid', 'sink-1']);
    const wt = buildWorktopFromModules(run);
    expect(wt?.cutouts).toHaveLength(1);
    expect(wt?.cutouts?.[0]).toHaveLength(4);
    const saved = WorktopSchema.parse({ id: 'wt-sink', ...wt });
    expect(saved.cutouts).toEqual(wt?.cutouts);
    expect(saved.polygon.length).toBeGreaterThanOrEqual(4);
  });

  it('follows a moved base unless the outline was edited', () => {
    const a = base('a', 0, 0);
    const built = buildWorktopFromModules([a], { overhang: 0 });
    const tops = [{ id: 'wt', ...built!, sourceModuleIds: ['a'] }];
    const moved = refreshLinkedWorktops(tops, [{ ...a, x: 400 }], 'a');
    expect(moved?.[0]?.polygon[0]?.x).toBeGreaterThan(300);
    const locked = refreshLinkedWorktops([{ ...tops[0]!, outlineLocked: true }], [{ ...a, x: 400 }], 'a');
    expect(locked?.[0]?.polygon[0]?.x).toBe(tops[0]!.polygon[0]!.x);
  });
});
