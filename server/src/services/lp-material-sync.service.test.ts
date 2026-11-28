import { describe, expect, it } from 'vitest';
import {
  buildMaterialIndex,
  formatDesignMaterialName,
  parseDesignMaterialName,
  plusBoardSizeToken,
  plusHasGrain,
  resolveLpMaterial,
  toPlusWoodType,
} from './lp-material-sync.service.js';

describe('lp-material-sync', () => {
  it('formatDesignMaterialName builds composite catalog string', () => {
    expect(
      formatDesignMaterialName({
        laminateName: 'Walnut Veneer',
        innerLaminateName: 'White',
        woodType: 'BWP',
        thicknessMm: 18,
      })
    ).toBe('Walnut Veneer / White BWP 18');
  });

  it('parseDesignMaterialName round-trips structured composites', () => {
    const raw = 'Walnut Veneer / White BWP 18';
    const parsed = parseDesignMaterialName(raw);
    expect(parsed.laminateName).toBe('Walnut Veneer');
    expect(parsed.woodType).toBe('BWP');
    expect(parsed.thicknessMm).toBe(18);
    expect(formatDesignMaterialName(parsed)).toContain('Walnut Veneer');
    expect(formatDesignMaterialName(parsed)).toContain('BWP 18');
  });

  it('preserves multiword inside laminate codes and distinguishes a supplier code from a gauge', () => {
    expect(parseDesignMaterialName('Oak / MERINO 14540 SF BWR 17.5 mm')).toEqual({
      laminateName: 'Oak', innerLaminateName: 'MERINO 14540 SF', woodType: 'BWR', thicknessMm: 17.5,
    });
    expect(parseDesignMaterialName('Oak / MERINO 14540', 8)).toEqual({
      laminateName: 'Oak', innerLaminateName: 'MERINO 14540', woodType: 'BWP', thicknessMm: 8,
    });
  });

  it('resolves the selected inside face when the exterior, core and sheet size coincide', () => {
    const boards = ['MERINO 14540 SF', 'MERINO 2109 SF'].map((inner, i) => ({
      id: i + 1, name: `Oak / ${inner} BWR`, finishName: `Oak / ${inner}`,
      woodType: 'BWR', boardSize: '1220X2440', thickness: 18,
    }));
    const index = buildMaterialIndex(boards);
    expect(resolveLpMaterial(index, 'Oak / MERINO 2109 SF', 18, 'BWR')?.id).toBe(2);
    expect(resolveLpMaterial(index, 'Oak', 18, 'BWR')).toBeUndefined();
  });

  it('retains same-name stock at different gauges and refuses two matches at the same gauge', () => {
    const stock = new Map([['walnut\u00001', {id:1, thickness:8, boardSize:'1220X2440'}], ['walnut\u00002', {id:2, thickness:18, boardSize:'1220X2440'}]]);
    expect(resolveLpMaterial(stock,'walnut',8)?.id).toBe(1);
    expect(resolveLpMaterial(stock,'walnut',18)?.id).toBe(2);
    stock.set('walnut\u00003',{id:3, thickness:18, boardSize:'1220X2440'});
    expect(resolveLpMaterial(stock,'walnut',18)).toBeUndefined();
  });

  it('does not bind a catalog row that has no board size', () => {
    const bare = { id: 2, name: 'MDF 18', thickness: 18, boardSize: null };
    const sheet = { id: 3, name: 'MDF 18', thickness: 18, boardSize: '1220X2440' };
    expect(resolveLpMaterial(new Map([['mdf 18', bare]]), 'MDF 18', 18)).toBeUndefined();
    expect(resolveLpMaterial(new Map([['mdf 18', sheet]]), 'MDF 18', 18)).toEqual(sheet);
  });

  it('does not bind 8 mm and 18 mm rows to one thickness-less catalog row', () => {
    const mat = { id: 1, name: 'MDF', thickness: null };
    const index = new Map([['mdf', mat]]);
    expect(resolveLpMaterial(index, 'MDF', 18)).toBeUndefined();
    expect(resolveLpMaterial(index, 'MDF', 8)).toBeUndefined();
    expect(resolveLpMaterial(index, 'MDF')).toEqual(mat);
  });

  it('maps Design mdf-18 onto Plus mdf-18 MDF', () => {
    const mat = { id: 160, name: 'mdf-18 MDF' };
    expect(resolveLpMaterial(new Map([['mdf-18 mdf', mat]]), 'mdf-18')).toEqual(mat);
  });

  it('sends one catalog sheet as width X length and refuses a mixed list', () => {
    expect(plusBoardSizeToken(JSON.stringify([{ length: 2440, width: 1220 }]))).toBe('1220X2440');
    expect(plusBoardSizeToken(JSON.stringify([{ length: 2440, width: 1220 }, { length: 3660, width: 1830 }]))).toBe(
      null
    );
    expect(plusBoardSizeToken(null)).toBeNull();
  });

  it('lets an explicit grain direction beat the material name', () => {
    expect(plusHasGrain('Walnut Veneer', 'none')).toBe('no');
    expect(plusHasGrain('White Laminate', 'length')).toBe('yes');
    expect(plusHasGrain('Walnut Veneer', null)).toBe('yes');
    expect(plusHasGrain('White Laminate', null)).toBe('no');
  });

  it('reads BWR from BWR Ply and maps Design PLY to Plus BWR', () => {
    expect(parseDesignMaterialName('BWR Ply').woodType).toBe('BWR');
    expect(toPlusWoodType('PLY')).toBe('BWR');
    expect(toPlusWoodType('PB')).toBe('BOARD');
    expect(toPlusWoodType('BWP')).toBe('BWP');
  });
});

it('requires an exact face or composite name even when gauge and core agree', () => {
  const stock = { id: 5, finishName: 'Smoked Walnut', woodType: 'BWR', thickness: 18 };
  const index = new Map([['smoked walnut / ivory bwr', stock]]);
  expect(resolveLpMaterial(index, 'Smoked', 18, 'BWR')).toBeUndefined();
  expect(resolveLpMaterial(index, 'Smoked Walnut Dark', 18, 'BWR')).toBeUndefined();
  expect(resolveLpMaterial(index, 'Smoked Walnut', 18, 'BWR')).toEqual(stock);
  expect(resolveLpMaterial(index, 'Smoked Walnut / Ivory BWR 18', 18, 'BWR')).toEqual(stock);
});
