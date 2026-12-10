import { describe, expect, it } from 'vitest';
import type { DesignState, Module, Space, SweepSolid, WardrobeInternal } from '@lamna/types';
import { aggregateRows, generateCutlist, generateCutlistFromState, moduleToCutlist, shutterSystemsToCutlist, sweepSolidToCutlistRow, wardrobeInternalsToCutlist } from './engine.js';
import { moduleFittingPlacements, sensysPlatePreviews } from './manufacturerFittings.js';
import { panelsOf, panelFinishKey, panelSolidToCutlistRow } from './panelsOf.js';

const baseModule: Module = {
  id: 'm1',
  type: 'base',
  x: 0,
  y: 0,
  width: 600,
  height: 720,
  depth: 580,
  thick: 18,
  shelves: 1,
  drawers: 2,
  material: 'White Laminate',
};

describe('moduleToCutlist', () => {
  it('keeps project tape codes compatible with factory edge dimensions', () => {
    const [panel] = panelsOf(baseModule);
    expect(panelSolidToCutlistRow({
      ...panel!, panelMaterials: { edgeBandCode: 'IN' },
      f: '0.8', b: 'OLD*2*25', l: '0', r: 'bare',
    })).toMatchObject({ f: 'IN*0.8*22', b: 'IN*2*25', l: '0', r: 'bare' });
  });

  it.each([0.8, 1, 1.3, 2] as const)('uses a selected %s mm gauge on taped edges only', thickness => {
    const [panel] = panelsOf(baseModule);
    expect(panelSolidToCutlistRow({
      ...panel!, panelMaterials: { edgeBandThicknessMm: thickness },
      f: '0.8', b: 'OLD*2*25', l: 'pvc-2mm', r: 'bare',
    })).toMatchObject({ f: `${thickness}*${thickness}*22`, b: `OLD*${thickness}*25`, l: `${thickness}*${thickness}*22`, r: 'bare' });
  });

  it('uses exposed laminate, then shutter laminate, or the chosen contrast on an individual panel', () => {
    const mod: Module = { ...baseModule, drawers: 0 };
    const original = panelsOf(mod);
    const key = (role: (typeof original)[number]['role']) => panelFinishKey(original.find(panel => panel.role === role)!);
    const exposed = { id: 1, name: 'Exposed oak' };
    const shutter = { id: 2, name: 'Shutter white' };
    mod.panelMaterials = { [key('side-L')]: { outer: exposed }, [key('shutter')]: { outer: shutter } };
    mod.edgeBanding = { exposed: ['left'], projectCodes: { 1: 'OAK', 2: 'WHITE' } };
    const right = () => moduleToCutlist(mod).find(row => row.panel === 'Right Panel')!;
    expect(right()).toMatchObject({ f: 'OAK*0.8*22', b: 'C2*0.8*22', edgeBandCodes: ['OAK'] });
    mod.edgeBanding.exposed = [];
    expect(right().f).toBe('WHITE*0.8*22');
    mod.panelMaterials[key('side-R')] = { edgeBandMode: 'contrast', edgeBandContrast: exposed, edgeBandThicknessMm: 1 };
    expect(right().f).toBe('OAK*1*22');
  });

  it.each(['left', 'right'] as const)('mounts the Sensys plate against the %s structural side', side => {
    const mod = { ...baseModule, drawers: 0 };
    const frontKey = panelsOf(mod).find(panel => panel.role === 'shutter')!.frontKey!;
    mod.catalogAccessoryRefs = [
      { catalogItemId: 'built-in:hettich-9071205', role: 'hinge', qty: 1, hingeMounts: [{ frontKey, side, heightMm: 125, setbackMm: 4 }] },
      { catalogItemId: 'built-in:hettich-9071577', qty: 1 },
    ];
    const panels = panelsOf(mod);
    const hinges = moduleFittingPlacements(mod.catalogAccessoryRefs, panels);
    const [plate] = sensysPlatePreviews(mod.catalogAccessoryRefs, panels, hinges);
    const gable = panels.find(panel => panel.type === side)!;
    expect(plate).toMatchObject({ sku: '9071577', panelId: gable.id, right: side === 'right' });
    expect(plate!.position).toEqual([side === 'right' ? 282 : -282, hinges[0]!.y, 253]);
    const notes = moduleToCutlist(mod).filter(row => row.info.includes('9071577 D3 plate'));
    expect(notes.map(row => row.panel)).toEqual([gable.name]);
  });

  it('emits the expected panels for a base unit', () => {
    const rows = moduleToCutlist(baseModule);
    expect(rows.map((r) => r.panel)).toEqual([
      'Left Panel',
      'Right Panel',
      'Top Panel',
      'Bottom Panel',
      'Back Panel',
      'Shelf 1',
      'Drawer Front 1',
      'Drawer 1 Left Side',
      'Drawer 1 Right Side',
      'Drawer 1 Box Front',
      'Drawer 1 Back',
      'Drawer 1 Bottom',
      'Drawer Front 2',
      'Drawer 2 Left Side',
      'Drawer 2 Right Side',
      'Drawer 2 Box Front',
      'Drawer 2 Back',
      'Drawer 2 Bottom',
      'Front Skirting',
      'Left Skirting',
      'Right Skirting',
      'Back Skirting',
    ]);
  });

  it('keeps the specified core under an applied finish, with independent back-board stock', () => {
    const m = { ...baseModule, material: 'bwr-ply-18',
      faceFinish:{front:'Walnut',back:'hdhmr-6'}, backThickMm:6 };
    const rows = moduleToCutlist(m);
    const front = rows.find(r=>r.panel.startsWith('Drawer Front'))!;
    expect(front).toMatchObject({material:'Walnut / BWR',finishMaterial:'Walnut',stockCore:'BWR',thick:18});
    expect(rows.find(r=>r.panel==='Back Panel')).toMatchObject({material:'hdhmr-6',stockCore:'HDHMR',thick:6});
    expect(moduleToCutlist({...m, material:'Studio walnut', stockCore:'MDF'}).find(r=>r.panel.startsWith('Drawer Front')))
      .toMatchObject({material:'Walnut / MDF', finishMaterial:'Walnut', stockCore:'MDF'});
    const other = {...front,stockCore:'MDF' as const};
    expect(aggregateRows([front,other])).toHaveLength(2);
  });

  it('uses faceFinish override on drawer fronts', () => {
    const rows = moduleToCutlist({
      ...baseModule,
      material: 'White Laminate',
      faceFinish: { front: 'Walnut Veneer' },
    });
    const drawerFronts = rows.filter((r) => r.panel.startsWith('Drawer Front'));
    expect(drawerFronts.length).toBeGreaterThan(0);
    for (const r of drawerFronts) {
      expect(r.material).toBe('Walnut Veneer');
    }
    const left = rows.find((r) => r.panel === 'Left Panel');
    expect(left?.material).toBe('White Laminate');
  });

  it('uses customPanels when type is custom', () => {
    const rows = moduleToCutlist({
      ...baseModule,
      type: 'custom',
      customPanels: [
        {
          panel: 'Custom A',
          copies: 1,
          thick: 18,
          width: 100,
          length: 200,
          material: 'Walnut Veneer',
          f: 'C2*0.8*22',
          b: 'C2*0.8*22',
          l: 'C2*0.8*22',
          r: 'C2*0.8*22',
          info: '',
        },
      ],
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.panel).toBe('Custom A');
  });

  it('re-resolves customPanelsRaw against current customParameterValues (T-W4c)', () => {
    const rows = moduleToCutlist({
      ...baseModule,
      type: 'custom',
      customParameterValues: { shelfDepth: 280 },
      customPanelsRaw: [
        {
          id: 'p-shelf',
          type: 'shelf',
          name: 'Shelf X',
          copies: 1,
          thick: 18,
          width: 100,
          length: 100,
          widthExpr: 'shelfDepth',
          lengthExpr: 'width - 2*thick',
          material: 'BWR Ply',
          f: 'none',
          b: 'none',
          l: 'none',
          r: 'none',
        },
      ],
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.width).toBe(280);
    expect(rows[0]?.length).toBe(600 - 2 * 18);
  });

  it('aggregates identical rows by all key fields including edges', () => {
    const rows = generateCutlist([baseModule, { ...baseModule, id: 'm2' }]);
    const left = rows.find((r) => r.panel === 'Left Panel');
    expect(left?.copies).toBe(2);
  });

  it('does not merge rows with different edge specs', () => {
    const a = { ...moduleToCutlist(baseModule)[0]! };
    const b = { ...a, f: 'C9*0.8*22' };
    const out = aggregateRows([a, b]);
    expect(out).toHaveLength(2);
  });
});
it('keeps massing in the design without inventing cabinet boards', () => {
  const mass = { x: 0, y: 0, width: 900, height: 850, depth: 700, thick: 18, shelves: 0, drawers: 0, material: 'Walnut', id: 'display-plinth', type: 'massing' as const };
  expect(moduleToCutlist(mass)).toEqual([]);
});

it('keeps different order multipliers on otherwise identical parts when aggregating a schedule', () => {
  const state: DesignState = { designName: 'mixed order', rooms: [{ id: 'r', name: 'Room', walls: [],
    modules: [baseModule, { ...baseModule, id: 'b', orderQuantity: 3 }] }] };
  const rows = generateCutlistFromState(state).filter(r => r.panel === 'Left Panel');
  expect(rows.reduce((n,r)=>n+r.copies*(r.qty ?? 1),0)).toBe(4);
});

it('produces a shelf board with a real depth independent of its former elevation placeholder', () => {
  const rows = wardrobeInternalsToCutlist([{ id:'fixed', moduleId:baseModule.id, kind:'shelf', anchor:'shutter',
    u:0, v:32, height:1800, width:490, boardDepthMm:400, boardThicknessMm:19 }], [baseModule]);
  expect(rows[0]).toMatchObject({width:490, length:400, thick:19});
});

describe('wardrobeInternalsToCutlist', () => {
  it('emits a row for an internal attached to an existing module', () => {
    const wi: WardrobeInternal = {
      id: 'wi1',
      moduleId: 'm1',
      kind: 'mirror',
      anchor: 'shutter',
      u: 0,
      v: 0,
      width: 400,
      height: 1800,
    };
    const rows = wardrobeInternalsToCutlist([wi], [baseModule]);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.material).toBe('mirror-4mm');
    expect(rows[0]?.info).toContain('wardrobe-internal:wi1');
  });

  it('skips internals whose host module is not in the module list', () => {
    const wi: WardrobeInternal = {
      id: 'wi1',
      moduleId: 'missing',
      kind: 'mirror',
      anchor: 'shutter',
      u: 0,
      v: 0,
      width: 400,
      height: 1800,
    };
    expect(wardrobeInternalsToCutlist([wi], [baseModule])).toHaveLength(0);
  });

  it('emits rod hardware row for hanger-rod', () => {
    const wi: WardrobeInternal = {
      id: 'wr1',
      moduleId: 'm1',
      kind: 'hanger-rod',
      anchor: 'shutter',
      u: 0,
      v: 0,
      width: 520,
      height: 25,
      rodDiameterMm: 25,
      rodHeightFromBottomMm: 1600,
    };
    const rows = wardrobeInternalsToCutlist([wi], [baseModule]);
    expect(rows[0]?.panel).toContain('Hanger rod');
    expect(rows[0]?.width).toBe(520);
  });

  it('emits strip + driver rows for led-strip when driver SKU set', () => {
    const wi: WardrobeInternal = {
      id: 'led1',
      moduleId: 'm1',
      kind: 'led-strip',
      anchor: 'shutter',
      u: 0,
      v: 0,
      width: 800,
      height: 12,
      ledKelvin: 3000,
      ledLumensPerM: 900,
      ledDriverSku: 'DRV-24V-60W',
    };
    const rows = wardrobeInternalsToCutlist([wi], [baseModule]);
    expect(rows.length).toBeGreaterThanOrEqual(2);
    expect(rows.some((r) => r.panel.includes('LED strip'))).toBe(true);
    expect(rows.some((r) => r.info.includes('DRV-24V-60W'))).toBe(true);
  });

  it('sweepSolidToCutlistRow emits contoured panel from plan path', () => {
    const sweep: SweepSolid = {
      id: 'sw1',
      profileId: 'rectangle',
      path: [
        { x: 0, y: 0 },
        { x: 400, y: 0 },
        { x: 400, y: 600 },
        { x: 0, y: 600 },
      ],
      closedPath: true,
      profileSizeMm: 18,
      materialId: 'Walnut Veneer',
    };
    const row = sweepSolidToCutlistRow(sweep);
    expect(row?.footprint).toBe('contour');
    expect(row?.shape?.kind).toBe('contour');
    const rows = generateCutlist([], undefined, [sweep]);
    expect(rows.some((r) => r.material === 'Walnut Veneer')).toBe(true);
  });
});

describe('wardrobe internals K3 kinds', () => {
  it('emits shelf / drawer / divisional-shutter rows', () => {
    const kinds = ['shelf', 'drawer', 'divisional-shutter'] as const;
    for (const kind of kinds) {
      const wi: WardrobeInternal = {
        id: `wi-${kind}`,
        moduleId: 'm1',
        kind,
        anchor: 'shutter',
        u: 0,
        v: 0,
        width: 500,
        height: kind === 'shelf' ? 18 : 180,
      };
      const rows = wardrobeInternalsToCutlist([wi], [baseModule]);
      expect(rows).toHaveLength(1);
      expect(rows[0]?.info).toContain(`wardrobe-internal:wi-${kind}`);
    }
  });
});

describe('shutterSystemsToCutlist', () => {
  it('emits sliding track row from leaf SKU', () => {
    const rooms: Space[] = [
      {
        id: 'r1',
        name: 'Kitchen',
        walls: [],
        modules: [baseModule],
        moduleStyles: [
          {
            moduleId: 'm1',
            doorStyle: 'slab',
            leaves: [{ hingeSide: 'left', shutterSystemSku: 'SYS-SLIDING' }],
          },
        ],
      },
    ];
    const rows = shutterSystemsToCutlist(rooms);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.panel).toMatch(/Sliding/);
    expect(rows[0]?.material).toBe('SYS-SLIDING');
  });

  it('generateCutlistFromState merges shutter rows', () => {
    const state: DesignState = {
      designName: 'k2',
      rooms: [
        {
          id: 'r1',
          name: 'Kitchen',
          walls: [],
          modules: [baseModule],
          moduleStyles: [
            {
              moduleId: 'm1',
              doorStyle: 'slab',
              leaves: [{ hingeSide: 'auto', shutterSystemSku: 'SYS-HINGED' }],
            },
          ],
        },
      ],
    };
    const rows = generateCutlistFromState(state);
    expect(rows.some((r) => r.info?.includes('shutter-system'))).toBe(true);
  });
});
