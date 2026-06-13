import { describe, expect, it } from 'vitest';
import type { DesignState, Module } from '@lamna/types';
import { buildProductionRows } from './production-cutlist.service.js';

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
});
