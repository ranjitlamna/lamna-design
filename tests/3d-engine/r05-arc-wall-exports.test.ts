import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { DesignState, Door, Point2D, SectionPlane, Wall, WindowOpening } from '@lamna/types';
import { emitDxf } from '../../packages/dwg/src/dxf/emit';
import { designToIfc } from '../../packages/parametric/src/ifcExport';
import { computeSection } from '../../packages/parametric/src/sections';
import { autoDimensionWall } from '../../packages/parametric/src/autoDim';
import { wallLength, wallPointAtDistance } from '../../packages/parametric/src/arcs';
import { designFromRooms } from '../../fixtures/helpers';
import { ARC_CASES, arcOracle, arcWallFor, type ArcOracle } from './oracles/arc';
import { entityLength, entitySamplePoints, parseDxf } from './oracles/dxf';
import { openIfc, typeCode, val, type IfcModel } from './oracles/ifc';

/**
 * R-05 — arc walls must survive DXF / IFC / section / auto-dim as arcs, not
 * endpoint chords. Openings are positioned by arc length along the wall
 * (`wallPointAtDistance` contract used by plan + 3D).
 */

const OPENING_W = 400;
const ON_ARC_TOL_MM = 2;

interface Fixture {
  wall: Wall;
  o: ArcOracle;
  doors: Door[];
  windows: WindowOpening[];
  state: DesignState;
}

function fixtureFor(deg: number, radius: number): Fixture {
  const wall = arcWallFor('arc-w', deg, radius);
  const o = arcOracle(wall.start, wall.end, wall.arc!.bulge);
  const L = o.arcLength;
  const doors: Door[] = [
    { id: 'd-start', wallId: wall.id, position: 100, width: OPENING_W, height: 2100 },
    { id: 'd-end', wallId: wall.id, position: L - 100 - OPENING_W, width: OPENING_W, height: 2100 },
  ];
  const windows: WindowOpening[] = [
    { id: 'w-mid', wallId: wall.id, position: L / 2 - OPENING_W / 2, width: OPENING_W, height: 1200, sillHeight: 900 },
  ];
  const state = designFromRooms('R-05', [
    { id: 'arc-room', name: 'Arc room', walls: [wall], modules: [], doors, windows },
  ]);
  return { wall, o, doors, windows, state };
}

/** Expected opening edge points (arc-length positions along the wall). */
function openingEdgeDistances(f: Fixture): number[] {
  return [...f.doors, ...f.windows].flatMap((op) => [op.position, op.position + op.width]);
}

function radialError(o: ArcOracle, p: Point2D): number {
  return Math.abs(Math.hypot(p.x - o.centre.x, p.y - o.centre.y) - o.radius);
}

