import { describe, expect, it } from 'vitest';
import type { CutlistRow } from '@lamna/types';
import { cutlistRowsToLpPanels } from './lp-panel-mapper.service.js';

const mat = { id: 9, name: 'White Laminate', thickness: 18, edgeBandingMasterId: 3 };

const row: CutlistRow = {
  panel: 'Left Panel',
  copies: 1,
  qty: 2,
  thick: 18,
  width: 580,
  length: 720,
  material: 'White Laminate',
  f: 'C1*0.8*22',
  b: '0',
  l: '0',
  r: '0',
  info: 'bore F x=32 y=37 d=5 z=12.5; system32 F y=37 d=5 z=13',
};

describe('cutlistRowsToLpPanels', () => {
  it('requires an explicit matching Plus core when two boards share the facing and gauge', () => {
    const mdf={...mat,woodType:'MDF'}, bwr={...mat,id:10,woodType:'BWR'};
    const index=new Map([['white laminate mdf',mdf],['white laminate bwr',bwr]]);
    const bwrRow={...row,stockCore:'BWR' as const};
    expect(cutlistRowsToLpPanels([bwrRow],index)[0]!.panel.material_id).toBe(10);
    index.delete('white laminate bwr');
    const missing=new Set<string>();
    expect(cutlistRowsToLpPanels([bwrRow],index,{missing})).toEqual([]);
    expect([...missing]).toEqual(['White Laminate / BWR']);
    expect(cutlistRowsToLpPanels([bwrRow],new Map([['white laminate bwr',mat]]))).toEqual([]);
  });
  it('sends structured machining + Design provenance', () => {
    const panels = cutlistRowsToLpPanels([row], new Map([['white laminate', mat]]), {
      provenance: {
        designId: 'd1',
        moduleId: 'm1',
        revision: 4,
        importGroupId: 'lamna-design:d1:m1',
        hardware: [{ sku: 'HNG-35', qty: 2, panel: 'Left Panel' }],
      },
    });
    expect(panels).toHaveLength(1);
    const p = panels[0]!;
    expect(p.num_copies).toBe(2);
    expect(p.importGroupId).toBe('lamna-design:d1:m1');
    expect(p.importIntent).toMatchObject({
      source: 'lamna-design',
      designId: 'd1',
      moduleId: 'm1',
      revision: 4,
      panelKey: 'Left Panel',
    });
    expect(p.importIntent?.hardware).toEqual([{ sku: 'HNG-35', qty: 2, panel: 'Left Panel' }]);
    expect(p.machining).toMatchObject({
      panel: 'Left Panel',
      width: 580,
      length: 720,
      thickness: 18,
    });
    expect(p.machining?.ops?.some((op) => op.type === 'hole')).toBe(true);
    expect(p.machining_status).toBe('ready');
  });

  it('maps Design mdf-18 onto a Plus mdf-18 MDF catalog row', () => {
    const mdf = { id: 160, name: 'mdf-18 MDF', thickness: 18, edgeBandingMasterId: null };
    const panels = cutlistRowsToLpPanels(
      [{ ...row, material: 'mdf-18', info: '', f: '0', b: '0', l: '0', r: '0' }],
      new Map([['mdf-18 mdf', mdf]])
    );
    expect(panels).toHaveLength(1);
    expect(panels[0]?.panel.material_id).toBe(160);
  });

  it('holds the batch when an edge code has no master', () => {
    const bare = { ...mat, edgeBandingMasterId: null };
    const missing = new Set<string>();
    const panels = cutlistRowsToLpPanels([row], new Map([['white laminate', bare]]), { missing });
    expect(panels).toEqual([]);
    expect([...missing]).toContain('edge C1*0.8*22');
  });

  it('omits machining when info has no ops', () => {
    const panels = cutlistRowsToLpPanels(
      [{ ...row, info: 'jaali:3 cutouts' }],
      new Map([['white laminate', mat]])
    );
    expect(panels[0]?.machining).toBeUndefined();
  });
});

it('requires a unique exact catalogue match instead of substituting the same board name', () => {
  const exact = { ...mat, id: 12, finishBrand: 'Stylam', finishCode: '2437', boardSize: '1220X2440' };
  const spec = { ...row, finishCatalogue: { manufacturer: 'Stylam', code: '2437' } };
  expect(cutlistRowsToLpPanels([spec], new Map([['white laminate', mat]]))).toEqual([]);
  expect(cutlistRowsToLpPanels([spec], new Map([['arbitrary display name', exact]]))[0]?.panel.material_id).toBe(12);
  expect(cutlistRowsToLpPanels([spec], new Map([['a', exact], ['b', { ...exact, id: 13 }]]))).toEqual([]);
});

it('accepts the published Fine Touch code order without dropping the finish suffix', () => {
  const exact = { ...mat, id: 14, finishBrand: 'Fine Touch', finishCode: '712 HW', boardSize: '1220X2440' };
  const spec = { ...row, finishCatalogue: { manufacturer: 'Fine Touch', code: 'HW 712' } };
  expect(cutlistRowsToLpPanels([spec], new Map([['athena', exact]]))[0]?.panel.material_id).toBe(14);
  expect(cutlistRowsToLpPanels([spec], new Map([['athena', { ...exact, finishCode: '712 SF' }]]))).toEqual([]);
});
