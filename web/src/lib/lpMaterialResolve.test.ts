import { describe, expect, it } from 'vitest';
import { resolveLpMaterial } from './lpMaterialResolve';

describe('resolveLpMaterial', () => {
  it('maps Design mdf-18 onto Plus mdf-18 MDF', () => {
    const mat = { id: 160, name: 'mdf-18 MDF' };
    const index = new Map([['mdf-18 mdf', mat]]);
    expect(resolveLpMaterial(index, 'mdf-18')).toEqual(mat);
  });

  it('keeps an exact Plus display name', () => {
    const mat = { id: 1, name: 'ALIMO 8080 SF / BSL COMM' };
    const index = new Map([['alimo 8080 sf / bsl comm', mat]]);
    expect(resolveLpMaterial(index, 'ALIMO 8080 SF / BSL COMM')).toEqual(mat);
  });

  it('does not bind a catalog row that reports no board size', () => {
    const mat = { id: 1, name: 'MDF', thickness: 18, boardSize: null as string | null };
    expect(resolveLpMaterial(new Map([['mdf', mat]]), 'MDF', 18)).toBeUndefined();
    expect(resolveLpMaterial(new Map([['mdf', { ...mat, boardSize: '1220X2440' }]]), 'MDF', 18)?.id).toBe(1);
  });

  it('does not bind a thickness onto a catalog row that has none', () => {
    const mat = { id: 1, name: 'MDF', thickness: null as number | null };
    expect(resolveLpMaterial(new Map([['mdf', mat]]), 'MDF', 18)).toBeUndefined();
    expect(resolveLpMaterial(new Map([['mdf', mat]]), 'MDF')).toEqual(mat);
  });

  it('returns undefined when nothing is close', () => {
    expect(resolveLpMaterial(new Map([['walnut bwp', { id: 2 }]]), 'mdf-18')).toBeUndefined();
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

it('waits for the confirmed matching substrate during live sync', () => {
  const wrong={id:1,thickness:18,woodType:'MDF'},right={...wrong,id:2,woodType:'BWR'};
  const index=new Map([['walnut mdf',wrong],['walnut bwr',right]]);
  expect(resolveLpMaterial(index,'Walnut',18,'BWR')).toEqual(right);
  index.delete('walnut bwr');
  expect(resolveLpMaterial(index,'Walnut',18,'BWR')).toBeUndefined();
});
