import { describe, expect, it } from 'vitest';
import type { Module } from '@lamna/types';
import { panelsOf } from './panelsOf.js';
import { lCornerExtents, lCornerPlanPoints, placementDepthMm, slidingLeafTravel, slidingWardrobeLayout } from './carcassConstruction.js';
import { commitParametricFacePull } from './parametricFacePull.js';
import { generateCutlist, moduleToCutlist } from './engine.js';
import { buildStandardCarcass } from './carcass.js';
import { firstDrawingGeometryIssue, roomIssueConflicts } from './layoutConflicts.js';
import { operatingFitIssues } from './placementWarnings.js';
import { rowTrueAreaMm2, type ShapedCutlistRow } from './panelShape.js';
import { parseMachiningOps } from '@lamna/cutlist-engine';

const base: Module = {
  id: 'm1',
  type: 'base',
  x: 0,
  y: 0,
  width: 600,
  height: 720,
  depth: 560,
  thick: 18,
  shelves: 1,
  drawers: 0,
  material: 'White Laminate',
};

describe('carcass construction', () => {
  it('applies a panel finish to one board in the viewport and cutlist', () => {
    const unit: Module = { ...base, stockCore: 'BWR', panelFinishes: { left: { material: 'Oak', stockCore: 'HDHMR' } } };
    expect(panelsOf(unit).find(s => s.name === 'Left Panel')?.material).toBe('Oak');
    expect(panelsOf(unit).find(s => s.name === 'Right Panel')?.material).toBe(base.material);
    expect(moduleToCutlist(unit).find(s => s.panel === 'Left Panel')).toMatchObject({
      finishMaterial: 'Oak', stockCore: 'HDHMR',
    });
  });
  const splitWardrobe: Module = { ...base, width: 2400, height: 2400, depth: 600, shelves: 6, drawers: 4,
    catalogItemId: 'built-in:cab:ws-3t-2400x2400x600-3t', slidingFront: { systemSku: 'qa-kit' },
    backJoint: { fromLeftMm: 1180 }, faceFinish: { back: 'HDHMR 8' } };

  it('keeps both wardrobe skirtings on the specified stock, including an independent plinth override', () => {
    const cabinet: Module = { ...splitWardrobe, material: 'Satin Olive', stockCore: 'BWR' };
    const skirts = (unit: Module) => moduleToCutlist(unit).filter(row => row.panel.endsWith('Skirting'));
    expect(skirts(cabinet).map(r => [r.panel, r.stockCore, r.material])).toEqual([
      ['Front Skirting', 'BWR', 'Satin Olive / BWR'], ['Back Skirting', 'BWR', 'Satin Olive / BWR'],
    ]);
    const overridden = skirts({ ...cabinet, skirtingSpec: { material: 'MDF' } });
    expect(overridden.map(r => [r.stockCore, r.material])).toEqual([['MDF', 'MDF'], ['MDF', 'MDF']]);
  });

  it('supports the offset rear seam and gives both shelf ends, tracks and drawers their own space', () => {
    const solids = panelsOf(splitWardrobe);
    const backs = solids.filter(s => s.role === 'back');
    const partition = solids.find(s => s.name === 'Rear joint partition 1')!;
    expect(backs.map(s => [s.name, s.width, s.length, s.material])).toEqual([
      ['Back Panel A', 1162, 2264, 'HDHMR 8'], ['Back Panel B', 1202, 2264, 'HDHMR 8']]);
    expect([backs[0]!.r, backs[1]!.l]).toEqual(['none', 'none']);
    expect(backs[0]!.origin[0] + backs[0]!.width / 2).toBe(partition.origin[0]);
    expect(backs[1]!.origin[0] - backs[1]!.width / 2).toBe(partition.origin[0]);
    expect(partition.origin[2] - partition.width / 2).toBe(backs[0]!.origin[2] + backs[0]!.thick / 2);
    expect(partition.boxSize).toEqual([18, 2264, 480]);
    const shelves = solids.filter(s => s.role === 'shelf');
    expect(shelves).toHaveLength(12);
    expect(shelves.slice(0, 2).map(s => s.width)).toEqual([1152, 1192]);
    expect(partition.origin[0] - 9 - (shelves[0]!.origin[0] + shelves[0]!.width / 2)).toBe(0.5);
    expect(shelves[1]!.origin[0] - shelves[1]!.width / 2 - (partition.origin[0] + 9)).toBe(0.5);
    const smallerBay = panelsOf({ ...splitWardrobe, backJoint: { fromLeftMm: 540 } });
    const gable = smallerBay.find(s => s.name === 'Drawer bay gable')!;
    expect(gable.origin[0] + gable.thick / 2).toBeLessThanOrEqual(540 - 1200 - 9);
    expect(smallerBay.filter(p => p.name.startsWith('Drawer Front'))).toHaveLength(4);
    expect(moduleToCutlist(splitWardrobe)).toHaveLength(49);
    expect(buildStandardCarcass({ ...splitWardrobe, idPrefix: 'm1' }).map(s => [s.name,s.width,s.length]))
      .toEqual(solids.map(s => [s.name,s.width,s.length]));
    expect(panelsOf({ ...splitWardrobe, backJoint: undefined }).filter(s => s.role === 'back')).toHaveLength(1);
  });

  it('recalculates equal and unequal shelf bays and evaluates the longest unsupported span', () => {
    const mod = { ...splitWardrobe, backJoint: { bays: 3 } };
    const solids = panelsOf(mod);
    expect(solids.filter(p => p.role === 'back').map(p => p.width)).toEqual([785, 794, 785]);
    expect(solids.filter(p => p.name.startsWith('Rear joint partition')).map(p => p.origin[0] + 1200)).toEqual([803,1597]);
    expect(solids.filter(p => p.role === 'shelf')).toHaveLength(18);
    expect(solids.filter(p => p.role === 'shelf').every(p => p.width === 775)).toBe(true);
    expect(operatingFitIssues(splitWardrobe).find(i => i.code === 'shelf-span')?.message).toContain('1193 mm');
    expect(operatingFitIssues(mod).some(i => i.code === 'shelf-span')).toBe(false);
    expect(moduleToCutlist(mod)).toHaveLength(57);
    const six = { ...splitWardrobe, backJoint: { bays: 6, fromLeftMm: 500 } };
    const backs = panelsOf(six).filter(p => p.role === 'back');
    expect(backs).toHaveLength(6);
    expect(backs.reduce((total,p) => total + p.width,0)).toBeCloseTo(2364,3);
  });

  it('treats a through-cut crossing the seam as two panel-local edge notches', () => {
    const cutter = { ...base, id: 'cutter', x: 1160, width: 40, height: 300 };
    const mod: Module = { ...splitWardrobe, csgOps: [{ id: 'notch', op: 'subtract',
      toolRef: { kind: 'module', entityId: cutter.id } }] };
    const rows = generateCutlist([mod, cutter]).filter(r => r.panel === 'Back Panel A' || r.panel === 'Back Panel B') as ShapedCutlistRow[];
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.shape?.kind).toBe('contour');
      expect(row.shape?.holesMm).toHaveLength(0);
      expect(rowTrueAreaMm2(row)).toBe(row.width * 2264 - 20 * (300 - 118));
    }
  });

  it('blocks the same impossible opening in drawing issue and factory checks', () => {
    const room = { id: 'r', name: 'Bedroom', walls: [], modules: [{ ...splitWardrobe, width: 180 }],
      moduleStyles: [{ moduleId: 'm1', doorStyle: 'slab' as const, revealMm: 20 }] };
    expect(slidingWardrobeLayout(room.modules[0]!)).toBeDefined();
    expect(firstDrawingGeometryIssue([room])).toContain('sliding opening');
    expect(roomIssueConflicts(room).join(' ')).toContain('sliding opening');
    const corner = { ...base, catalogItemId: 'built-in:cab:kcorn-base-l-900', width: 100 };
    const kitchen = { ...room, modules: [corner] };
    expect(firstDrawingGeometryIssue([kitchen])).toContain('both legs');
    expect(roomIssueConflicts(kitchen).join(' ')).toContain('both legs');
  });

  it('identifies a fixed insert that crosses the new partition', () => {
    const room = { id: 'r', name: 'Bedroom', walls: [], modules: [splitWardrobe],
      wardrobeInternals: [{ id: 'insert', moduleId: 'm1', kind: 'shelf' as const, anchor: 'left' as const,
        u: 1000, v: 800, width: 400, height: 18 }] };
    expect(roomIssueConflicts(room)).toContain('shelf insert crosses the rear joint partition in m1');
    room.wardrobeInternals[0]!.u = 100;
    expect(roomIssueConflicts(room)).toEqual([]);
  });
  it('keeps two finished leaves, their cores, and the three reveals on the same cabinet', () => {
    const mod: Module = { ...base, width: 1000, material: 'BWR plywood 18', faceFinish: { front: 'White' },
      frontFinishes: { 'shutter-2': { material: 'Oak', stockCore: 'HDHMR' } } };
    for (const [outside, between, expected] of [[1, 1, 498.5], [1.5, 3, 497]] as const) {
      const style = { moduleId: mod.id, doorStyle: 'slab' as const, revealMm: outside, shutterGapMm: between };
      const doors = panelsOf(mod, undefined, { style }).filter(s => s.frontKey);
      expect(doors.map(p => [p.width, p.material, p.stockCore])).toEqual([[expected, 'White', 'BWR'], [expected, 'Oak', 'HDHMR']]);
      const [left, right] = doors;
      expect(left!.origin[0] - expected / 2 + 500).toBe(outside);
      expect(right!.origin[0] - left!.origin[0] - expected).toBe(between);
      expect(500 - right!.origin[0] - expected / 2).toBe(outside);
      const rows = moduleToCutlist(mod, undefined, style).filter(r => /^Shutter [12]$/.test(r.panel));
      expect(rows.map(r => [r.width, r.material])).toEqual([[expected, 'White / BWR'], [expected, 'Oak / HDHMR']]);
      const cups = rows.map(row => parseMachiningOps(row.info).bores.filter(b => b.diameter === 35));
      expect(cups.map(ops => ops.map(b => b.x))).toEqual([[32, 32], [expected - 32, expected - 32]]);
    }
  });

  it('carries a finish on a single baked copy without losing its stock or machining metadata', () => {
    const row = { panel: 'Shutter leaf', width: 498.5, length: 718, thick: 18, copies: 2, qty: 3,
      material: 'Linen / BWR', finishMaterial: 'Linen', stockCore: 'BWR' as const,
      grain: 'length' as const, info: 'custom reference', f: '', b: '', l: '', r: '' };
    const mod: Module = { ...base, width: 1000, type: 'custom', customPanels: [row],
      frontFinishes: { 'snapshot:0:1': { material: 'Oak' } } };
    const parts = panelsOf(mod).filter(p => p.frontKey);
    expect(parts.map(p => [p.frontKey, p.material, p.width])).toEqual([
      ['snapshot:0:0', 'Linen', 498.5], ['snapshot:0:1', 'Oak', 498.5],
    ]);
    expect(moduleToCutlist(mod).map(r => [r.material, r.copies, r.qty, r.grain, r.info.includes('custom reference')]))
      .toEqual([['Linen / BWR', 1, 3, 'length', true], ['Oak / BWR', 1, 3, 'length', true]]);
  });
  it('sets an 8 mm back 12 mm in, and a 500 mm shelf on a 560 mm carcass', () => {
    const solids = panelsOf(base);
    const back = solids.find((s) => s.name === 'Back Panel');
    const shelf = solids.find((s) => s.name === 'Shelf 1');
    expect(back?.thick).toBe(8);
    expect(back?.origin[2]).toBeCloseTo(-560 / 2 + 12 + 4, 5);
    expect(shelf?.length).toBe(500);
    expect(shelf?.width).toBe(600 - 36 - 1);
    expect(shelf?.origin[2]).toBeCloseTo(-10, 5);
    const shelfRear = shelf!.origin[2] - shelf!.length / 2;
    const backInner = back!.origin[2] + back!.thick / 2;
    expect(shelfRear).toBeCloseTo(-560 / 2 + 20, 5);
    expect(shelfRear).toBeCloseTo(backInner, 5);
    const shelfFront = shelf!.origin[2] + shelf!.length / 2;
    expect(shelfFront).toBeCloseTo(560 / 2 - 40, 5);
  });

  it('lengthens the shelf when the designer reduces setback or back thickness', () => {
    const at10 = panelsOf({ ...base, backOffsetMm: 10 });
    expect(at10.find((s) => s.name === 'Shelf 1')?.length).toBe(502);
    const at6 = panelsOf({ ...base, backOffsetMm: 10, backThickMm: 6 });
    const shelf = at6.find((s) => s.name === 'Shelf 1');
    const back = at6.find((s) => s.name === 'Back Panel');
    expect(shelf?.length).toBe(504);
    expect(back?.thick).toBe(6);
    expect(shelf!.origin[2] - shelf!.length / 2).toBeCloseTo(back!.origin[2] + back!.thick / 2, 5);
  });

  it('shortens the shelf when the designer pulls the back forward', () => {
    const solids = panelsOf({ ...base, backOffsetMm: 30 });
    const shelf = solids.find((s) => s.name === 'Shelf 1');
    expect(shelf?.length).toBe(560 - 40 - (30 + 8));
    const back = solids.find((s) => s.name === 'Back Panel');
    expect(shelf!.origin[2] - shelf!.length / 2).toBeCloseTo(back!.origin[2] + back!.thick / 2, 5);
  });

  it('pulls the back board setback without changing carcass depth', () => {
    const back = panelsOf(base).find((s) => s.name === 'Back Panel')!;
    const patch = commitParametricFacePull(base, [0, 0, 1], 10, [...back.origin]);
    expect(patch.backOffsetMm).toBe(22);
    expect(patch.depth).toBeUndefined();
    const pushed = commitParametricFacePull(
      { ...base, backOffsetMm: 22 },
      [0, 0, -1],
      6,
      [...panelsOf({ ...base, backOffsetMm: 22 }).find((s) => s.name === 'Back Panel')!.origin]
    );
    expect(pushed.backOffsetMm).toBe(16);
  });

  it('still grows carcass depth when the rear face of the box is dragged', () => {
    const patch = commitParametricFacePull(base, [0, 0, -1], 20, [0, 0, -base.depth / 2]);
    expect(patch.depth).toBe(580);
    expect(patch.backOffsetMm).toBeUndefined();
  });

  it('adds a shutter and no plinth boards on a wall, and a drawer box instead of a shutter on a base', () => {
    const wall = panelsOf({ ...base, type: 'wall', depth: 320, drawers: 0 });
    expect(wall.map((s) => s.name)).toContain('Shutter');
    expect(wall.some((s) => s.name === 'Front Skirting')).toBe(false);
    const shutter = wall.find((s) => s.name === 'Shutter');
    expect(shutter?.width).toBe(600 - 2);
    expect(shutter?.length).toBe(720 - 2);

    const drawers = panelsOf({ ...base, drawers: 2, shelves: 1 });
    expect(drawers.some((s) => s.name === 'Shutter')).toBe(false);
    const front = drawers.find((s) => s.name === 'Drawer Front 1');
    expect(front?.length).toBe(358.5);
    const bank = panelsOf({ ...base, width: 800, drawers: 3, drawerFrontGapMm: 3 });
    const overlay = bank.filter(s => s.role === 'drawer-front' && s.frontKey);
    expect(overlay).toHaveLength(3);
    expect(overlay.every(s => s.width === 798 && s.origin[0] === 0)).toBe(true);
    expect(overlay[0]!.origin[1] - overlay[0]!.length / 2).toBeCloseTo(-359);
    expect(overlay[2]!.origin[1] + overlay[2]!.length / 2).toBeCloseTo(359);
    expect(overlay[1]!.origin[1] - overlay[1]!.length / 2 -
      (overlay[0]!.origin[1] + overlay[0]!.length / 2)).toBeCloseTo(3);
    expect(bank.find(s => s.name === 'Drawer 3 Left Side')?.origin[1]).toBeCloseTo(overlay[2]!.origin[1]);
    expect(drawers.find((s) => s.name === 'Drawer 1 Left Side')?.length).toBe(150);
    expect(drawers.find((s) => s.name === 'Drawer 1 Bottom')?.thick).toBe(8);
    expect(drawers.some((s) => s.name === 'Front Skirting')).toBe(true);
  });

  it('does not stamp system32 on drawer sides or skirting', () => {
    const rows = moduleToCutlist({ ...base, drawers: 2 });
    const left = rows.find((r) => r.panel === 'Left Panel');
    const side = rows.find((r) => r.panel === 'Drawer 1 Left Side');
    const skirt = rows.find((r) => r.panel === 'Left Skirting');
    expect(parseMachiningOps(left?.info).system32.length).toBeGreaterThanOrEqual(1);
    expect(parseMachiningOps(side?.info).system32).toHaveLength(0);
    expect(parseMachiningOps(skirt?.info).system32).toHaveLength(0);
  });

  it('uses 100 mm rails on a sink instead of a full top', () => {
    const solids = panelsOf({
      ...base,
      catalogItemId: 'built-in:cab:ksink-600x720x560',
      shelves: 0,
    });
    expect(solids.some((s) => s.name === 'Top Panel')).toBe(false);
    const rail = solids.find((s) => s.name === 'Top Rail Front');
    expect(rail?.length).toBe(100);
    expect(rail?.origin[2]).toBeCloseTo(560 / 2 - 50, 5);
  });

  it('extends sliding sides, narrows the top, and sets the shelf 100 mm back from the front', () => {
    const ws: Module = {
      ...base,
      id: 'ws1',
      width: 1800,
      height: 2100,
      depth: 600,
      shelves: 1,
      catalogItemId: 'built-in:cab:ws-2t-1800x2100x600-inf',
    };
    const solids = panelsOf(ws);
    const left = solids.find((s) => s.name === 'Left Panel');
    expect(left?.length).toBe(2100);
    expect(left?.width).toBe(600 + 32);
    expect(left?.origin[2]).toBeCloseTo(16, 5);
    expect(solids.find((s) => s.name === 'Top Panel')?.width).toBe(1800 - 36 - 17);
    expect(solids.find((s) => s.name === 'Shelf 1')?.length).toBe(600 - 100 - 20);
    expect(solids.filter((s) => s.name === 'Left Skirting')).toHaveLength(0);
    expect(solids.filter((s) => s.name === 'Front Skirting')).toHaveLength(1);
    expect(solids.filter(s => s.role === 'shutter')).toHaveLength(2);
  });

  it('fits three sliding doors on two lanes and keeps the left drawer bay clear', () => {
    const ws: Module = { ...base, width: 1800, depth: 600, height: 2100, shelves: 4, drawers: 2,
      catalogItemId: 'built-in:cab:ws-2t-1800x2100x600-2t',
      slidingFront: { doorCount: 3, overlapMm: 24, trackClearanceMm: 6 },
      frontFinishes: { 'sliding-2': { material: 'Oak', stockCore: 'HDHMR' } } };
    const layout = slidingWardrobeLayout(ws)!;
    const solids = panelsOf(ws);
    const doors = solids.filter(p => p.role === 'shutter');
    expect(layout.leaves.map(l => l.track)).toEqual([1, 2, 1]);
    expect(layout.leaves[0]!.z).toBe(layout.leaves[2]!.z);
    expect(layout.leaves[1]!.z - layout.leaves[0]!.z - ws.thick).toBe(6);
    expect(doors.map(d => d.width)).toEqual([603.333, 603.334, 603.333]);
    expect(doors[1]!.stockCore).toBe('HDHMR');
    for (let i = 1; i < doors.length; i++) {
      const last = doors[i - 1]!, current = doors[i]!;
      expect(last.origin[0] + last.width / 2 - (current.origin[0] - current.width / 2)).toBeCloseTo(24, 8);
    }
    const first = layout.leaves[0]!, third = layout.leaves[2]!;
    const travel = slidingLeafTravel(layout, 0);
    expect(travel.min).toBe(0);
    expect(travel.max).toBeGreaterThan(500);
    expect(first.x + travel.max + first.width / 2 + 1).toBeLessThanOrEqual(third.x - third.width / 2);
    const drawers = solids.filter(s => s.name.startsWith('Drawer Front'));
    expect(drawers).toHaveLength(2);
    expect(drawers[0]!.origin[2] + drawers[0]!.thick / 2).toBeLessThan(first.z - ws.thick / 2);
    expect(drawers[0]!.origin[0] + drawers[0]!.width / 2).toBeLessThan(first.x + travel.max - first.width / 2);
    const gable = solids.find(s => s.name === 'Drawer bay gable')!;
    const shelf = solids.find(s => s.role === 'shelf')!;
    expect(shelf.origin[1] - shelf.thick / 2).toBeGreaterThan(gable.origin[1] + gable.boxSize[1] / 2);
    const issued = moduleToCutlist(ws).filter(r => r.panel.startsWith('Sliding shutter'));
    expect(issued).toHaveLength(3);
    expect(issued.every(r => !parseMachiningOps(r.info).bores.length)).toBe(true);
    expect(issued[1]!.info).toContain('Sliding track 2 of 2');
  });

  it('splits a blind corner into a shutter and a blind panel inside the same box', () => {
    const solids = panelsOf({
      ...base,
      type: 'corner',
      width: 900,
      depth: 580,
      catalogItemId: 'built-in:cab:kcorn-base-blind-900x720x580',
    });
    const shutter = solids.find((s) => s.name === 'Shutter');
    const blind = solids.find((s) => s.name === 'Blind Panel');
    expect(shutter?.width).toBe(580);
    expect(blind?.width).toBe(900 - 580 - 3);
    const blindLeft = blind!.origin[0] - blind!.width / 2;
    const doorRight = shutter!.origin[0] + shutter!.width / 2;
    expect(blindLeft - doorRight).toBe(1);
    expect((shutter?.width ?? 0) + (blind?.width ?? 0)).toBeLessThan(900);
  });

  it('writes module edge bands onto the carcass edges', () => {
    const solids = panelsOf({
      ...base,
      edgeBands: { front: 'pvc-2mm', back: 'none', left: 'pvc-2mm', right: 'pvc-2mm' },
    });
    const left = solids.find((s) => s.name === 'Left Panel');
    expect(left?.f).toBe('pvc-2mm');
    expect(left?.b).toBe('none');
    const plain = panelsOf(base).find((s) => s.name === 'Left Panel');
    expect(plain?.f).toBe('C2*0.8*22');
  });

  it('draws an L and a magic corner as a square with a notch, including a legacy 580 mm depth', () => {
    const legacy = { catalogItemId: 'built-in:cab:kcorn-base-L-900x720x580-L', width: 900, depth: 580 };
    expect(lCornerExtents(legacy)).toEqual({ spanX: 900, spanY: 900, leg: 580 });
    expect(lCornerPlanPoints(legacy)).toEqual([0, 0, 900, 0, 900, 580, 580, 580, 580, 900, 0, 900]);
    expect(placementDepthMm({ id: legacy.catalogItemId, defaultWidth: 900, defaultDepth: 580 })).toBe(900);

    const solids = panelsOf({
      ...base,
      type: 'corner',
      width: 900,
      depth: 900,
      shelves: 1,
      catalogItemId: 'built-in:cab:kcorn-base-L-900x720x900-L',
    });
    expect(solids.find((s) => s.name === 'Left Panel')?.width).toBe(900);
    expect(solids.find((s) => s.name === 'Right Panel')?.width).toBe(580);
    expect(solids.find((s) => s.name === 'Return End')?.width).toBe(580 - 36);
    const shutter = solids.find((s) => s.name === 'Shutter');
    expect(shutter?.width).toBe(900 - 580 - 18 - 2);
    expect(shutter!.origin[2]).toBeLessThan(900 / 2 - 100);
    expect(solids.some((s) => s.name === 'Return Shelf 1')).toBe(true);
    expect(solids.some((s) => s.name === 'Return Skirting')).toBe(true);

    const magic = panelsOf({
      ...base,
      type: 'corner',
      width: 900,
      depth: 900,
      shelves: 0,
      catalogItemId: 'built-in:cab:kcorn-base-magic-900x720x900-magic',
    });
    expect(magic.find((s) => s.name === 'Left Panel')?.width).toBe(900);
    expect(magic.find((s) => s.name === 'Right Panel')?.width).toBe(580);
    expect(magic.some((s) => s.name === 'Blind Panel')).toBe(false);
  });

  it('places a sliding wardrobe card that still says 650 mm at 600 mm', () => {
    expect(
      placementDepthMm({ id: 'built-in:cab:ws-2t-1800x2100x650-2t', defaultWidth: 1800, defaultDepth: 650 })
    ).toBe(600);
  });

  it('drops plinth boards when the toe kick is off', () => {
    const solids = panelsOf(base, undefined, {
      style: { moduleId: 'm1', toeKick: { enabled: false, height: 100, depth: 60 } },
    });
    expect(solids.some((s) => s.name === 'Front Skirting')).toBe(false);
  });
});
