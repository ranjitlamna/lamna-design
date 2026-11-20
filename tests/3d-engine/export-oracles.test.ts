import { beforeAll, describe, expect, it } from 'vitest';
import { emitDxf } from '../../packages/dwg/src/dxf/emit';
import { auditIfc4Export, designToIfc } from '../../packages/parametric/src/ifcExport';
import { collectRooms } from '../../packages/parametric/src/workscope';
import { designStateMeshBoxes } from '../../web/src/lib/designStateMeshBoxes';
import { designStateToGlbBlob } from '../../web/src/lib/designStateGlb';
import { FIXTURE_CATALOG } from '../../fixtures';
import { parseDxf } from './oracles/dxf';
import { installFileReaderShim, parseGlb } from './oracles/glb';
import { openIfc } from './oracles/ifc';

/**
 * Export oracle smoke: every fixture's GLB / DXF / IFC parses in an
 * independent reader and the basic element counts line up with the design.
 * Risk-specific oracles live in r04/r05/r10/r17/r18/r19-*.test.ts.
 */
beforeAll(() => installFileReaderShim());

describe.each(Object.entries(FIXTURE_CATALOG).map(([name, state]) => ({ name, state })))(
  'export oracles — $name',
  ({ state }) => {
    const rooms = collectRooms(state);
    const wallCount = rooms.reduce((s, r) => s + r.walls.length, 0);
    const moduleCount = rooms.reduce((s, r) => s + r.modules.length, 0);
    const openingCount = rooms.reduce((s, r) => s + (r.doors?.length ?? 0) + (r.windows?.length ?? 0), 0);

    it('GLB parses as glTF 2.0 with one mesh node per mesh box', async () => {
      const blob = await designStateToGlbBlob(state);
      const glb = parseGlb(await blob.arrayBuffer());
      expect(glb.version).toBe(2);
      expect(glb.meshNodes).toHaveLength(designStateMeshBoxes(state).length);
    });

    it('DXF parses with dxf-parser and carries every wall, opening and module', () => {
      const dxf = parseDxf(emitDxf(state, { includeDimensions: false }));
      const on = (layer: string) => dxf.entities.filter((e) => e.layer === layer).length;
      expect(on('LMN_WALLS')).toBe(wallCount);
      expect(on('LMN_OPENINGS')).toBe(openingCount);
      expect(on('LMN_CABINETS')).toBe(moduleCount);
    });

    it('IFC opens in web-ifc with one wall entity per wall', async () => {
      const step = designToIfc(state);
      expect(auditIfc4Export(step).ok).toBe(true);
      const m = await openIfc(step);
      try {
        expect(m.idsOfType('IFCWALLSTANDARDCASE')).toHaveLength(wallCount);
        expect(m.idsOfType('IFCSLAB').length).toBeGreaterThan(0);
      } finally {
        m.close();
      }
    });
  }
);
