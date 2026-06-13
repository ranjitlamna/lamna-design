import { describe, expect, it } from 'vitest';
import { auditIfc4Export, designToIfc } from './ifcExport.js';
import type { DesignState } from '@lamna/types';

const FIXTURE: DesignState = {
  designName: 'IFC Audit Kitchen',
  rooms: [
    {
      id: 'room-kitchen',
      name: 'Kitchen',
      category: 'kitchen',
      walls: [
        { id: 'w1', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, height: 2700, thickness: 120 },
        { id: 'w2', start: { x: 4000, y: 0 }, end: { x: 4000, y: 3000 }, height: 2700, thickness: 120 },
        { id: 'w3', start: { x: 4000, y: 3000 }, end: { x: 0, y: 3000 }, height: 2700, thickness: 120 },
        { id: 'w4', start: { x: 0, y: 3000 }, end: { x: 0, y: 0 }, height: 2700, thickness: 120 },
      ],
      doors: [
        {
          id: 'd1',
          wallId: 'w1',
          position: 1200,
          width: 900,
          height: 2100,
          swingDirection: 'left',
        },
      ],
      windows: [
        {
          id: 'win1',
          wallId: 'w2',
          position: 800,
          width: 1200,
          height: 1200,
          sillHeight: 900,
        },
      ],
      modules: [
        {
          id: 'mod-1',
          type: 'base',
          x: 400,
          y: 400,
          width: 600,
          height: 720,
          depth: 580,
          thick: 18,
          shelves: 1,
          drawers: 0,
          material: 'mdf-18',
        },
      ],
    },
  ],
};

describe('designToIfc + auditIfc4Export', () => {
  it('emits IFC4 STEP with required spatial + product entities', () => {
    const step = designToIfc(FIXTURE, 'IFC Audit Kitchen');
    const audit = auditIfc4Export(step);
    expect(audit.ok).toBe(true);
    expect(audit.schema).toBe('IFC4');
    expect(audit.entityCounts.IFCWALLSTANDARDCASE).toBeGreaterThanOrEqual(4);
    expect(audit.entityCounts.IFCDOOR).toBeGreaterThanOrEqual(1);
    expect(audit.entityCounts.IFCWINDOW).toBeGreaterThanOrEqual(1);
    expect(audit.entityCounts.IFCFURNISHINGELEMENT).toBeGreaterThanOrEqual(1);
  });

  it('produces stable GUIDs across two exports of the same design', () => {
    const a = designToIfc(FIXTURE, 'Stable');
    const b = designToIfc(FIXTURE, 'Stable');
    const guidsA = [...a.matchAll(/IFCWALLSTANDARDCASE\('([^']+)'/g)].map((m) => m[1]);
    const guidsB = [...b.matchAll(/IFCWALLSTANDARDCASE\('([^']+)'/g)].map((m) => m[1]);
    expect(guidsA).toEqual(guidsB);
    expect(guidsA.length).toBeGreaterThan(0);
  });

  it('flags invalid schema in audit', () => {
    const audit = auditIfc4Export("FILE_SCHEMA(('IFC2X3'));\n#1=IFCPROJECT('x',$,'p',$,$,$,$,$,$);");
    expect(audit.ok).toBe(false);
    expect(audit.errors.some((e) => e.includes('IFC4'))).toBe(true);
  });
});
