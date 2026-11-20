import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Module } from '@lamna/types';
import { moduleToBlenderBoxes } from '../../packages/parametric/src/blenderSceneBoxes';
import { designToIfc } from '../../packages/parametric/src/ifcExport';
import { designStateToGlbBlob } from '../../web/src/lib/designStateGlb';
import { designFromRooms, rectRoom } from '../../fixtures/helpers';
import { installFileReaderShim, parseGlb, topPlanArea } from './oracles/glb';
import { openIfc, topFacePlanTriangles, type IfcModel } from './oracles/ifc';

/**
 * R-18 — non-box massing / imported modules must not degrade to their AABB.
 * Oracle: exported plan footprint area vs the true (circular) footprint.
 *
 * AABB fallbacks recorded by this suite:
 *  - `blenderSceneBoxes.moduleToBlenderBoxes` → `aabbBox()` for massing + importMeshGeometry.
 *  - `designStateMeshBoxes` (client GLB) → `panelsOf()` carcass boxes, ignoring massingProfile / importMeshGeometry.
 * Non-AABB paths: `ifcExport` (IfcArbitraryClosedProfileDef / IfcTriangulatedFaceSet).
 */

const R = 500; // mm
const N = 64;
const H = 800;
const FOOTPRINT_TOL = 0.05;

const circle = Array.from({ length: N }, (_, i) => {
  const a = (2 * Math.PI * i) / N;
  return { u: R * Math.cos(a), v: R * Math.sin(a) };
});
/** Exact area of the N-gon actually authored (≈ πR²). */
const TRUE_AREA_MM2 = (N / 2) * R * R * Math.sin((2 * Math.PI) / N);

const massing: Module = {
  id: 'r18-massing',
  type: 'massing',
  x: 1000,
  y: 1000,
  width: 2 * R,
  height: H,
  depth: 2 * R,
  thick: 18,
  shelves: 0,
  drawers: 0,
  material: 'massing',
  massingProfile: { kind: 'polygon', uvPoints: circle },
};

/** Closed cylinder soup, module-local metres, centred, Y-up (importMeshGeometry contract). */
function cylinderPositions(): number[] {
  const r = R / 1000;
  const h = H / 1000;
  const pos: number[] = [];
  const p = (i: number, y: number) => [r * Math.cos((2 * Math.PI * i) / N), y, r * Math.sin((2 * Math.PI * i) / N)];
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N;
    pos.push(0, h / 2, 0, ...p(j, h / 2), ...p(i, h / 2));
    pos.push(0, -h / 2, 0, ...p(i, -h / 2), ...p(j, -h / 2));
    pos.push(...p(i, -h / 2), ...p(i, h / 2), ...p(j, h / 2));
    pos.push(...p(i, -h / 2), ...p(j, h / 2), ...p(j, -h / 2));
  }
  return pos;
}

const imported: Module = {
  id: 'r18-import',
  type: 'base',
  x: 3000,
  y: 1000,
  width: 2 * R,
  height: H,
  depth: 2 * R,
  thick: 18,
  shelves: 0,
  drawers: 0,
  material: 'mdf-18',
  importMeshGeometry: { positions: cylinderPositions() },
};

const stateWith = (m: Module) =>
  designFromRooms('R-18', [rectRoom({ id: 'r18-room', name: 'Room', originX: 0, originY: 0, width: 5000, depth: 4000, modules: [m] })]);

function relErr(area: number): number {
  return Math.abs(area - TRUE_AREA_MM2) / TRUE_AREA_MM2;
}

describe.each([
  { label: 'massing with circular massingProfile', mod: massing, ifcType: 'IFCBUILDINGELEMENTPROXY' },
  { label: 'imported cylinder mesh (importMeshGeometry)', mod: imported, ifcType: 'IFCFURNISHINGELEMENT' },
])('R-18 $label', ({ mod, ifcType }) => {
  let ifc: IfcModel;

  beforeAll(async () => {
    installFileReaderShim();
    ifc = await openIfc(designToIfc(stateWith(mod)));
  });
  afterAll(() => ifc?.close());

  it('IFC body footprint matches the true footprint', () => {
    const ids = ifc.idsOfType(ifcType);
    expect(ids).toHaveLength(1);
    const tris = topFacePlanTriangles(ifc.mesh(ids[0]!)!);
    const area = tris.reduce(
      (s, [a, b, c]) => s + Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2,
      0
    );
    expect(relErr(area)).toBeLessThan(FOOTPRINT_TOL);
  });

  // Known bug R-18: moduleToBlenderBoxes returns a single width×depth AABB for massing/imported meshes.
  it('Blender scene footprint is not inflated to the AABB', () => {
    const boxes = moduleToBlenderBoxes(mod);
    const area = boxes.reduce((s, b) => s + b.width * b.depth, 0);
    expect(relErr(area)).toBeLessThan(FOOTPRINT_TOL);
  });

  // Known bug R-18: client GLB emits panelsOf() carcass boxes, so the circular footprint becomes a square.
  it('client GLB footprint is not inflated to the AABB', async () => {
    const blob = await designStateToGlbBlob(stateWith(mod));
    const glb = parseGlb(await blob.arrayBuffer());
    const areaMm2 = topPlanArea(glb, glb.meshNodes) * 1e6;
    expect(relErr(areaMm2)).toBeLessThan(FOOTPRINT_TOL);
  });
});
