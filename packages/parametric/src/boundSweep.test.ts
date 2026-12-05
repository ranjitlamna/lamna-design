import { describe, expect, it } from 'vitest';
import type { Module, SweepSolid, Wall } from '@lamna/types';
import { generateCutlist } from './engine.js';
import { pathLengthMm, resolveBoundSweep } from './boundSweep.js';
import { panelsOf } from './panelsOf.js';

function shutterModule(width: number): Module {
  return {
    id: 'ward-1',
    type: 'custom',
    x: 0,
    y: 0,
    width,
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
    ],
  };
}

function moulding(modId = 'ward-1'): SweepSolid {
  return {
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
    materialId: 'Teak Profile',
    bindTo: { kind: 'panel', moduleId: modId, panelId: 'p-shutter', face: 'front' },
  } as SweepSolid;
}

describe('bound sweeps (A7)', () => {
  it('4-sided shutter moulding running length grows when shutter width grows', () => {
    const narrow = resolveBoundSweep(moulding(), { modules: [shutterModule(900)], walls: [] });
    const wide = resolveBoundSweep(moulding(), { modules: [shutterModule(1200)], walls: [] });
    expect(pathLengthMm(wide)).toBeGreaterThan(pathLengthMm(narrow));
    expect(pathLengthMm(wide) - pathLengthMm(narrow)).toBeCloseTo(2 * 300, 0);
  });

  it('places a rotated binding around the installed cabinet origin', () => {
    const mod = { ...shutterModule(900), x: 3000, y: 1000, orientation: 90, mountBottomMm: 1640,
      catalogItemId: 'built-in:cabinet:kwall-test' };
    const origin = resolveBoundSweep(moulding(), { modules: [shutterModule(900)], walls: [] });
    const rotated = resolveBoundSweep(moulding(), { modules: [mod], walls: [] });
    for (const [i, p] of origin.path.entries()) {
      expect(rotated.path[i]!.x).toBeCloseTo(3000 - p.y);
      expect(rotated.path[i]!.y).toBeCloseTo(1000 + p.x);
      expect(rotated.pathElevations![i]).toBeCloseTo(origin.pathElevations![i]! + 1640);
    }
  });

  it('uses the authored toe kick on a panel hosted by a base cabinet', () => {
    const mod = { ...shutterModule(900), type: 'base' as const, height: 720, customPanelsRaw: undefined };
    const trim = moulding();
    const shutter = panelsOf(mod).find(p => p.role === 'shutter')!;
    trim.bindTo = { kind: 'panel', moduleId: mod.id, panelId: shutter.id, face: 'front' };
    const before = resolveBoundSweep(trim, { modules: [mod], walls: [] });
    const after = resolveBoundSweep(trim, { modules: [mod], walls: [],
      moduleStyles: [{ moduleId: mod.id, toeKick: { enabled: true, height: 150 } }] });
    expect(after.path).toEqual(before.path);
    expect(after.pathElevations).toEqual(before.pathElevations!.map(z => z + 50));
  });

  it('cutlist emits bound moulding as part.kind=profile with running length (one row)', () => {
    const mod = shutterModule(900);
    const rows = generateCutlist([mod], undefined, [moulding()], { walls: [] });
    const profile = rows.filter((r) => r.kind === 'profile' || r.info.includes('part.kind=profile'));
    expect(profile).toHaveLength(1);
    expect(profile[0]!.length).toBeGreaterThan(4000);
    expect(profile[0]!.copies).toBe(1);
  });

  it('unbound plan sweep still emits a contoured panel', () => {
    const sweep: SweepSolid = {
      id: 'sw-free',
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
    const row = generateCutlist([], undefined, [sweep])[0];
    expect(row?.kind).not.toBe('profile');
    expect(row?.material).toBe('Walnut Veneer');
  });

  it('wall cornice running length follows wall length', () => {
    const short: Wall = { id: 'w1', start: { x: 0, y: 0 }, end: { x: 2000, y: 0 }, thickness: 100, height: 2700 };
    const long: Wall = { ...short, end: { x: 3500, y: 0 } };
    const cornice: SweepSolid = {
      id: 'sw-cornice',
      profileId: 'ogee',
      profileSizeMm: 40,
      path: [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
      ],
      materialId: 'Teak Profile',
      bindTo: { kind: 'wall', wallId: 'w1', edge: 'top' },
    } as SweepSolid;
    const a = resolveBoundSweep(cornice, { modules: [], walls: [short] });
    const b = resolveBoundSweep(cornice, { modules: [], walls: [long] });
    expect(pathLengthMm(b) - pathLengthMm(a)).toBeCloseTo(1500, 0);
    const rows = generateCutlist([], undefined, [cornice], { walls: [long] });
    expect(rows[0]?.kind).toBe('profile');
    expect(rows[0]?.length).toBeCloseTo(3500, 0);
  });
});
