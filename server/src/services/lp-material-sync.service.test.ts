import { describe, expect, it } from 'vitest';
import {
  formatDesignMaterialName,
  parseDesignMaterialName,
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
});
