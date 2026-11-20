import { describe, expect, it } from 'vitest';
import type { Module, PanelDefinition } from '@lamna/types';
import { moduleToCutlist } from './engine.js';
import { panelsOf } from './panelsOf.js';
import {
  applyParametricFacePull,
  classifyLocalFaceNormal,
  commitParametricFacePull,
  facePullCommitMode,
  facePullShiftIgnored,
} from './parametricFacePull.js';

const base: Module = {
  id: 'm1',
  type: 'base',
  x: 100,
  y: 200,
  width: 600,
  height: 720,
  depth: 580,
  thick: 18,
  shelves: 1,
  drawers: 0,
  material: 'White Laminate',
};

function shelfDef(id: string, thick = 18): PanelDefinition {
  return {
    id,
    type: 'shelf',
    name: 'Mid Shelf',
    copies: 1,
    thick,
    width: 100,
    length: 100,
    widthExpr: 'width - 2*thick',
    lengthExpr: 'depth - thick',
    material: 'BWR Ply',
    f: 'none',
    b: 'none',
    l: 'none',
    r: 'none',
  };
}

const customWithShelf: Module = {
  ...base,
  id: 'ward-1',
  type: 'custom',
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
    shelfDef('p-shelf'),
  ],
};

describe('classifyLocalFaceNormal', () => {
  it('maps axis-aligned normals to carcass faces', () => {
    expect(classifyLocalFaceNormal([1, 0, 0])).toBe('right');
    expect(classifyLocalFaceNormal([-1, 0, 0])).toBe('left');
    expect(classifyLocalFaceNormal([0, 1, 0])).toBe('top');
    expect(classifyLocalFaceNormal([0, -1, 0])).toBe('bottom');
    expect(classifyLocalFaceNormal([0, 0, 1])).toBe('front');
    expect(classifyLocalFaceNormal([0, 0, -1])).toBe('back');
  });
});

describe('facePullCommitMode', () => {
  it('stays parametric on pristine catalog / custom without Shift', () => {
    expect(
      facePullCommitMode({ moduleType: 'base', hasImportMesh: false, shiftKey: false })
    ).toBe('parametric');
    expect(
      facePullCommitMode({ moduleType: 'custom', hasImportMesh: false, shiftKey: false })
    ).toBe('parametric');
  });

  it('keeps catalog / custom parametric even when Shift is held (E3)', () => {
    expect(
      facePullCommitMode({ moduleType: 'base', hasImportMesh: false, shiftKey: true })
    ).toBe('parametric');
    expect(
      facePullCommitMode({ moduleType: 'wall', hasImportMesh: false, shiftKey: true })
    ).toBe('parametric');
    expect(
      facePullCommitMode({ moduleType: 'custom', hasImportMesh: false, shiftKey: true })
    ).toBe('parametric');
  });

  it('uses CSG on existing import mesh or Shift+massing', () => {
    expect(
      facePullCommitMode({ moduleType: 'base', hasImportMesh: true, shiftKey: false })
    ).toBe('csg');
    expect(
      facePullCommitMode({ moduleType: 'massing', hasImportMesh: false, shiftKey: true })
    ).toBe('csg');
    expect(
      facePullCommitMode({ moduleType: 'massing', hasImportMesh: false, shiftKey: false })
    ).toBe('parametric');
  });

  it('flags Shift on catalog so UI can toast Use Massing for freeform', () => {
    expect(
      facePullShiftIgnored({ moduleType: 'base', hasImportMesh: false, shiftKey: true })
    ).toBe(true);
    expect(
      facePullShiftIgnored({ moduleType: 'massing', hasImportMesh: false, shiftKey: true })
    ).toBe(false);
    expect(
      facePullShiftIgnored({ moduleType: 'base', hasImportMesh: true, shiftKey: true })
    ).toBe(false);
  });
});

describe('applyParametricFacePull', () => {
  it('grows width on the right without moving plan x', () => {
    expect(applyParametricFacePull(base, 'right', 100)).toEqual({ width: 700 });
  });

  it('grows width on the left and shifts x so the opposite face stays put', () => {
    expect(applyParametricFacePull(base, 'left', 100)).toEqual({ width: 700, x: 0 });
  });

  it('clamps to 50 mm minimum', () => {
    expect(applyParametricFacePull(base, 'right', -1000)).toEqual({ width: 50 });
  });
});

describe('commitParametricFacePull', () => {
  it('updates carcass width and never writes importMeshGeometry', () => {
    const patch = commitParametricFacePull(base, [1, 0, 0], 120);
    expect(patch.importMeshGeometry).toBeUndefined();
    expect(patch.width).toBe(720);
    const next = { ...base, ...patch };
    const rows = moduleToCutlist(next);
    expect(rows.find((r) => r.panel === 'Left Panel')?.length).toBe(720);
    expect(next.importMeshGeometry).toBeUndefined();
  });

  it('thickens a custom shelf when the hit is on its thickness face', () => {
    const solids = panelsOf(customWithShelf);
    const shelf = solids.find((s) => s.role === 'shelf');
    expect(shelf).toBeTruthy();
    const hit: [number, number, number] = [
      shelf!.origin[0],
      shelf!.origin[1] + shelf!.boxSize[1] / 2,
      shelf!.origin[2],
    ];
    const patch = commitParametricFacePull(customWithShelf, [0, 1, 0], 6, hit);
    expect(patch.width).toBeUndefined();
    expect(patch.importMeshGeometry).toBeUndefined();
    const raw = patch.customPanelsRaw ?? [];
    expect(raw.find((p) => p.id === 'p-shelf')?.thick).toBe(24);
    const next = { ...customWithShelf, ...patch };
    const row = moduleToCutlist(next).find((r) => r.panel === 'Mid Shelf');
    expect(row?.thick).toBe(24);
  });
});
