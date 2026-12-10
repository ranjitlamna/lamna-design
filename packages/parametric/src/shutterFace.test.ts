import { describe, expect, it } from 'vitest';
import type { Module, SweepSolid } from '@lamna/types';
import { generateCutlist } from './engine.js';
import { parseMachiningOps, parsedMachiningToOps, rowToPgmx } from './cncFormats.js';
import { panelsOf } from './panelsOf.js';
import { pathLengthMm, resolveBoundSweep } from './boundSweep.js';
import {
  classicalShakerFace,
  classifyShutterSketchUv,
  grooveRouteLengthsMm,
  mergeShutterSplit,
  resolveShutterFace,
  setShutterRegionFinish,
  shutterFaceExtraDadoRows,
  shutterFaceFromSplits,
  shutterRouteCutters,
  verticalGrooveFace,
} from './shutterFace.js';

it('creates stopped vertical cuts that stay inside a fitted slab', () => {
  const width = 450;
  const length = 2100;
  const thick = 18;
  const design = verticalGrooveFace(width);
  const shutterFace = resolveShutterFace(design, width, length);
  expect(shutterFace.grooves).toHaveLength(14);
  expect(shutterFace.grooves.every(groove => groove.widthMm === 5 && groove.depthMm === 3
    && groove.holeMm.every(([x, y]) => x > 0 && x < width && y > 0 && y < length))).toBe(true);
  expect(shutterRouteCutters({ width, length, thick, shutterFace })).toHaveLength(14);
  const resized = resolveShutterFace(design, 380, 1800);
  expect(resized.grooves[0]?.lengthMm).toBeCloseTo(1674);
  expect(resized.grooves[0]?.widthMm).toBe(5);

  const row = generateCutlist([shutterModule(width, design)]).find(item => item.panel === 'Shutter')!;
  const { contents } = rowToPgmx(row, 0, { pgmxFull: true, project: 'vertical-grooves' });
  expect(contents.match(/<Groove face="F" depth="3.000" width="5.000">/g)).toHaveLength(14);
});

function shutterModule(width: number, face = classicalShakerFace(6)): Module {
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
    shutterFace: face,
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
        shutterFace: face,
      },
    ],
  };
}

function moulding(): SweepSolid {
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
    bindTo: { kind: 'panel', moduleId: 'ward-1', panelId: 'p-shutter', face: 'front' },
  } as SweepSolid;
}

