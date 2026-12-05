import { describe, expect, it } from 'vitest';
import { edgeBandStockSurface, stockSurface } from './materialAppearance.js';

describe('catalogue panel sheen', () => {
  const highGloss = stockSurface('Custom finish', 'gloss');
  it('resolves the Levin SF stock without borrowing its sheen for other press variants', () => {
    const suede = stockSurface('Custom finish', 'suede-hpl');
    expect(stockSurface('Levin 586 SF', undefined, 415)).toEqual(suede);
    expect(stockSurface('Levin 1538 SF Original Walnut', undefined, 12)).toEqual(suede);
    expect(stockSurface('Levin 586 (CRT) SPG', undefined, 323)).toEqual({ roughness: .45, metalness: 0 });
    expect(stockSurface('Levin 586 SF', 'gloss', 415)).toEqual(highGloss);
    expect(stockSurface('Levin 586 SF')).toBeUndefined();
    expect(stockSurface('Other 586 SF', undefined, 415)?.surfaceRelief).toBeUndefined();
  });
  it('uses the Merino SF surface only for catalogue stock with that suffix', () => {
    const suede = stockSurface('', 'suede-hpl');
    expect(stockSurface('MERINO 14540 SF', undefined, 3)).toEqual(suede);
    expect(stockSurface('Merino 14540 SF Persian Vertical Walnut', undefined, 3)).toEqual(suede);
    expect(stockSurface('Merino 14540 VNR', undefined, 3)?.surfaceRelief).toBeUndefined();
    expect(stockSurface('Merino 14540 SFX', undefined, 3)?.surfaceRelief).toBeUndefined();
    expect(stockSurface('Merino 14540 SF')).toBeUndefined();
    expect(stockSurface('Merino 14540 SF', 'gloss', 3)).toEqual(highGloss);
    expect(edgeBandStockSurface('Merino 14540 SF', 3)).toEqual(suede);
  });
  it.each(['FINETOUCH 796 HGL', 'Fine Touch HGL 103', 'Fine-Touch 708 HGL'])(
    'uses the high-gloss class for %s without a face override', name => {
      expect(stockSurface(name, undefined, 641)).toEqual(highGloss);
    });
  it('keeps designer overrides, suede, unregistered names and other brands independent', () => {
    expect(stockSurface('FINETOUCH 796 HGL', 'matte', 641)).toEqual({ roughness: .76, metalness: 0 });
    expect(stockSurface('FINETOUCH 796 SF', undefined, 12)?.surfaceRelief).toBe('hpl-suede');
    expect(stockSurface('FINETOUCH 796 HGL')).toBeUndefined();
    for (const name of ['Other Brand 796 HGL', 'FINETOUCH 796 HGLX', 'A plain finish']) {
      expect(stockSurface(name, undefined, 12)).toEqual({ roughness: .45, metalness: 0 });
    }
  });
  it('inherits an identified supplier tape finish only when no edge sheen is authored', () => {
    expect(edgeBandStockSurface('Fine Touch 701 SF', 150)).toEqual(stockSurface('', 'suede-hpl'));
    expect(edgeBandStockSurface('Fine Touch 796 HGL', 641)).toEqual(highGloss);
    expect(edgeBandStockSurface('Fine Touch 701 SF', 150, 'satin')).toEqual(stockSurface('', 'satin'));
    expect(edgeBandStockSurface('Unclassified oak', 150)).toBeUndefined();
  });
});
