import { describe, expect, it } from 'vitest';
import { ruledCutlistFromState } from '@lamna/parametric';
import type { ConstructionMethod, DesignState, Module } from '@lamna/types';
import { buildModuleProductionRows, buildProductionPackage, buildProductionPackageFromState, buildProductionRows } from './production-cutlist.service.js';

const mod: Module = {
  id: 'm1abcdef12345678',
  type: 'base',
  x: 0,
  y: 0,
  width: 600,
  height: 720,
  depth: 580,
  thick: 18,
  shelves: 0,
  drawers: 0,
  material: 'BWR Ply',
};

const state: DesignState = {
  designName: 'Golden',
  rooms: [{ id: 'room1', name: 'Kitchen', walls: [], modules: [mod] }],
  mfgRules: [],
};

describe('buildProductionRows construction methods', () => {
  it('removes a specified BWR sheet when the saved factory method requires MDF and BWP instead', () => {
    const design: DesignState = { ...state, rooms: [{ ...state.rooms[0]!, modules: [
      { ...mod, material: 'Coastal Ash', stockCore: 'BWR' },
    ] }], stockSelections: [{ projectId: 731, materialId: 401, catalogueName: 'Ash Sheet', finish: 'Coastal Ash',
      core: 'BWR', thick: 18, width: 1220, length: 2440, hasGrain: true }],
      productionMethods: { typeDefaults: [], methods: [{ id: 'method', orgId: 'qa', name: 'Mixed boards',
        carcassMaterial: 'MDF', backMaterial: 'BWP', edgebandSpec: {}, machiningDefaults: {}, hardware: [], isOrgDefault: true }] } };
    for (const rows of [ruledCutlistFromState(design), buildProductionPackageFromState(design).rows]) {
      expect(rows.find(row => row.panel === 'Back Panel')).toMatchObject({ material: 'BWP', stockCore: 'BWP' });
      expect(rows.find(row => row.panel === 'Left Panel')).toMatchObject({ material: 'MDF', stockCore: 'MDF' });
      expect(rows.every(row => !row.stockSelection)).toBe(true);
    }
  });
  it('keeps cabinet-specific banding on its owner in the designer preview and factory cutlist', () => {
    const shelved = { ...mod, id: 'cabinet-with-shelf', shelves: 1 };
    const design: DesignState = { ...state, rooms: [{ ...state.rooms[0]!, modules: [mod, shelved] }],
      mfgRules: [{ id: 'band-shelved', name: 'Shelved cabinets', enabled: true,
        when: { field: 'shelves', op: 'gt', value: 0 }, then: { edgeBand: { edges: ['front'], notation: 'QA-TAPE' } } }] };
    for (const rows of [ruledCutlistFromState(design), buildProductionPackageFromState(design).rows]) {
      const treated = rows.filter(r => r.moduleId === shelved.id);
      const untreated = rows.filter(r => r.moduleId === mod.id);
      expect(treated.length).toBeGreaterThan(0);
      expect(untreated.length).toBeGreaterThan(0);
      expect(treated.every(r => r.f === 'QA-TAPE')).toBe(true);
      expect(untreated.every(r => r.f !== 'QA-TAPE')).toBe(true);
    }
  });
  it('issues the selected sliding kit once per wardrobe and leaves the three sliding shutters undrilled', () => {
    const cabinet: Module = { ...mod, catalogItemId: 'built-in:cab:ws-3t-2400x2400x600-3t',
      width: 2400, height: 2400, depth: 600, drawers: 4, orderQuantity: 2,
      slidingFront: { overlapMm: 24, trackClearanceMm: 6, systemSku: 'QA-TRACK-3' } };
    const method: ConstructionMethod = { id: 'm-slides', orgId: 'qa', name: 'Door hardware',
      isOrgDefault: true, carcassMaterial: 'BWR Ply', backMaterial: '6mm MDF', edgebandSpec: {}, machiningDefaults: {},
      hardware: [{ partType: 'door-front', sku: 'TEST-HINGE', category: 'hinge', qty: 2 }] };
    const pkg = buildProductionPackageFromState({ ...state, constructionMethodId: method.id,
      rooms: [{ ...state.rooms[0]!, modules: [cabinet] }] }, { methods: new Map([[method.id, method]]) }, true);
    const doors = pkg.rows.filter(r => r.panel.startsWith('Sliding shutter'));
    expect(doors.map(d => d.width)).toEqual([803.333, 803.334, 803.333]);
    expect(doors.every(d => d.info?.includes('overlap 24') && !d.info.includes('bore'))).toBe(true);
    expect(pkg.hardwarePickList).toEqual([{ moduleId: cabinet.id, sku: 'QA-TRACK-3', qty: 2 }]);
  });

  it('produces identical rows when methods context is absent', () => {
    const baseline = buildProductionRows([mod], state);
    const withoutCtx = buildProductionRows([mod], state, undefined, undefined);
    const emptyCtx = buildProductionRows([mod], state, undefined, { methods: new Map() });
    expect(JSON.stringify(withoutCtx)).toBe(JSON.stringify(baseline));
    expect(JSON.stringify(emptyCtx)).toBe(JSON.stringify(baseline));
  });

  it('counts attached vendor hardware per cabinet and skips catalog finishes', () => {
    const first = { ...mod, catalogAccessoryRefs: [
      { catalogItemId: 'built-in:hw-blum-110', qty: 2 },
      { catalogItemId: 'built-in:fin-lam-grey', qty: 3 },
      { catalogItemId: 'catalog-record', hardwareSku: 'CUSTOM-16', qty: 1 },
    ] };
    const second = { ...mod, id: 'cabinet2', orderQuantity: 3, catalogAccessoryRefs: [{ catalogItemId: 'BLUM-110', qty: 4, role: 'hinge' }] };
    const rooms = [{ id: 'room1', name: 'Kitchen', walls: [], modules: [first, second] }];
    expect(buildProductionPackageFromState({ ...state, rooms }).hardwarePickList).toEqual([
      { moduleId: first.id, sku: 'BLUM-110', qty: 2 },
      { moduleId: first.id, sku: 'CUSTOM-16', qty: 1 },
      { moduleId: second.id, sku: 'BLUM-110', qty: 12 },
    ]);
  });

  it('keeps construction-method hardware pick list for Plus mapping', () => {
    const method: ConstructionMethod = {
      id: 'cm1',
      orgId: 'org',
      name: 'Minifix',
      carcassMaterial: 'BWR Ply',
      backMaterial: '6mm MDF',
      edgebandSpec: {},
      hardware: [{ sku: 'MINIFIX-15', qty: 4, partType: 'carcass-ex-back' }],
      machiningDefaults: {},
      isOrgDefault: true,
    };
    const pkg = buildProductionPackage([mod], state, undefined, {
      methods: new Map([[method.id, method]]),
    });
    expect(pkg.hardwarePickList.some((h) => h.sku === 'MINIFIX-15')).toBe(true);
    expect(pkg.hardwarePickList.every((h) => h.moduleId === mod.id)).toBe(true);
  });

  it('keeps bedroom hardware off a kitchen workscope', () => {
    const kitchen = { ...mod, id: 'kitchenmod0000001' };
    const bedroom = { ...mod, id: 'bedroommod0000001', x: 2000 };
    const method: ConstructionMethod = {
      id: 'cm1',
      orgId: 'org',
      name: 'Minifix',
      carcassMaterial: 'BWR Ply',
      backMaterial: '6mm MDF',
      edgebandSpec: {},
      hardware: [{ sku: 'MINIFIX-15', qty: 4, partType: 'carcass-ex-back' }],
      machiningDefaults: {},
      isOrgDefault: true,
    };
    const twoRooms: DesignState = {
      designName: 'Two rooms',
      rooms: [
        { id: 'kitchen', name: 'Kitchen', walls: [], modules: [kitchen] },
        { id: 'bed', name: 'Bedroom', walls: [], modules: [bedroom] },
      ],
      workscopes: [{ id: 'ws-k', name: 'Kitchen', roomIds: ['kitchen'] }],
      activeWorkscopeId: 'ws-k',
    };
    const pkg = buildProductionPackageFromState(twoRooms, { methods: new Map([[method.id, method]]) });
    expect(pkg.hardwarePickList.length).toBeGreaterThan(0);
    expect(pkg.hardwarePickList.every((h) => h.moduleId === kitchen.id)).toBe(true);
    expect(pkg.rows.every((r) => !r.panel.includes(bedroom.id.slice(0, 8)))).toBe(true);
  });
});

it('sends the same physical shelf and order count through module sync and pinned release', () => {
  const closet: Module = { ...mod, catalogItemId: 'pack:wh-wardrobe-test', width: 1150, depth: 600, height: 2000, orderQuantity: 3 };
  const design: DesignState = { ...state, rooms: [{ ...state.rooms[0]!, modules: [closet], wardrobeInternals: [
    { id: 'shelf', moduleId: closet.id, kind: 'shelf', anchor: 'shutter', u: 0, v: 800, width: 820, height: 1800, boardDepthMm: 510, boardThicknessMm: 19 },
  ] }] };
  const expected = { moduleId: closet.id, roomId: 'room1', width: 820, length: 510, thick: 19, copies: 1, qty: 3 };
  const shelf = (rows: ReturnType<typeof buildModuleProductionRows>) => rows.find(row => row.panel === 'Wardrobe shelf');
  expect(shelf(buildProductionPackageFromState(design, undefined, true).rows)).toMatchObject(expected);
  expect(shelf(buildModuleProductionRows(closet, design))).toMatchObject(expected);
});
