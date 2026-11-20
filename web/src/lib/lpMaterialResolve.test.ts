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

  it('returns undefined when nothing is close', () => {
    expect(resolveLpMaterial(new Map([['walnut bwp', { id: 2 }]]), 'mdf-18')).toBeUndefined();
  });
});
