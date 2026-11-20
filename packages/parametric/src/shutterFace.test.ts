import { describe, expect, it } from 'vitest';
import type { Module, SweepSolid } from '@lamna/types';
import { generateCutlist } from './engine.js';
import { rowToPgmx } from './cncFormats.js';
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
  shutterFaceSubpanelRows,
} from './shutterFace.js';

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

  it('cutlist shutter row carries 2 groove holes + dado tokens; row count stable across width', () => {
    const narrowRows = generateCutlist([shutterModule(900)]);
    const wideRows = generateCutlist([shutterModule(1200)]);
    const n = narrowRows.find((r) => r.panel === 'Shutter');
    const w = wideRows.find((r) => r.panel === 'Shutter');
    expect(n).toBeTruthy();
    expect(w).toBeTruthy();
    expect(n!.shape?.holesMm?.length).toBe(2);
    expect(w!.shape?.holesMm?.length).toBe(2);
    expect(n!.info).toMatch(/groove:2/);
    expect(n!.info).toMatch(/dado F /);
    expect(narrowRows.filter((r) => r.kind !== 'profile').length).toBe(
      wideRows.filter((r) => r.kind !== 'profile').length
    );
  });

  it('PGMX full emit InnerContour for each shutter groove', () => {
    const row = generateCutlist([shutterModule(900)]).find((r) => r.panel === 'Shutter')!;
    const { contents } = rowToPgmx(row, 0, { pgmxFull: true, project: 'd1' });
    expect(contents).toContain('<InnerContour');
    expect((contents.match(/<InnerContour/g) ?? []).length).toBe(2);
    expect(contents).toContain('<Groove');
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
    expect(shutter?.shape?.holesMm).toHaveLength(2);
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

  it('cutlist emits one sub-panel row per shutter region; host shutter still carries grooves', () => {
    const face = setShutterRegionFinish(classicalShakerFace(6), 'p-bl', 'Oak Veneer');
    const rows = generateCutlist([shutterModule(900, face)]);
    const host = rows.find((r) => r.panel === 'Shutter');
    expect(host?.shape?.holesMm?.length).toBe(2);
    const subs = rows.filter((r) => r.info.includes('shutter.subpanel'));
    expect(subs).toHaveLength(4);
    expect(subs.map((r) => r.panel).sort()).toEqual([
      'Shutter p-bl',
      'Shutter p-br',
      'Shutter p-tl',
      'Shutter p-tr',
    ]);
    expect(subs.find((r) => r.panel === 'Shutter p-bl')?.material).toBe('Oak Veneer');
    const solids = panelsOf(shutterModule(900, face));
    const shutter = solids.find((s) => s.type === 'shutter')!;
    const fromHelper = shutterFaceSubpanelRows(shutter, shutter.shutterFace!);
    expect(fromHelper).toHaveLength(4);
    expect(fromHelper[0]!.thick).toBe(6);
  });

  it('F3 extra non-span dado is a groove class and a shutter.dado cutlist row', () => {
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
    expect(dados.length).toBeGreaterThanOrEqual(1);
    const solids = panelsOf(shutterModule(900, extra));
    const shutter = solids.find((s) => s.type === 'shutter')!;
    expect(shutter.shutterFace?.grooves.length).toBeGreaterThanOrEqual(1);
    expect(shutterFaceExtraDadoRows(shutter, shutter.shutterFace!, shutter.width, shutter.length)).toHaveLength(
      1
    );
  });
});
