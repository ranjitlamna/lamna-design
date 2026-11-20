import { describe, expect, it } from 'vitest';
import {
  buildApplianceSchedule,
  buildDoorSchedule,
  buildHardwareSchedule,
  buildSchedule,
  buildScheduleCsvContent,
  buildWindowSchedule,
  unifiedBoqSchedule,
  unifiedBoqMaterials,
} from './schedules.js';
import type { Space } from '@lamna/types';

const room: Space = {
  id: 'r1',
  name: 'Kitchen',
  walls: [],
  modules: [],
};

describe('buildDoorSchedule / buildWindowSchedule', () => {
  it('groups identical doors and preserves a representative id', () => {
    const r: Space = {
      ...room,
      doors: [
        { id: 'd-a', wallId: 'w1', position: 0, width: 900, height: 2100, swingDirection: 'left' },
        { id: 'd-b', wallId: 'w1', position: 1000, width: 900, height: 2100, swingDirection: 'left' },
      ],
    };
    const rows = buildDoorSchedule([r]);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.qty).toBe(2);
    expect(rows[0]!.sourceDoorId).toMatch(/d-/);
  });

  it('builds CSV with header row', () => {
    const r: Space = {
      ...room,
      doors: [{ id: 'd1', wallId: 'w1', position: 0, width: 800, height: 2000, swingDirection: 'right' }],
    };
    const csv = buildScheduleCsvContent({ kind: 'door', rooms: [r] });
    expect(csv.split('\n')[0]).toContain('Tag');
    expect(csv).toContain('D-01');
  });
});

describe('buildHardwareSchedule', () => {
  it('aggregates accessory refs and handle SKUs', () => {
    const r: Space = {
      ...room,
      modules: [
        {
          id: 'm1',
          type: 'base',
          x: 0,
          y: 0,
          width: 600,
          height: 720,
          depth: 560,
          thick: 18,
          shelves: 0,
          drawers: 0,
          material: 'mdf-18',
          catalogAccessoryRefs: [{ catalogItemId: 'hinge-x', qty: 4, role: 'hinge' }],
        },
      ],
      moduleStyles: [{ moduleId: 'm1', doorStyle: 'shaker', handleSku: 'hdl-01' }],
    };
    const rows = buildHardwareSchedule([r]);
    const skus = new Set(rows.map((x: (typeof rows)[number]) => x.sku));
    expect(skus.has('hinge-x')).toBe(true);
    expect(skus.has('hdl-01')).toBe(true);
    expect(buildSchedule({ kind: 'hardware', rooms: [r] }).length).toBeGreaterThan(0);
  });

  it('includes per-leaf shutter system SKU', () => {
    const r: Space = {
      ...room,
      modules: [
        {
          id: 'm1',
          type: 'base',
          x: 0,
          y: 0,
          width: 600,
          height: 720,
          depth: 560,
          thick: 18,
          shelves: 0,
          drawers: 0,
          material: 'mdf-18',
        },
      ],
      moduleStyles: [
        {
          moduleId: 'm1',
          doorStyle: 'slab',
          leaves: [{ hingeSide: 'left', shutterSystemSku: 'SYS-HINGED' }],
        },
      ],
    };
    const rows = buildHardwareSchedule([r]);
    expect(rows.some((x) => x.sku === 'SYS-HINGED')).toBe(true);
  });
});

describe('buildApplianceSchedule', () => {
  it('lists decor instances', () => {
    const r: Space = {
      ...room,
      decor: [
        {
          id: 'dec1',
          catalogItemId: 'oven-1',
          position: { x: 100, y: 200 },
          orientation: 0,
          z: 0,
          scale: 1,
        },
      ],
    };
    const rows = buildApplianceSchedule([r]);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.catalogItemId).toBe('oven-1');
    expect(rows[0]!.decorId).toBe('dec1');
  });
});

describe('buildWindowSchedule', () => {
  it('returns typed rows for windows', () => {
    const r: Space = {
      ...room,
      windows: [
        {
          id: 'win1',
          wallId: 'w1',
          position: 200,
          width: 1200,
          height: 1200,
          sillHeight: 900,
        },
      ],
    };
    const rows = buildWindowSchedule([r]);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.widthMm).toBe(1200);
  });
});

describe('unifiedBoqSchedule (K6)', () => {
  it('merges panel + hardware + appliance sections', () => {
    const r: Space = {
      ...room,
      modules: [
        {
          id: 'm1',
          type: 'base',
          x: 0,
          y: 0,
          width: 600,
          height: 720,
          depth: 580,
          thick: 18,
          shelves: 0,
          drawers: 0,
          material: 'White Laminate',
          catalogAccessoryRefs: [{ catalogItemId: 'hinge-x', qty: 2, role: 'hinge' }],
        },
      ],
      decor: [
        {
          id: 'dec1',
          catalogItemId: 'oven-1',
          position: { x: 100, y: 200 },
          orientation: 0,
          z: 0,
          scale: 1,
        },
      ],
    };
    const rows = unifiedBoqSchedule([r]);
    const sections = rows.map((row) => row.cells.find((c) => c.key === 'Section')?.value);
    expect(sections).toContain('Panel');
    expect(sections).toContain('Hardware');
    expect(sections).toContain('Appliance');
    expect(sections).toContain('Material');
    const mats = unifiedBoqMaterials([r]);
    expect(mats.length).toBeGreaterThan(0);
    expect(mats[0]!.areaM2).toBeGreaterThan(0);
    expect(mats[0]!.sheets).toBeGreaterThan(0);
  });
});
