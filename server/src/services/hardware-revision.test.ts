import { describe, expect, it } from 'vitest';
import type { ConstructionMethod, Module, Space } from '@lamna/types';
import { compareHardwareRevisions } from './hardware-revision.js';

function room(first: number, second: number): Space {
  function cabinet(id: string, qty: number): Module {
    return {
      id, type: 'base', x: 0, y: 0, width: 600, height: 720, depth: 560,
      thick: 18, shelves: 0, drawers: 0, material: 'MDF',
      catalogAccessoryRefs: [{ catalogItemId: 'runner', role: 'runner', hardwareSku: 'RUN-450', qty }],
    };
  }
  return { id: 'kitchen', name: 'Kitchen', walls: [], modules: [cabinet('a', first), cabinet('b', second)] };
}

describe('hardware revision review', () => {
  it('compares saved method quantities and respects the explicit SKU on each cabinet', () => {
    const kitchen = room(1, 2);
    kitchen.modules[1]!.catalogAccessoryRefs = [];
    kitchen.modules[1]!.orderQuantity = 3;
    const settings = (qty: number) => {
      const method: ConstructionMethod = { id: 'method', orgId: 'qa', name: 'Run', carcassMaterial: 'MDF',
        backMaterial: 'MDF', edgebandSpec: {}, machiningDefaults: {}, isOrgDefault: true,
        hardware: [{ sku: 'RUN-450', qty, partType: 'back', category: 'runner' }] };
      return { productionMethods: { methods: [method], typeDefaults: [] } };
    };
    const changes = compareHardwareRevisions([kitchen], [kitchen], settings(4), settings(2));
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ issued: { unit: 'Unit 02', qty: 12 }, live: { unit: 'Unit 02', qty: 6 } });
  });
  it('locates a transfer between cabinets even when the order total is unchanged', () => {
    const changes = compareHardwareRevisions([room(1, 2)], [room(2, 1)]);
    expect(changes.map(c => [c.issued?.unit, c.issued?.qty, c.live?.qty])).toEqual([
      ['Unit 01', 1, 2], ['Unit 02', 2, 1],
    ]);
  });

  it('retains issued unit numbers when the saved cabinet list is reordered', () => {
    const issued = { ...room(1, 2), drawingUnitNumbers: { a: 7, b: 9 } };
    const live = { ...issued, modules: [...issued.modules].reverse() };
    expect(compareHardwareRevisions([issued], [live])).toEqual([]);
  });
});
