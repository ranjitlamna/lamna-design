import { describe, expect, it } from 'vitest';
import { classifyMaterialRate, formatMaterialRate } from './materialRate';

describe('classifyMaterialRate', () => {
  it('keeps an approved zero distinct from a missing Plus rate', () => {
    expect(classifyMaterialRate(0)).toEqual({ status: 'zero', rate: 0 });
    expect(formatMaterialRate('zero', 0)).toBe('0.00 approved');
    expect(classifyMaterialRate(undefined)).toEqual({ status: 'missing', rate: null });
    expect(formatMaterialRate('missing', null)).toBe('Missing');
    expect(classifyMaterialRate(null, 450)).toEqual({ status: 'fallback', rate: 450 });
    expect(classifyMaterialRate(820)).toEqual({ status: 'priced', rate: 820 });
  });
});
