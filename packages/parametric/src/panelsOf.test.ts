import { describe, expect, it } from 'vitest';
import type { Module } from '@lamna/types';
import { generateCutlist, moduleToCutlist } from './engine.js';
import { panelsOf, panelSolidToCutlistRow } from './panelsOf.js';

const baseModule: Module = {
  id: 'm1',
  type: 'base',
  x: 0,
  y: 0,
  width: 600,
  height: 720,
  depth: 580,
  thick: 18,
  shelves: 1,
  drawers: 2,
  material: 'White Laminate',
};

const customWardrobe: Module = {
  id: 'ward-1',
  type: 'custom',
  x: 0,
  y: 0,
  width: 900,
  height: 2100,
  depth: 600,
  thick: 18,
  shelves: 0,
  drawers: 0,
  material: 'BWR Ply',
  customParameterValues: { midShelfH: 1100 },
  customPanelsRaw: [
    {
      id: 'p-left',
      type: 'left',
      name: 'Left Panel',
      copies: 1,
      thick: 18,
      width: 100,
      length: 100,
      widthExpr: 'depth',
      lengthExpr: 'height',
      material: 'BWR Ply',
      f: 'pvc-2mm',
      b: 'none',
      l: 'none',
      r: 'none',
    },
    {
      id: 'p-right',
      type: 'right',
      name: 'Right Panel',
      copies: 1,
      thick: 18,
      width: 100,
      length: 100,
      widthExpr: 'depth',
      lengthExpr: 'height',
      material: 'BWR Ply',
      f: 'pvc-2mm',
      b: 'none',
      l: 'none',
      r: 'none',
    },
    {
      id: 'p-back',
      type: 'back',
      name: 'Back Panel',
      copies: 1,
      thick: 18,
      width: 100,
      length: 100,
      widthExpr: 'width - 2*thick',
      lengthExpr: 'height - 2*thick',
      material: 'BWR Ply',
      f: 'none',
      b: 'none',
      l: 'none',
      r: 'none',
    },
    {
      id: 'p-shelf-lo',
      type: 'shelf',
      name: 'Low Shelf',
      copies: 1,
      thick: 18,
      width: 100,
      length: 100,
      widthExpr: 'width - 2*thick',
      lengthExpr: 'depth - thick',
      material: 'BWR Ply',
      f: 'pvc-2mm',
      b: 'pvc-2mm',
      l: 'none',
      r: 'none',
    },
    {
      id: 'p-shelf-mid',
      type: 'shelf',
      name: 'Mid Shelf',
      copies: 1,
      thick: 18,
      width: 100,
      length: 100,
      widthExpr: 'width - 2*thick',
      lengthExpr: 'depth - thick',
      thickExpr: 'thick',
      material: 'BWR Ply',
      f: 'pvc-2mm',
      b: 'pvc-2mm',
      l: 'none',
      r: 'none',
    },
    {
      id: 'p-div',
      type: 'other',
      name: 'Vertical Divider',
      copies: 1,
      thick: 18,
      width: 100,
      length: 100,
      widthExpr: 'depth - thick',
      lengthExpr: 'midShelfH',
      material: 'BWR Ply',
      f: 'pvc-2mm',
      b: 'none',
      l: 'none',
      r: 'none',
    },
  ],
};

describe('panelsOf', () => {
  it('emits one solid per carcass + shelf + drawer on a base unit', () => {
    const solids = panelsOf(baseModule);
    expect(solids.map((s) => s.name)).toEqual([
      'Left Panel',
      'Right Panel',
      'Top Panel',
      'Bottom Panel',
      'Back Panel',
      'Shelf 1',
      'Drawer Front 1',
      'Drawer 1 Left Side',
      'Drawer 1 Right Side',
      'Drawer 1 Box Front',
      'Drawer 1 Back',
      'Drawer 1 Bottom',
      'Drawer Front 2',
      'Drawer 2 Left Side',
      'Drawer 2 Right Side',
      'Drawer 2 Box Front',
      'Drawer 2 Back',
      'Drawer 2 Bottom',
      'Front Skirting',
      'Left Skirting',
      'Right Skirting',
      'Back Skirting',
    ]);
  });

  it('places shelves and drawers at distinct module-local origins (Y-up)', () => {
    const solids = panelsOf(baseModule);
    const ys = solids.map((s) => s.origin[1]);
    expect(new Set(ys).size).toBeGreaterThan(3);
    const shelf = solids.find((s) => s.name === 'Shelf 1');
    const left = solids.find((s) => s.name === 'Left Panel');
    const d1 = solids.find((s) => s.name === 'Drawer Front 1');
    const d2 = solids.find((s) => s.name === 'Drawer Front 2');
    expect(shelf).toBeDefined();
    expect(left).toBeDefined();
    expect(shelf!.origin[0]).not.toBe(left!.origin[0]);
    expect(shelf!.boxSize[1]).toBe(baseModule.thick);
    expect(d1!.origin[1]).not.toBe(d2!.origin[1]);
  });

  it('resolves customPanelsRaw so internals are separate solids', () => {
    const solids = panelsOf(customWardrobe);
    expect(solids).toHaveLength(6);
    expect(solids.map((s) => s.name)).toEqual([
      'Left Panel',
      'Right Panel',
      'Back Panel',
      'Low Shelf',
      'Mid Shelf',
      'Vertical Divider',
    ]);
    const low = solids.find((s) => s.name === 'Low Shelf')!;
    const mid = solids.find((s) => s.name === 'Mid Shelf')!;
    expect(low.origin[1]).not.toBe(mid.origin[1]);
    expect(low.width).toBe(900 - 2 * 18);
    expect(mid.length).toBe(600 - 18);
  });

  it('cutlist rows from the same solids keep panel names and dims', () => {
    const solids = panelsOf(customWardrobe);
    const fromSolids = solids.map(panelSolidToCutlistRow);
    const fromEngine = moduleToCutlist(customWardrobe);
    expect(fromEngine.map((r) => r.panel)).toEqual(fromSolids.map((r) => r.panel));
    expect(fromEngine).toHaveLength(solids.length);
    expect(fromEngine[3]?.width).toBe(fromSolids[3]?.width);
  });

  it('generateCutlist row count equals visible solids when panels are unique', () => {
    const solids = panelsOf(customWardrobe);
    const rows = generateCutlist([customWardrobe]);
    expect(rows).toHaveLength(solids.length);
  });
});
