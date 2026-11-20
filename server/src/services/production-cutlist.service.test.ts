import { describe, expect, it } from 'vitest';
import type { ConstructionMethod, DesignState, Module } from '@lamna/types';
import { buildProductionPackage, buildProductionRows } from './production-cutlist.service.js';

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
  it('produces identical rows when methods context is absent', () => {
    const baseline = buildProductionRows([mod], state);
    const withoutCtx = buildProductionRows([mod], state, undefined, undefined);
    const emptyCtx = buildProductionRows([mod], state, undefined, { methods: new Map() });
    expect(JSON.stringify(withoutCtx)).toBe(JSON.stringify(baseline));
    expect(JSON.stringify(emptyCtx)).toBe(JSON.stringify(baseline));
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
  });
});
