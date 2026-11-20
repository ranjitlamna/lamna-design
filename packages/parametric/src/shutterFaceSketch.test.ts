import { describe, expect, it } from 'vitest';
import { classicalShakerFace, resolveShutterFace } from './shutterFace.js';
import {
  appendShutterGroove,
  applyShutterSplitPatch,
  mmPolylineToShutterUv,
  shutterSketchPlaneLocal,
} from './shutterFaceSketch.js';
import { panelsOf } from './panelsOf.js';
import type { Module } from '@lamna/types';

describe('shutterFaceSketch', () => {
  it('normalises plane-mm polylines into 0–1 shutter UV', () => {
    const uv = mmPolylineToShutterUv(
      [
        { x: 0, y: 300 },
        { x: 450, y: 300 },
      ],
      450,
      2100
    );
    expect(uv[0]).toEqual({ x: 0, y: 300 / 2100 });
    expect(uv[1]).toEqual({ x: 1, y: 300 / 2100 });
  });

  it('appends a groove region that survives resolveShutterFace', () => {
    const next = appendShutterGroove(classicalShakerFace(6), {
      id: 'g-sketch-1',
      poly: [
        { x: 0.2, y: 0.2 },
        { x: 0.8, y: 0.2 },
      ],
      grooveWidthMm: 6,
    });
    const resolved = resolveShutterFace(next, 450, 2100);
    expect(resolved.grooves.some((g) => g.id === 'g-sketch-1')).toBe(true);
  });

  it('builds a local sketch plane on a shutter solid front face', () => {
    const mod: Module = {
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
    const solid = panelsOf(mod).find((s) => s.role === 'shutter');
    expect(solid).toBeTruthy();
    const plane = shutterSketchPlaneLocal(solid!);
    expect(plane.widthMm).toBeGreaterThan(100);
    expect(plane.lengthMm).toBeGreaterThan(100);
    expect(Math.abs(plane.n[2])).toBeGreaterThan(0.9);
  });

  it('applyShutterSplitPatch writes H-split regions onto module + shutter panel', () => {
    const mod: Module = {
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
    const patch = applyShutterSplitPatch(mod, 'p-shutter', { kind: 'h-split', t: 0.5 });
    expect(patch.shutterFace?.regions.filter((r) => r.kind === 'panel')).toHaveLength(2);
    expect(patch.customPanelsRaw?.[0]?.shutterFace?.regions.some((r) => r.kind === 'groove')).toBe(
      true
    );
  });
});
