import { describe, expect, it } from 'vitest';
import type { ConstructionMethod, CutlistRow, DesignState, Module, Space } from '@lamna/types';
import { applyConstructionMethod, resolveConstructionMethod, resolveJobOverride, orgDefaultMethod } from './constructionMethods.js';

const baseRow: CutlistRow = {
  panel: 'm1abcdef Left Panel',
  copies: 2,
  thick: 18,
  width: 580,
  length: 720,
  material: 'BWR Ply',
  f: '1mm white',
  b: '',
  l: '',
  r: '',
  info: '',
};

const backRow: CutlistRow = {
  ...baseRow,
  panel: 'm1abcdef Back Panel',
  copies: 1,
  width: 564,
  length: 720,
};

const baseModule: Module = {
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

const puMethod: ConstructionMethod = {
  id: 'method-pu',
  orgId: 'org-a',
  name: 'PU Painted',
  carcassMaterial: 'PU Painted MDF',
  backMaterial: '6mm MDF Back',
  edgebandSpec: {
    carcass: { front: '2mm PU', left: '2mm PU', right: '2mm PU' },
    back: { front: 'none' },
  },
  hardware: [{ sku: 'CONF-32', qty: 4, partType: 'carcass-ex-back' }],
  machiningDefaults: {},
  isOrgDefault: false,
};

const orgDefaultDef: ConstructionMethod = {
  ...puMethod,
  id: 'method-org',
  name: 'Org Default',
  carcassMaterial: 'Org Carcass',
  isOrgDefault: true,
};

const typeDefaultMethod: ConstructionMethod = {
  ...puMethod,
  id: 'method-type',
  name: 'Base Default',
  carcassMaterial: 'Type Carcass',
};

const roomMethod: ConstructionMethod = {
  ...puMethod,
  id: 'method-room',
  name: 'Room Override',
  carcassMaterial: 'Room Carcass',
};

const jobMethod: ConstructionMethod = {
  ...puMethod,
  id: 'method-job',
  name: 'Job Override',
  carcassMaterial: 'Job Carcass',
};

function methodsMap(...items: ConstructionMethod[]) {
  return new Map(items.map((m) => [m.id, m]));
}

describe('applyConstructionMethod', () => {
  it('passes rows through unchanged when method is null', () => {
    const { rows, hardwarePickList } = applyConstructionMethod([baseRow], null, baseModule);
    expect(rows).toEqual([baseRow]);
    expect(hardwarePickList).toEqual([]);
  });

  it('changes carcass and back materials on targeted rows only', () => {
    const { rows } = applyConstructionMethod([baseRow, backRow], puMethod, baseModule);
    expect(rows[0]?.material).toBe('PU Painted MDF');
    expect(rows[0]?.f).toBe('2mm PU');
    expect(rows[1]?.material).toBe('6mm MDF Back');
    expect(rows[1]?.f).toBe('none');
  });

  it('explodes hardware into a pick list with copies multiplier', () => {
    const { hardwarePickList } = applyConstructionMethod([baseRow], puMethod, baseModule);
    expect(hardwarePickList).toEqual([
      {
        sku: 'CONF-32',
        qty: 8,
        partType: 'carcass-ex-back',
        panel: baseRow.panel,
        moduleId: baseModule.id,
        methodId: puMethod.id,
        methodVersion: puMethod.id,
      },
    ]);
  });

  it('pins the method and totals two drawer units plus one hinged unit', () => {
    const method: ConstructionMethod = {
      ...puMethod,
      id: 'method-hw',
      updatedAt: '2026-11-21',
      hardware: [
        { sku: 'HINGE-110', qty: 2, partType: 'door-front' },
        { sku: 'RUNNER-450', qty: 1, partType: 'drawer-front' },
      ],
    };
    const shutter = { ...baseRow, panel: 'Shutter', copies: 1 };
    const drawer = { ...baseRow, panel: 'Drawer front', copies: 1 };
    const hinged = applyConstructionMethod([shutter], method, { ...baseModule, id: 'hinged' });
    const drawerA = applyConstructionMethod([drawer], method, { ...baseModule, id: 'drawer-a' });
    const drawerB = applyConstructionMethod([drawer], method, { ...baseModule, id: 'drawer-b' });
    const lines = [...hinged.hardwarePickList, ...drawerA.hardwarePickList, ...drawerB.hardwarePickList];
    const qty = (sku: string) => lines.filter((h) => h.sku === sku).reduce((sum, h) => sum + h.qty, 0);
    expect(qty('HINGE-110')).toBe(2);
    expect(qty('RUNNER-450')).toBe(2);
    expect(lines.every((h) => h.methodId === 'method-hw' && h.methodVersion === '2026-11-21')).toBe(true);
  });
});

describe('resolveConstructionMethod', () => {
  const room: Space = {
    id: 'room1',
    name: 'Kitchen',
    walls: [],
    modules: [baseModule],
    constructionMethodId: 'method-room',
  };

  const state: DesignState = {
    designName: 'Test',
    rooms: [room],
    constructionMethodId: 'method-job',
  };

  it('prefers job override over room, type, and org defaults', () => {
    const map = methodsMap(orgDefaultDef, typeDefaultMethod, roomMethod, jobMethod);
    const jobOverride = resolveJobOverride(room, state, map);
    const resolved =
      resolveConstructionMethod(baseModule, room, state, { base: typeDefaultMethod }, jobOverride) ??
      orgDefaultMethod(map);
    expect(resolved?.carcassMaterial).toBe('Job Carcass');
  });

  it('falls through job > room > type > org default', () => {
    const map = methodsMap(orgDefaultDef, typeDefaultMethod, roomMethod, jobMethod);

    expect(
      resolveConstructionMethod(
        baseModule,
        room,
        { ...state, constructionMethodId: 'method-job' },
        { base: typeDefaultMethod },
        resolveJobOverride(room, { ...state, constructionMethodId: 'method-job' }, map)
      )?.id
    ).toBe('method-job');

    expect(
      resolveConstructionMethod(
        baseModule,
        room,
        { ...state, constructionMethodId: undefined },
        { base: typeDefaultMethod },
        resolveJobOverride(room, { ...state, constructionMethodId: undefined }, map)
      )?.id
    ).toBe('method-room');

    expect(
      (
        resolveConstructionMethod(
          baseModule,
          { ...room, constructionMethodId: undefined },
          { ...state, constructionMethodId: undefined },
          { base: typeDefaultMethod },
          resolveJobOverride(
            { ...room, constructionMethodId: undefined },
            { ...state, constructionMethodId: undefined },
            map
          )
        ) ?? orgDefaultMethod(map)
      )?.id
    ).toBe('method-type');

    expect(
      (
        resolveConstructionMethod(
          baseModule,
          { ...room, constructionMethodId: undefined },
          { ...state, constructionMethodId: undefined },
          {},
          resolveJobOverride(
            { ...room, constructionMethodId: undefined },
            { ...state, constructionMethodId: undefined },
            map
          )
        ) ?? orgDefaultMethod(map)
      )?.id
    ).toBe('method-org');
  });
});
