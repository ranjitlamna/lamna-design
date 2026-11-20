import { beforeAll, describe, expect, it } from 'vitest';
import type { DesignState, SectionPlane, Space } from '@lamna/types';
import { emitDrawingPack, emitDxf } from '../../packages/dwg/src/dxf/emit';
import { designToIfc } from '../../packages/parametric/src/ifcExport';
import { generateCutlistFromState } from '../../packages/parametric/src/engine';
import { computeSection } from '../../packages/parametric/src/sections';
import { collectRooms, resolveWorkscopeRooms } from '../../packages/parametric/src/workscope';
import { designStateMeshBoxes } from '../../web/src/lib/designStateMeshBoxes';
import { designStateToGlbBlob } from '../../web/src/lib/designStateGlb';
import { FIXTURE_CATALOG, APARTMENT_2BHK_STATE, asFloorsLayout } from '../../fixtures';
import { entityCounts, parseDxf } from './oracles/dxf';
import { installFileReaderShim, parseGlb } from './oracles/glb';
import { openIfc } from './oracles/ifc';

/**
 * R-10 — the same design stored as top-level `rooms` or as `floors[].rooms`
 * must export identically. Exporters are called the way production calls them:
 *  - DXF / drawing pack: `rooms: resolveWorkscopeRooms(state)` (server/src/routes/v1/dxf.ts, InteropPanel.tsx)
 *  - GLB: full state (OutputsHubPanel.tsx → designStateToGlbBlob)
 *  - IFC: full state (server/src/routes/v1/ifc.ts)
 *  - Cutlist: generateCutlistFromState(state)
 */

const IFC_TYPES = [
  'IFCBUILDINGSTOREY',
  'IFCWALLSTANDARDCASE',
  'IFCSLAB',
  'IFCDOOR',
  'IFCWINDOW',
  'IFCOPENINGELEMENT',
  'IFCFURNISHINGELEMENT',
  'IFCBUILDINGELEMENTPROXY',
];

function dxfCounts(state: DesignState) {
  return entityCounts(parseDxf(emitDxf(state, { rooms: resolveWorkscopeRooms(state) })));
}

function drawingPackCounts(state: DesignState) {
  return entityCounts(parseDxf(emitDrawingPack({ ...state, rooms: resolveWorkscopeRooms(state) })));
}

async function ifcCounts(state: DesignState): Promise<Record<string, number>> {
  const m = await openIfc(designToIfc(state, 'parity'));
  try {
    return Object.fromEntries(IFC_TYPES.map((t) => [t, m.idsOfType(t).length]));
  } finally {
    m.close();
  }
}

async function glbSummary(state: DesignState) {
  const blob = await designStateToGlbBlob(state);
  const glb = parseGlb(await blob.arrayBuffer());
  return glb.meshNodes.map((n) => [...n.min, ...n.max].map((v) => Math.round(v * 1e4) / 1e4));
}

function sectionsFor(state: DesignState) {
  return collectRooms(state).map((room: Space) => {
    const xs = room.walls.flatMap((w) => [w.start.x, w.end.x]);
    const ys = room.walls.flatMap((w) => [w.start.y, w.end.y]);
    const midY = (Math.min(...ys) + Math.max(...ys)) / 2;
    const plane: SectionPlane = {
      id: `cut-${room.id}`,
      start: { x: Math.min(...xs) - 500, y: midY },
      end: { x: Math.max(...xs) + 500, y: midY },
      viewDirection: 'right',
    };
    return computeSection(plane, room.walls, room.modules);
  });
}

function moduleCount(state: DesignState): number {
  return collectRooms(state).reduce((s, r) => s + r.modules.length, 0);
}

beforeAll(() => installFileReaderShim());

describe.each(Object.entries(FIXTURE_CATALOG).map(([name, state]) => ({ name, state })))(
  'R-10 twin parity — $name',
  ({ state }) => {
    const twin = asFloorsLayout(state);
    const hasModules = moduleCount(state) > 0;

    it('fixture twin carries the same rooms', () => {
      expect(collectRooms(twin)).toEqual(collectRooms(state));
      expect(twin.rooms).toHaveLength(0);
    });

    it('GLB mesh boxes are identical', () => {
      expect(designStateMeshBoxes(twin)).toEqual(designStateMeshBoxes(state));
    });

    it('GLB binary nodes and bounds are identical', async () => {
      expect(await glbSummary(twin)).toEqual(await glbSummary(state));
    });

    it('DXF entity counts are identical (production rooms resolution)', () => {
      const base = dxfCounts(state);
      expect(base['LMN_WALLS:LINE']).toBeGreaterThan(0);
      expect(dxfCounts(twin)).toEqual(base);
    });

    it('DXF drawing-pack entity counts are identical', () => {
      const base = drawingPackCounts(state);
      expect(base['LMN_WALLS:LINE']).toBeGreaterThan(0);
      expect(drawingPackCounts(twin)).toEqual(base);
    });

    it('IFC element counts are identical', async () => {
      const base = await ifcCounts(state);
      expect(base.IFCWALLSTANDARDCASE).toBeGreaterThan(0);
      expect(await ifcCounts(twin)).toEqual(base);
    });

    it('cutlist rows are identical', () => {
      const base = generateCutlistFromState(state);
      if (hasModules) expect(base.length).toBeGreaterThan(0);
      expect(generateCutlistFromState(twin)).toEqual(base);
    });

    it('section cuts are identical', () => {
      const base = sectionsFor(state);
      expect(base.every((s) => s.wallSegments.length >= 2)).toBe(true);
      expect(sectionsFor(twin)).toEqual(base);
    });
  }
);

/** Migrated project: some rooms still top-level, others already under a floor (both accepted by collectRooms). */
describe('R-10 mixed shape (top-level rooms + floors[].rooms) — apartment-2bhk', () => {
  const canonical = APARTMENT_2BHK_STATE;
  const rooms = canonical.rooms;
  const mixed: DesignState = {
    ...canonical,
    rooms: rooms.slice(0, 2),
    floors: [{ id: 'ground', name: 'Ground floor', elevation: 0, height: 3000, rooms: rooms.slice(2) }],
  };
  let canonicalIfc: Record<string, number>;
  let mixedIfc: Record<string, number>;

  beforeAll(async () => {
    canonicalIfc = await ifcCounts(canonical);
    mixedIfc = await ifcCounts(mixed);
  });

  it('collectRooms sees every room once', () => {
    expect(collectRooms(mixed).map((r) => r.id).sort()).toEqual(rooms.map((r) => r.id).sort());
  });

  it('cutlist rows match the canonical design', () => {
    expect(generateCutlistFromState(mixed)).toEqual(generateCutlistFromState(canonical));
  });

  it('DXF entity counts match the canonical design', () => {
    expect(dxfCounts(mixed)).toEqual(dxfCounts(canonical));
  });

  it('IFC element counts match the canonical design', () => {
    expect(mixedIfc).toEqual(canonicalIfc);
  });

  it('GLB mesh boxes match the canonical design', () => {
    expect(designStateMeshBoxes(mixed)).toEqual(designStateMeshBoxes(canonical));
  });
});
