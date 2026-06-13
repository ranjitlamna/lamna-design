import { describe, expect, it } from 'vitest';
import type { Module, SweepSolid, WardrobeInternal } from '@lamna/types';
import { aggregateRows, generateCutlist, moduleToCutlist, sweepSolidToCutlistRow, wardrobeInternalsToCutlist } from './engine.js';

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

describe('moduleToCutlist', () => {
  it('emits the expected panels for a base unit', () => {
    const rows = moduleToCutlist(baseModule);
    expect(rows.map((r) => r.panel)).toEqual([
      'Left Panel',
      'Right Panel',
      'Top Panel',
      'Bottom Panel',
      'Back Panel',
      'Shelf 1',
      'Drawer Front 1',
      'Drawer Front 2',
    ]);
  });

  it('uses faceFinish override on drawer fronts', () => {
    const rows = moduleToCutlist({
      ...baseModule,
      material: 'White Laminate',
      faceFinish: { front: 'Walnut Veneer' },
    });
    const drawerFronts = rows.filter((r) => r.panel.startsWith('Drawer Front'));
    expect(drawerFronts.length).toBeGreaterThan(0);
    for (const r of drawerFronts) {
      expect(r.material).toBe('Walnut Veneer');
    }
    const left = rows.find((r) => r.panel === 'Left Panel');
    expect(left?.material).toBe('White Laminate');
  });

  it('uses customPanels when type is custom', () => {
    const rows = moduleToCutlist({
      ...baseModule,
      type: 'custom',
      customPanels: [
        {
          panel: 'Custom A',
          copies: 1,
          thick: 18,
          width: 100,
          length: 200,
          material: 'Walnut Veneer',
          f: 'C2*0.8*22',
          b: 'C2*0.8*22',
          l: 'C2*0.8*22',
          r: 'C2*0.8*22',
          info: '',
        },
      ],
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.panel).toBe('Custom A');
  });

  it('re-resolves customPanelsRaw against current customParameterValues (T-W4c)', () => {
    const rows = moduleToCutlist({
      ...baseModule,
      type: 'custom',
      customParameterValues: { shelfDepth: 280 },
      customPanelsRaw: [
        {
          id: 'p-shelf',
          type: 'shelf',
          name: 'Shelf X',
          copies: 1,
          thick: 18,
          width: 100,
          length: 100,
          widthExpr: 'shelfDepth',
          lengthExpr: 'width - 2*thick',
          material: 'BWR Ply',
          f: 'none',
          b: 'none',
          l: 'none',
          r: 'none',
        },
      ],
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.width).toBe(280);
    expect(rows[0]?.length).toBe(600 - 2 * 18);
  });

  it('aggregates identical rows by all key fields including edges', () => {
    const rows = generateCutlist([baseModule, { ...baseModule, id: 'm2' }]);
    const left = rows.find((r) => r.panel === 'Left Panel');
    expect(left?.copies).toBe(2);
  });

  it('does not merge rows with different edge specs', () => {
    const a = { ...moduleToCutlist(baseModule)[0]! };
    const b = { ...a, f: 'C9*0.8*22' };
    const out = aggregateRows([a, b]);
    expect(out).toHaveLength(2);
  });
});

describe('wardrobeInternalsToCutlist', () => {
  it('emits a row for an internal attached to an existing module', () => {
    const wi: WardrobeInternal = {
      id: 'wi1',
      moduleId: 'm1',
      kind: 'mirror',
      anchor: 'shutter',
      u: 0,
      v: 0,
      width: 400,
      height: 1800,
    };
    const rows = wardrobeInternalsToCutlist([wi], [baseModule]);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.material).toBe('mirror-4mm');
    expect(rows[0]?.info).toContain('wardrobe-internal:wi1');
  });

  it('skips internals whose host module is not in the module list', () => {
    const wi: WardrobeInternal = {
      id: 'wi1',
      moduleId: 'missing',
      kind: 'mirror',
      anchor: 'shutter',
      u: 0,
      v: 0,
      width: 400,
      height: 1800,
    };
    expect(wardrobeInternalsToCutlist([wi], [baseModule])).toHaveLength(0);
  });

  it('emits rod hardware row for hanger-rod', () => {
    const wi: WardrobeInternal = {
      id: 'wr1',
      moduleId: 'm1',
      kind: 'hanger-rod',
      anchor: 'shutter',
      u: 0,
      v: 0,
      width: 520,
      height: 25,
      rodDiameterMm: 25,
      rodHeightFromBottomMm: 1600,
    };
    const rows = wardrobeInternalsToCutlist([wi], [baseModule]);
    expect(rows[0]?.panel).toContain('Hanger rod');
    expect(rows[0]?.width).toBe(520);
  });

  it('emits strip + driver rows for led-strip when driver SKU set', () => {
    const wi: WardrobeInternal = {
      id: 'led1',
      moduleId: 'm1',
      kind: 'led-strip',
      anchor: 'shutter',
      u: 0,
      v: 0,
      width: 800,
      height: 12,
      ledKelvin: 3000,
      ledLumensPerM: 900,
      ledDriverSku: 'DRV-24V-60W',
    };
    const rows = wardrobeInternalsToCutlist([wi], [baseModule]);
    expect(rows.length).toBeGreaterThanOrEqual(2);
    expect(rows.some((r) => r.panel.includes('LED strip'))).toBe(true);
    expect(rows.some((r) => r.info.includes('DRV-24V-60W'))).toBe(true);
  });

  it('sweepSolidToCutlistRow emits contoured panel from plan path', () => {
    const sweep: SweepSolid = {
      id: 'sw1',
      profileId: 'rectangle',
      path: [
        { x: 0, y: 0 },
        { x: 400, y: 0 },
        { x: 400, y: 600 },
        { x: 0, y: 600 },
      ],
      closedPath: true,
      profileSizeMm: 18,
      materialId: 'Walnut Veneer',
    };
    const row = sweepSolidToCutlistRow(sweep);
    expect(row?.footprint).toBe('contour');
    expect(row?.shape?.kind).toBe('contour');
    const rows = generateCutlist([], undefined, [sweep]);
    expect(rows.some((r) => r.material === 'Walnut Veneer')).toBe(true);
  });
});