describe.each(ARC_CASES)('R-05 arc wall — $name', ({ deg, radius }) => {
  const f = fixtureFor(deg, radius);
  let ifc: IfcModel;
  /** Same wall without openings, so web-ifc's void booleans don't perturb volume. */
  let ifcBare: IfcModel;

  beforeAll(async () => {
    ifc = await openIfc(designToIfc(f.state));
    ifcBare = await openIfc(
      designToIfc(designFromRooms('R-05 bare', [{ id: 'arc-room', name: 'Arc room', walls: [f.wall], modules: [] }]))
    );
  });
  afterAll(() => {
    ifc?.close();
    ifcBare?.close();
  });

  it('oracle self-check: plan/3D arc helpers match the analytic arc', () => {
    expect(wallLength(f.wall)).toBeCloseTo(f.o.arcLength, 6);
    for (const d of openingEdgeDistances(f)) {
      const p = wallPointAtDistance(f.wall, d);
      const q = f.o.pointAt(d);
      expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeLessThan(1e-6);
    }
    expect(f.o.arcLength / f.o.chord).toBeGreaterThan(1.1);
  });

  // Known bug R-05: emitDxf writes every wall as one LINE between endpoints (chord), ignoring shape/arc.
  it('DXF wall geometry follows the arc (ARC / bulged polyline), not the chord', () => {
    const dxf = parseDxf(emitDxf(f.state, { includeDimensions: false }));
    const wallEnts = dxf.entities.filter((e) => e.layer === 'LMN_WALLS');
    expect(wallEnts.length).toBeGreaterThan(0);
    const total = wallEnts.reduce((s, e) => s + entityLength(e), 0);
    expect(Math.abs(total - f.o.arcLength) / f.o.arcLength).toBeLessThan(0.01);
    const chordLine = wallEnts.find((e) => e.type === 'LINE' && Math.abs(entityLength(e) - f.o.chord) < 1);
    expect(chordLine).toBeUndefined();
    // DXF is Y-up: plan y = -dxf y.
    for (const e of wallEnts) {
      for (const p of entitySamplePoints(e)) {
        expect(radialError(f.o, { x: p.x, y: -p.y })).toBeLessThan(ON_ARC_TOL_MM);
      }
    }
  });

  // Known bug R-05: DXF opening endpoints are placed along the chord direction, off the arc.
  it('DXF opening endpoints lie on the arc at their arc-length positions', () => {
    const dxf = parseDxf(emitDxf(f.state, { includeDimensions: false }));
    const openings = dxf.entities.filter((e) => e.layer === 'LMN_OPENINGS');
    expect(openings).toHaveLength(3);
    const expected = openingEdgeDistances(f).map((d) => f.o.pointAt(d));
    const actual = openings.flatMap((e) => entitySamplePoints(e)).map((p) => ({ x: p.x, y: -p.y }));
    for (const p of actual) expect(radialError(f.o, p)).toBeLessThan(ON_ARC_TOL_MM);
    for (const q of expected) {
      const nearest = Math.min(...actual.map((p) => Math.hypot(p.x - q.x, p.y - q.y)));
      expect(nearest).toBeLessThan(ON_ARC_TOL_MM);
    }
  });

  // Known bug R-05: IfcWallStandardCase extrudes a rectangle of endpoint (chord) length.
  it('IFC wall solid length equals true arc length', () => {
    const walls = ifcBare.idsOfType('IFCWALLSTANDARDCASE');
    expect(walls).toHaveLength(1);
    const mesh = ifcBare.mesh(walls[0]!)!;
    const effLenMm = (mesh.volume / ((f.wall.thickness / 1000) * (f.wall.height / 1000))) * 1000;
    expect(Math.abs(effLenMm - f.o.arcLength) / f.o.arcLength).toBeLessThan(0.01);
  });

  // Known bug R-05: IfcOpeningElement placement is computed along the chord, off the curved wall.
  it('IFC opening placements lie on the arc', () => {
    const ids = ifc.idsOfType('IFCOPENINGELEMENT');
    expect(ids).toHaveLength(3);
    const byName = new Map<string, Point2D>();
    for (const id of ids) {
      const line = ifc.line(id, true);
      const coords = (line.ObjectPlacement.RelativePlacement.Location.Coordinates as unknown[]).map(val) as number[];
      byName.set(String(val(line.GlobalId)), { x: coords[0]! * 1000, y: coords[1]! * 1000 });
    }
    const mids = [...f.doors, ...f.windows].map((op) => f.o.pointAt(op.position + op.width / 2));
    for (const p of byName.values()) expect(radialError(f.o, p)).toBeLessThan(ON_ARC_TOL_MM);
    for (const q of mids) {
      const nearest = Math.min(...[...byName.values()].map((p) => Math.hypot(p.x - q.x, p.y - q.y)));
      expect(nearest).toBeLessThan(ON_ARC_TOL_MM);
    }
  });

  // Known bug R-05: emitOpening sets IfcLocalPlacement.PlacementRelTo to the wall product, not its placement.
  it('IFC opening placements are relative to an IfcObjectPlacement', () => {
    const ids = ifc.idsOfType('IFCOPENINGELEMENT');
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) {
      const lp = ifc.line(val(ifc.line(id).ObjectPlacement));
      const rel = val(lp.PlacementRelTo);
      if (rel == null) continue;
      expect(ifc.line(rel).type).toBe(typeCode('IFCLOCALPLACEMENT'));
    }
  });

  // Known bug R-05: computeSection intersects the cut line with the wall chord segment only.
  it('section cut through the apex intersects the curve, not the chord', () => {
    const dx = f.wall.end.x - f.wall.start.x;
    const dy = f.wall.end.y - f.wall.start.y;
    const nx = -dy / f.o.chord;
    const ny = dx / f.o.chord;
    const mid = { x: (f.wall.start.x + f.wall.end.x) / 2, y: (f.wall.start.y + f.wall.end.y) / 2 };
    const sgn = Math.sign(f.wall.arc!.bulge);
    const reach = Math.abs(f.wall.arc!.bulge) + 500;
    // Cut runs from just behind the chord to beyond the apex.
    const plane: SectionPlane = {
      id: 'cut',
      start: { x: mid.x - nx * sgn * 200, y: mid.y - ny * sgn * 200 },
      end: { x: mid.x + nx * sgn * reach, y: mid.y + ny * sgn * reach },
      viewDirection: 'right',
    };
    const sec = computeSection(plane, [f.wall], []);
    const hits = sec.wallSegments.filter((s) => s.wallId === f.wall.id);
    expect(hits).toHaveLength(1);
    expect(Math.hypot(hits[0]!.at.x - f.o.apex.x, hits[0]!.at.y - f.o.apex.y)).toBeLessThan(1);
  });

  // Known bug R-05: autoDimensionWall measures endpoint distance and lays opening chains along the chord.
  it('auto-dimension reports arc length and opening stops on the arc', () => {
    const dims = autoDimensionWall(f.wall, f.doors, f.windows);
    expect(dims.length).toBeGreaterThan(0);
    const overall = dims[0]!;
    const reported = overall.label != null ? parseFloat(overall.label) : Math.hypot(overall.end.x - overall.start.x, overall.end.y - overall.start.y);
    expect(Math.abs(reported - f.o.arcLength) / f.o.arcLength).toBeLessThan(0.01);
    for (const d of dims.slice(1)) {
      expect(radialError(f.o, d.start)).toBeLessThan(ON_ARC_TOL_MM);
      expect(radialError(f.o, d.end)).toBeLessThan(ON_ARC_TOL_MM);
    }
  });
});
