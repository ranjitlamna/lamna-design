import { describe, expect, it } from 'vitest';
import type { CutlistRow, Module, SweepSolid, Wall } from '@lamna/types';
import { panelsOf } from '@lamna/parametric';
import { sweepSolidToCutlistRow } from '../../packages/parametric/src/engine';
import { baseModule } from '../../fixtures/helpers';
import { arcOracle, arcWallFor } from './oracles/arc';

/**
 * R-19 — swept / lathed profile quantities must use the true path length
 * (circumference for circles, arc length for curved hosts).
 */

const REL_TOL = 0.01;

function runningMm(row: CutlistRow | null): number {
  expect(row).not.toBeNull();
  const m = /runningMm=(\d+(?:\.\d+)?)/.exec(row!.info ?? '');
  return m ? Number(m[1]) : row!.length;
}

function expectClose(actual: number, expected: number) {
  expect(Math.abs(actual - expected) / expected, `${actual} vs ${expected}`).toBeLessThan(REL_TOL);
}

const cab: Module = baseModule('r19-cab', 0, 0, { width: 600, height: 720, depth: 580 });
const shutter = panelsOf(cab).find((p) => p.name === 'Shutter')!;
const FACE_W = shutter.boxSize[0];
const FACE_H = shutter.boxSize[1];

/** UV path on the shutter front face that is a true circle of radius r (mm) in world space. */
function faceCircleUv(r: number, a0: number, a1: number, segs: number) {
  return Array.from({ length: segs + 1 }, (_, i) => {
    const a = a0 + ((a1 - a0) * i) / segs;
    return { x: 0.5 + (r / FACE_W) * Math.cos(a), y: 0.5 + (r / FACE_H) * Math.sin(a) };
  });
}

function panelSweep(id: string, path: SweepSolid['path'], closedPath: boolean): SweepSolid {
  return {
    id,
    profileId: 'quarter-round',
    profileSizeMm: 12,
    path,
    closedPath,
    bindTo: { kind: 'panel', moduleId: cab.id, panelId: shutter.id, face: 'front' },
  };
}

function wallCornice(wall: Wall): SweepSolid {
  return {
    id: `cornice-${wall.id}`,
    profileId: 'ogee',
    profileSizeMm: 60,
    path: [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
    ],
    bindTo: { kind: 'wall', wallId: wall.id, edge: 'top' },
  };
}

describe('R-19 sweep / lathe running length', () => {
  it('fixture sanity: shutter face is available for panel binding', () => {
    expect(shutter).toBeDefined();
    expect(FACE_W).toBeGreaterThan(500);
    expect(FACE_H).toBeGreaterThan(500);
  });

  it('wall-bound cornice on a straight wall runs the full wall length', () => {
    const wall: Wall = { id: 'straight', start: { x: 0, y: 0 }, end: { x: 4200, y: 0 }, height: 2700, thickness: 120 };
    const row = sweepSolidToCutlistRow(wallCornice(wall), { walls: [wall] });
    expect(row?.kind).toBe('profile');
    expectClose(runningMm(row), 4200);
  });

  it('panel-bound rectangular loop equals the face perimeter', () => {
    const loop = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ];
    const row = sweepSolidToCutlistRow(panelSweep('rect-loop', loop, true), { modules: [cab] });
    expectClose(runningMm(row), 2 * (FACE_W + FACE_H));
  });

  it.each([
    { name: 'full circle', a1: 2 * Math.PI, closed: true, factor: 2 * Math.PI },
    { name: 'semicircle', a1: Math.PI, closed: false, factor: Math.PI },
  ])('panel-bound $name moulding matches analytic length', ({ a1, closed, factor }) => {
    const r = 250;
    const segs = 128;
    const pts = faceCircleUv(r, 0, a1, segs);
    const path = closed ? pts.slice(0, -1) : pts;
    const row = sweepSolidToCutlistRow(panelSweep(`circ-${segs}`, path, closed), { modules: [cab] });
    expect(row?.kind).toBe('profile');
    expectClose(runningMm(row), factor * r);
  });

  it('unbound closed circular plan sweep keeps the circular contour (perimeter ≈ 2πR)', () => {
    const R = 400;
    const N = 96;
    const path = Array.from({ length: N }, (_, i) => ({
      x: 1000 + R * Math.cos((2 * Math.PI * i) / N),
      y: 1000 + R * Math.sin((2 * Math.PI * i) / N),
    }));
    const row = sweepSolidToCutlistRow({ id: 'jaali-ring', profileId: 'rectangle', path, closedPath: true }) as
      | (CutlistRow & { shape?: { outlineMm?: [number, number][] } })
      | null;
    const outline = row?.shape?.outlineMm ?? [];
    expect(outline.length).toBeGreaterThanOrEqual(N);
    let per = 0;
    for (let i = 0; i < outline.length - 1; i++) {
      per += Math.hypot(outline[i + 1]![0] - outline[i]![0], outline[i + 1]![1] - outline[i]![1]);
    }
    expectClose(per, 2 * Math.PI * R);
    expect(Math.abs(row!.width - 2 * R)).toBeLessThanOrEqual(1);
    expect(Math.abs(row!.length - 2 * R)).toBeLessThanOrEqual(1);
  });

  describe.each([
    { name: 'quarter-circle wall R2000', deg: 90, r: 2000 },
    { name: 'semicircular wall R2000', deg: 180, r: 2000 },
  ])('wall-bound cornice on $name', ({ deg, r }) => {
    const wall = arcWallFor('arc-host', deg, r);
    const o = arcOracle(wall.start, wall.end, wall.arc!.bulge);

    // Known bug R-19: resolveWallBind lerps start→end, so cornices on arc walls are costed at chord length.
    it('running length equals the arc length of the host wall', () => {
      const row = sweepSolidToCutlistRow(wallCornice(wall), { walls: [wall] });
      expectClose(runningMm(row), o.arcLength);
    });
  });

  // Known bug R-19: lathe sweeps ignore mode/latheRadius; the 2-point [centre, edge] path becomes an R×0 contour.
  it('lathe ring (as authored by commitLatheSweep) is costed on its circumference 2πR', () => {
    const R = 300;
    const centre = { x: 2000, y: 1500 };
    const lathe: SweepSolid = {
      id: 'lathe-ring',
      profileId: 'bullnose',
      profileSizeMm: 40,
      path: [centre, { x: centre.x + R, y: centre.y }],
      mode: 'lathe',
      latheCenter: centre,
      latheRadius: R,
      latheSegments: 32,
    };
    const row = sweepSolidToCutlistRow(lathe);
    expect(row).not.toBeNull();
    expect(row!.width).toBeGreaterThan(0);
    expect(row!.length).toBeGreaterThan(0);
    expectClose(runningMm(row), 2 * Math.PI * R);
  });
});
