import { describe, expect, it } from 'vitest';
import { gapsAreEqual } from '@lamna/parametric';
import { buildKitchenRunModules, swapRunModuleWidth, appendBaseToRun } from './kitchenRunKit';
import type { Space } from '@lamna/types';

const room: Space = {
  id: 'r1',
  name: 'Kitchen',
  walls: [
    {
      id: 'w1',
      start: { x: 0, y: 0 },
      end: { x: 3600, y: 0 },
      thickness: 100,
      height: 2700,
    },
  ],
  modules: [],
  doors: [],
  windows: [],
};

describe('kitchenRunKit', () => {
  it('leaves out a loft when its cabinet would break through the ceiling', () => {
    const kitchen = { ...room, walls: room.walls.map(w => ({ ...w, height: 2600 })) };
    const result = buildKitchenRunModules(kitchen, undefined, { baseCount: 2 });
    expect(result?.wallModules.length).toBeGreaterThan(0);
    expect(result?.loftModules).toHaveLength(0);
  });

  it('places full run with tall pantry, bases, appliance tower, wall, and loft rows', () => {
    const result = buildKitchenRunModules({ ...room, walls: room.walls.map(w => ({ ...w, height: 3000 })) }, undefined, { baseCount: 3, baseWidthMm: 600 });
    expect(result).not.toBeNull();
    expect(result!.tallModules).toHaveLength(1);
    expect(result!.baseModules).toHaveLength(3);
    expect(result!.applianceModules).toHaveLength(1);
    expect(result!.wallModules).toHaveLength(3);
    expect(result!.loftModules).toHaveLength(3);
    expect(result!.gapMm).toBe(0);
    const xs = result!.baseModules.map((m) => m.x).sort((a, b) => a - b);
    const widths = result!.baseModules.map((m) => m.width);
    expect(gapsAreEqual(xs, widths)).toBe(true);
  });

  it('places equal-gap base-only run when tall and appliance omitted', () => {
    const result = buildKitchenRunModules(room, undefined, {
      spacing: 'equal',
      baseCount: 3,
      baseWidthMm: 600,
      includeTallPantry: false,
      includeApplianceTower: false,
    });
    expect(result).not.toBeNull();
    expect(result!.baseModules).toHaveLength(3);
    expect(result!.wallModules).toHaveLength(3);
    expect(result!.tallModules).toHaveLength(0);
    expect(result!.applianceModules).toHaveLength(0);
    expect(result!.gapMm).toBe(800);
    const xs = result!.baseModules.map((m) => m.x).sort((a, b) => a - b);
    const widths = result!.baseModules.map((m) => m.width);
    expect(gapsAreEqual(xs, widths)).toBe(true);
    expect(xs[0]).toBe(100);
    expect(xs[2]! + widths[2]!).toBe(3500);
  });

  it('swapRunModuleWidth rebalances equal gaps after width change', () => {
    const built = buildKitchenRunModules(room, undefined, {
      baseCount: 3,
      baseWidthMm: 600,
      includeTallPantry: false,
      includeApplianceTower: false,
    });
    expect(built).not.toBeNull();
    const fullRoom: Space = {
      ...room,
      modules: built!.baseModules,
    };
    const target = built!.baseModules[1]!;
    const patches = swapRunModuleWidth(fullRoom, target.id, 450);
    expect(patches).not.toBeNull();
    const bases = patches!.filter((p) => built!.baseModules.some((b) => b.id === p.id));
    const xs = bases.map((p) => p.x).sort((a, b) => a - b);
    const widths = bases.map((p) => {
      const w = patches!.find((x) => x.id === p.id)?.width;
      return w ?? fullRoom.modules.find((m) => m.id === p.id)!.width;
    });
    expect(widths[1]).toBe(450);
    expect(gapsAreEqual(xs, widths)).toBe(true);
  });

  it('appendBaseToRun adds a module and keeps equal gaps', () => {
    const built = buildKitchenRunModules(room, undefined, {
      baseCount: 2,
      baseWidthMm: 600,
      includeTallPantry: false,
      includeApplianceTower: false,
      includeWallRow: false,
      includeLoftRow: false,
    });
    expect(built).not.toBeNull();
    const fullRoom: Space = { ...room, modules: built!.baseModules };
    const anchor = built!.baseModules[0]!;
    const added = appendBaseToRun(fullRoom, anchor.id, 600);
    expect(added).not.toBeNull();
    expect(added!.patches).toHaveLength(3);
    const xs = added!.patches.map((p) => p.x).sort((a, b) => a - b);
    const widths = added!.patches.map((p) => p.width ?? 600);
    expect(gapsAreEqual(xs, widths)).toBe(true);
  });

  it('places run on vertical wall (rev 13 P0)', () => {
    const vertical: Space = {
      ...room,
      walls: [{ id: 'w1', start: { x: 0, y: 0 }, end: { x: 0, y: 4800 }, thickness: 100, height: 2700 }],
    };
    const result = buildKitchenRunModules(vertical, undefined, { baseCount: 3, baseWidthMm: 600 });
    expect(result).not.toBeNull();
    expect(result!.baseModules).toHaveLength(3);
    expect(result!.wallModules).toHaveLength(3);
  });

  it('places galley opposite run when parallel walls detected (rev 13 P0)', () => {
    const galley: Space = {
      id: 'g1',
      name: 'Galley',
      walls: [
        { id: 'w1', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, thickness: 100, height: 2700 },
        { id: 'w2', start: { x: 0, y: 2400 }, end: { x: 4000, y: 2400 }, thickness: 100, height: 2700 },
      ],
      modules: [],
      doors: [],
      windows: [],
    };
    const result = buildKitchenRunModules(galley, undefined, { baseCount: 2, baseWidthMm: 600 });
    expect(result).not.toBeNull();
    expect(result!.baseModules.length).toBeGreaterThan(2);
  });

  it('applies sane hinge SKUs when design has no kwPrefs (rev 14 partial fix)', () => {
    const result = buildKitchenRunModules(room, undefined, { baseCount: 2, baseWidthMm: 600 });
    expect(result).not.toBeNull();
    const withHinge = result!.baseModules.filter((m) =>
      m.catalogAccessoryRefs?.some((r) => r.role === 'hinge')
    );
    expect(withHinge.length).toBeGreaterThan(0);
  });

  it('places L-shape corner run on both legs (rev 14 P0)', () => {
    const lKitchen: Space = {
      id: 'l1',
      name: 'L kitchen',
      walls: [
        { id: 'w1', start: { x: 0, y: 0 }, end: { x: 4200, y: 0 }, thickness: 100, height: 2700 },
        { id: 'w2', start: { x: 0, y: 0 }, end: { x: 0, y: 3000 }, thickness: 100, height: 2700 },
      ],
      modules: [],
      doors: [],
      windows: [],
    };
    const result = buildKitchenRunModules(lKitchen, undefined, { baseCount: 2, baseWidthMm: 600 });
    expect(result).not.toBeNull();
    expect(result!.baseModules.length).toBeGreaterThan(2);
  });
});
