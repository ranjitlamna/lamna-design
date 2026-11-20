import { describe, expect, it } from 'vitest';
import type { CutlistRow } from '@lamna/types';
import { reconcileQuoteVsBoq } from './quoteBoqReconcile.js';

function row(material: string, width: number, length: number, copies = 1): CutlistRow {
  return {
    panel: 'P',
    copies,
    thick: 18,
    width,
    length,
    material,
    f: '0',
    b: '0',
    l: '0',
    r: '0',
    info: '',
  };
}

describe('reconcileQuoteVsBoq (C3)', () => {
  it('matches quote material area to cutlist area within 2%', () => {
    // 600×560 mm × 2 copies = 0.672 m²
    const cutlist = [row('White Laminate', 600, 560, 2)];
    const report = reconcileQuoteVsBoq([{ material: 'White Laminate', areaSqm: 0.672 }], cutlist);
    expect(report.withinTolerance).toBe(true);
    expect(report.rows).toHaveLength(1);
    expect(report.rows[0]!.deltaSqm).toBeCloseTo(0, 4);
  });

  it('flags missing quote line and known extras', () => {
    const cutlist = [row('Walnut Veneer', 1000, 1000, 1)];
    const report = reconcileQuoteVsBoq([], cutlist, [{ label: 'Install', amount: 1500 }]);
    expect(report.withinTolerance).toBe(false);
    expect(report.missingOnQuote).toContain('Walnut Veneer');
    expect(report.extras).toEqual([{ label: 'Install', amount: 1500 }]);
  });
});