describe('shutter face (D1)', () => {
  it('classical 4-panel shaker + 2 grooves: panel count and groove widths stay fixed when shutter widens', () => {
    const face = classicalShakerFace(6);
    const narrow = resolveShutterFace(face, 864, 2064);
    const wide = resolveShutterFace(face, 1164, 2064);
    expect(narrow.panels).toHaveLength(4);
    expect(wide.panels).toHaveLength(4);
    expect(narrow.grooves).toHaveLength(2);
    expect(wide.grooves).toHaveLength(2);
    expect(narrow.grooves.every((g) => g.widthMm === 6)).toBe(true);
    expect(wide.grooves.every((g) => g.widthMm === 6)).toBe(true);
  });

  it('horizontal groove route grows with shutter width; vertical route stays height', () => {
    const face = classicalShakerFace(6);
    const a = grooveRouteLengthsMm(resolveShutterFace(face, 864, 2064));
    const b = grooveRouteLengthsMm(resolveShutterFace(face, 1164, 2064));
    expect(a.sort((x, y) => x - y)).toEqual([864, 2064]);
    expect(b.sort((x, y) => x - y)).toEqual([1164, 2064]);
  });

  it('cutlist shutter row carries two blind routes and no contour holes; row count stable across width', () => {
    const narrowRows = generateCutlist([shutterModule(900)]);
    const wideRows = generateCutlist([shutterModule(1200)]);
    const n = narrowRows.find((r) => r.panel === 'Shutter');
    const w = wideRows.find((r) => r.panel === 'Shutter');
    expect(n).toBeTruthy();
    expect(w).toBeTruthy();
    expect(n!.shape?.holesMm ?? []).toHaveLength(0);
    expect(w!.shape?.holesMm ?? []).toHaveLength(0);
    expect(n!.info).toMatch(/groove:2/);
    expect(n!.info).toMatch(/dado F /);
    expect(narrowRows.filter((r) => r.kind !== 'profile').length).toBe(
      wideRows.filter((r) => r.kind !== 'profile').length
    );
  });

  it('PGMX emits blind grooves with their widths and depths', () => {
    const row = generateCutlist([shutterModule(900)]).find((r) => r.panel === 'Shutter')!;
    const { contents } = rowToPgmx(row, 0, { pgmxFull: true, project: 'd1' });
    expect(contents).not.toContain('<InnerContour');
    expect(contents.match(/<Groove face="F" depth="6.000" width="6.000">/g)).toHaveLength(2);
    expect(contents).toContain('<Groove');
    expect(contents).toContain('x2="864.000" y2="2064.000"');
  });

  it('retains every leg of a bent 8 mm groove in the factory machining payload', () => {
    const face = { grooveWidthMm: 8, regions: [{ id: 'dogleg', kind: 'groove' as const, depthMm: 4,
      poly: [{ x: 0.25, y: 0.25 }, { x: 0.5, y: 0.25 }, { x: 0.5, y: 0.75 }, { x: 0.75, y: 0.75 }] }] };
    const row = generateCutlist([shutterModule(900, face)]).find(r => r.panel === 'Shutter')!;
    const grooves = parsedMachiningToOps(parseMachiningOps(row.info)).filter(op => op.type === 'groove');
    expect(grooves.map(g => [g.x1, g.y1, g.x2, g.y2, g.width, g.depth])).toEqual([
      [216, 516, 432, 516, 8, 4], [432, 516, 432, 1548, 8, 4], [432, 1548, 648, 1548, 8, 4],
    ]);
  });

  it('A7 bound moulding still emits one profile row on a grooved shutter', () => {
    const mod = shutterModule(900);
    const rows = generateCutlist([mod], undefined, [moulding()], { walls: [] });
    const profile = rows.filter((r) => r.kind === 'profile' || r.info.includes('part.kind=profile'));
    expect(profile).toHaveLength(1);
    const resolved = resolveBoundSweep(moulding(), { modules: [mod], walls: [] });
    expect(pathLengthMm(resolved)).toBeGreaterThan(4000);
  });

  it('panelsOf shutter solid exposes resolved face grooves', () => {
    const solids = panelsOf(shutterModule(900));
    const shutter = solids.find((s) => s.type === 'shutter');
    expect(shutter?.shutterFace?.grooves).toHaveLength(2);
    expect(shutter?.shape?.holesMm ?? []).toHaveLength(0);
  });

  it('classifies full-span H/V sketch lines as splits; short strokes stay grooves', () => {
    expect(
      classifyShutterSketchUv([
        { x: 0.02, y: 0.4 },
        { x: 0.98, y: 0.42 },
      ])
    ).toEqual({ kind: 'h-split', t: 0.41 });
    expect(
      classifyShutterSketchUv([
        { x: 0.33, y: 0.05 },
        { x: 0.34, y: 0.95 },
      ])
    ).toEqual({ kind: 'v-split', t: 0.335 });
    expect(
      classifyShutterSketchUv([
        { x: 0.2, y: 0.2 },
        { x: 0.4, y: 0.25 },
      ]).kind
    ).toBe('groove');
    expect(
      classifyShutterSketchUv([
        { x: 0, y: 0.03 },
        { x: 1, y: 0.03 },
      ]).kind
    ).toBe('groove');
    expect(
      classifyShutterSketchUv([
        { x: 0.15, y: 0.4 },
        { x: 0.7, y: 0.41 },
      ]).kind
    ).toBe('groove');
  });

  it('mergeShutterSplit rebuilds panels and copies finishId by centroid', () => {
    const h = shutterFaceFromSplits([0.5], [], 6);
    const painted = setShutterRegionFinish(h, 'p-0', 'Walnut Veneer');
    const next = mergeShutterSplit(painted, 'v-split', 0.5);
    const panels = next.regions.filter((r) => r.kind === 'panel');
    expect(panels).toHaveLength(4);
    expect(next.regions.filter((r) => r.kind === 'groove')).toHaveLength(2);
    expect(panels.filter((p) => p.finishId === 'Walnut Veneer')).toHaveLength(2);
    const again = mergeShutterSplit(next, 'h-split', 0.5);
    expect(again.regions.filter((r) => r.kind === 'groove' && r.id.startsWith('g-h'))).toHaveLength(1);
  });

  it('preserves existing routes, inlays and untouched identities when adding a split', () => {
    const face = shutterFaceFromSplits([0.5], []);
    const bend = { id: 'bent', kind: 'groove' as const, depthMm: 3, poly: [{ x: 0, y: 0.2 }, { x: 0.5, y: 0.7 }, { x: 1, y: 0.2 }] };
    const triangle = { id: 'insert', kind: 'inlay' as const, cutSeparately: true, poly: [{ x: 0.1, y: 0.2 }, { x: 0.35, y: 0.2 }, { x: 0.35, y: 0.6 }] };
    face.regions.push(bend, triangle);
    const split = mergeShutterSplit(face, 'v-split', 0.5);
    expect(split.regions).toEqual(expect.arrayContaining([bend, triangle, face.regions[2]]));
    expect(classifyShutterSketchUv(bend.poly).kind).toBe('groove');
    expect(mergeShutterSplit(split, 'v-split', 0.5)).toBe(split);
    const row = generateCutlist([shutterModule(900, split)]).find(r => r.panel.endsWith(' insert'));
    expect(row?.contourVertices).toHaveLength(3);
    expect(row?.shape?.kind).toBe('contour');
  });

  it('issues separate stock only for specified tiles and keeps legacy stock quantities', () => {
    const face = setShutterRegionFinish(classicalShakerFace(6), 'p-bl', 'Oak Veneer');
    const stock = (f: typeof face) => generateCutlist([shutterModule(900, f)]).filter(row => row.info.includes('shutter.subpanel'));
    expect(stock(face)).toHaveLength(0);
    const mixed = { ...face, regions: face.regions.map(r => r.id === 'p-bl' ? { ...r, cutSeparately: true, stockMaterial: 'Birch ply', depthMm: 3.5 } : r) };
    expect(stock(mixed)).toMatchObject([{ panel: 'Shutter p-bl', material: 'Birch ply', thick: 3.5 }]);
    expect(stock(mergeShutterSplit(mixed, 'h-split', 0.25))).toHaveLength(2);
    expect(stock({ ...face, regions: face.regions.map(({ cutSeparately, ...r }) => r) })).toHaveLength(4);
  });

  it('keeps stopped grooves on the host without a separate stock row', () => {
    const extra: import('@lamna/types').ShutterFaceDesign = {
      grooveWidthMm: 8,
      regions: [
        {
          id: 'g-extra',
          kind: 'groove',
          poly: [
            { x: 0.2, y: 0.35 },
            { x: 0.55, y: 0.36 },
          ],
        },
      ],
    };
    expect(
      classifyShutterSketchUv([
        { x: 0.2, y: 0.35 },
        { x: 0.55, y: 0.36 },
      ]).kind
    ).toBe('groove');
    const rows = generateCutlist([shutterModule(900, extra)]);
    const dados = rows.filter((r) => r.info.includes('shutter.dado'));
    expect(dados).toHaveLength(0);
    const solids = panelsOf(shutterModule(900, extra));
    const shutter = solids.find((s) => s.type === 'shutter')!;
    expect(shutter.shutterFace?.grooves.length).toBeGreaterThanOrEqual(1);
    expect(shutterFaceExtraDadoRows(shutter, shutter.shutterFace!, shutter.width, shutter.length)).toHaveLength(
      1
    );
  });
});
