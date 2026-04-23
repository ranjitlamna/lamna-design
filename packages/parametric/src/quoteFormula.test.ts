import { describe, it, expect } from 'vitest';
import {
  evaluateQuoteFormula,
  deriveFormulaMetrics,
  QuoteFormulaError,
} from './quoteFormula.js';
import type { CutlistRow } from '@lamna/types';

const row = (mat: string, w: number, l: number, copies = 1): CutlistRow => ({
  panel: 'p',
  copies,
  thick: 18,
  width: w,
  length: l,
  material: mat,
  f: '',
  b: '',
  l: '',
  r: '',
  info: '',
});

describe('quote formula DSL v3', () => {
  it('evaluates arithmetic', () => {
    const m = deriveFormulaMetrics([], 0);
    expect(evaluateQuoteFormula('2 + 3 * 4', m)).toBe(14);
    expect(evaluateQuoteFormula('(2 + 3) * 4', m)).toBe(20);
    expect(evaluateQuoteFormula('-5 + 10', m)).toBe(5);
  });

  it('reads metric paths', () => {
    const rows = [row('mdf-18', 1000, 2000, 2), row('plywood', 600, 600)];
    const m = deriveFormulaMetrics(rows, 12345);
    expect(evaluateQuoteFormula('metric.subtotal', m)).toBe(12345);
    expect(evaluateQuoteFormula('metric.totalAreaSqm', m)).toBeCloseTo(4 + 0.36, 6);
    expect(evaluateQuoteFormula("metric.materialAreaSqm['mdf-18']", m)).toBeCloseTo(4, 6);
  });

  it('throws on bad input', () => {
    const m = deriveFormulaMetrics([], 0);
    expect(() => evaluateQuoteFormula('1 + ', m)).toThrow(QuoteFormulaError);
    expect(() => evaluateQuoteFormula('foo.bar', m)).toThrow(QuoteFormulaError);
  });

  it('returns 0 for missing dictionary keys instead of throwing', () => {
    const m = deriveFormulaMetrics([row('mdf-18', 1000, 1000)], 0);
    expect(evaluateQuoteFormula("metric.materialAreaSqm['plywood']", m)).toBe(0);
  });
});
