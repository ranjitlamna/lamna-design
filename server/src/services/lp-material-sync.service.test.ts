import { describe, expect, it } from 'vitest';
import {
  formatDesignMaterialName,
  parseDesignMaterialName,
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

  it('maps Design mdf-18 onto Plus mdf-18 MDF', () => {
    const mat = { id: 160, name: 'mdf-18 MDF' };
    expect(resolveLpMaterial(new Map([['mdf-18 mdf', mat]]), 'mdf-18')).toEqual(mat);
  });

  it('reads BWR from BWR Ply and maps Design PLY to Plus BWR', () => {
    expect(parseDesignMaterialName('BWR Ply').woodType).toBe('BWR');
    expect(toPlusWoodType('PLY')).toBe('BWR');
    expect(toPlusWoodType('PB')).toBe('BOARD');
    expect(toPlusWoodType('BWP')).toBe('BWP');
  });
});
