import { describe, expect, it } from 'vitest';
import { formatSheetDimLabel, sheetDimLengthMm, extendSheetDimension, trimSheetDimension } from './sheetDimension';

describe('sheetDimension', () => {
  it('computes Euclidean length in sheet mm', () => {
    expect(sheetDimLengthMm(0, 0, 300, 400)).toBe(500);
  });

  it('formats sub-metre and metre labels', () => {
    expect(formatSheetDimLabel(450)).toBe('450 mm');
    expect(formatSheetDimLabel(1500)).toBe('1.50 m');
  });

  it('extend and trim sheet dimensions (rev 16 P1)', () => {
    const sym = { x: 0, y: 0, endX: 300, endY: 0, labelMm: 300 };
    const extended = extendSheetDimension(sym, 100);
    expect(extended.labelMm).toBe(400);
    const trimmed = trimSheetDimension(sym, 200);
    expect(trimmed.labelMm).toBe(200);
  });
});
