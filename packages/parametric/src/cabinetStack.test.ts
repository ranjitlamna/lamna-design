import { describe, expect, it } from 'vitest';
import type { Module, ModuleStyle } from '@lamna/types';
import { buildWorktopFromModules } from './worktop.js';
import { moduleToCutlist } from './engine.js';
import { panelsOf } from './panelsOf.js';
import {
  displayWorktopTopZ,
  moduleCarcassCenterYMm,
  resolveCabinetStack,
} from './cabinetStack.js';

const base: Module = {
  id: 'b1',
  type: 'base',
  x: 0,
  y: 0,
  width: 600,
  height: 720,
  depth: 580,
  thick: 18,
  shelves: 1,
  drawers: 0,
  material: 'White Laminate',
  catalogItemId: 'built-in:cab:kbase-1d-600x720x580-1d',
};

describe('Infurnia cabinet stack (help 8271714)', () => {
  it('base H=720 is carcass only: +100 skirt +40 counter, lifted 12 mm', () => {
    const stack = resolveCabinetStack(base);
    expect(stack.rule).toBe('base-excludes-skirt-and-top');
    expect(stack.carcassMm).toBe(720);
    expect(stack.skirtingMm).toBe(100);
    expect(stack.countertopMm).toBe(40);
    expect(stack.floorTileMm).toBe(12);
    expect(stack.carcassBottomMm).toBe(112);
    expect(stack.carcassTopMm).toBe(832);
    expect(stack.assemblyTopMm).toBe(872);
    expect(stack.assemblyTopMm - stack.floorTileMm).toBe(860);
    expect(moduleCarcassCenterYMm(base)).toBe(472);
  });

  it('wardrobe sides run to the floor and only front and back skirting are cut', () => {
    const mod: Module = {
      ...base,
      id: 'w1',
      height: 2100,
      depth: 600,
      catalogItemId: 'built-in:cab:wh-2d-900x2100x600',
    };
    const style = {
      moduleId: 'w1',
      toeKick: { enabled: true, height: 100, depth: 60 },
    } as ModuleStyle;
    const stack = resolveCabinetStack(mod, style);
    expect(stack.rule).toBe('includes-skirting');
    expect(stack.carcassMm).toBe(2100);
    expect(stack.countertopMm).toBe(0);
    expect(stack.carcassBottomMm).toBe(12);
    expect(stack.assemblyTopMm).toBe(2112);
    const solids = panelsOf(mod, undefined, { style });
    expect(solids.find((s) => s.name === 'Left Panel')?.length).toBe(2100);
    const bottom = solids.find((s) => s.name === 'Bottom Panel');
    expect(bottom?.origin[1]).toBe(-2100 / 2 + 100 + 18 / 2);
    expect(solids.find((s) => s.name === 'Back Panel')?.length).toBe(2100 - 100 - 36);
    expect(solids.find((s) => s.name === 'Front Skirting')?.length).toBe(100);
    expect(solids.find((s) => s.name === 'Back Skirting')?.length).toBe(100);
    const row = moduleToCutlist(mod, undefined, style).find((r) => r.panel === 'Left Panel');
    expect(row?.length).toBe(2100);
  });

  it('base side panels stay the typed carcass height', () => {
    const left = moduleToCutlist(base).find((r) => r.panel === 'Left Panel');
    expect(left?.length).toBe(720);
  });

  it('uses the module skirting height for geometry and the cut list, including zero', () => {
    const style = { moduleId: base.id, toeKick: { enabled: true, height: 85, depth: 60 } } as ModuleStyle;
    const mod = { ...base, skirtingSpec: { heightMm: 125 } };
    expect(resolveCabinetStack(base, style).skirtingMm).toBe(85);
    expect(resolveCabinetStack(mod, style).carcassBottomMm).toBe(137);
    expect(moduleToCutlist(mod, undefined, style).find(row => row.panel === 'Front Skirting')?.length).toBe(125);
    expect(moduleToCutlist({ ...mod, skirtingSpec: { heightMm: 0 } }, undefined, style)
      .some(row => row.panel.includes('Skirting'))).toBe(false);
  });

  it('a disabled toe kick drops the plinth but keeps the tile and counter', () => {
    const stack = resolveCabinetStack(base, {
      moduleId: 'b1',
      toeKick: { enabled: false, height: 100, depth: 60 },
    });
    expect(stack.skirtingMm).toBe(0);
    expect(stack.carcassBottomMm).toBe(12);
    expect(stack.assemblyTopMm).toBe(772);
  });

  it('wall units stay as entered and tall units add skirting without a counter', () => {
    expect(resolveCabinetStack({ ...base, type: 'wall', depth: 320 }).rule).toBe('as-entered');
    const tall = resolveCabinetStack({
      ...base,
      height: 2040,
      depth: 560,
      catalogItemId: 'built-in:cab:ktall-larder-600x2040x560-inf',
    });
    expect(tall.rule).toBe('floor-skirt');
    expect(tall.carcassMm).toBe(2040);
    expect(tall.skirtingMm).toBe(100);
    expect(tall.countertopMm).toBe(0);
    expect(tall.carcassBottomMm).toBe(112);
    expect(tall.assemblyTopMm).toBe(2152);
  });

  it('places each Infurnia family on the matching height rule', () => {
    const rule = (catalogItemId: string, height: number, depth: number, type: Module['type'] = 'base') =>
      resolveCabinetStack({ ...base, type, height, depth, catalogItemId }).rule;
    expect(rule('built-in:cab:kbase-1d-600x720x560-inf', 720, 560)).toBe('base-excludes-skirt-and-top');
    expect(rule('built-in:cab:kroll-600x720x560-tambour', 720, 560)).toBe('base-excludes-skirt-and-top');
    expect(rule('built-in:cab:kwall-1d-600x720x320', 720, 320, 'wall')).toBe('as-entered');
    expect(rule('built-in:cab:kapp-dw-600x720x580', 720, 580)).toBe('base-excludes-skirt-and-top');
    expect(rule('built-in:cab:kapp-oven-600x2100x580', 2100, 580)).toBe('floor-skirt');
    expect(rule('built-in:cab:stor-base-800x720x560-1d', 720, 560)).toBe('floor-skirt');
    expect(rule('built-in:cab:tv-susp-2dr-1500x400x400', 400, 400, 'wall')).toBe('as-entered');
    expect(rule('built-in:cab:tv-back-1800x2400x50', 2400, 50, 'open')).toBe('as-entered');
    expect(rule('built-in:cab:entry-shoe-900x1200x320', 1200, 320)).toBe('floor-skirt');
    expect(rule('built-in:cab:din-crockery-1200x2100x450', 2100, 450)).toBe('floor-skirt');
    expect(rule('built-in:cab:part-full-1200x2400x80', 2400, 80, 'open')).toBe('on-tile');
    expect(rule('built-in:cab:wh-2d-1800x2100x600', 2100, 600)).toBe('includes-skirting');
    expect(rule('built-in:cab:ws-2t-1800x2100x600-inf', 2100, 600)).toBe('includes-skirting');
    expect(rule('built-in:cab:bed-dresser-1200x800x450', 800, 450)).toBe('floor-skirt');
    expect(rule('built-in:cab:bath-vanity-750x800x500', 800, 500)).toBe('base-excludes-skirt-and-top');
  });

  it('new worktops sit on the carcass, and legacy topZ=height is lifted', () => {
    const wt = buildWorktopFromModules([base], { thickness: 40 });
    expect(wt?.topZ).toBe(872);
    expect(wt?.thickness).toBe(40);
    const legacy = displayWorktopTopZ(
      { topZ: 720, thickness: 40, polygon: wt!.polygon },
      [base]
    );
    expect(legacy).toBe(872);
    const custom = displayWorktopTopZ(
      { topZ: 900, thickness: 40, polygon: wt!.polygon },
      [base]
    );
    expect(custom).toBe(900);
  });
});
