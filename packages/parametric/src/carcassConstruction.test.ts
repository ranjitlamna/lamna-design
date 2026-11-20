import { describe, expect, it } from 'vitest';
import type { Module } from '@lamna/types';
import { panelsOf } from './panelsOf.js';
import { lCornerExtents, lCornerPlanPoints, placementDepthMm } from './carcassConstruction.js';
import { commitParametricFacePull } from './parametricFacePull.js';
import { moduleToCutlist } from './engine.js';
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
    expect(front?.length).toBe(85);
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
    expect(solids.some((s) => s.name.startsWith('Shutter'))).toBe(false);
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
    expect(blind?.width).toBe(900 - 580 - 2);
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
