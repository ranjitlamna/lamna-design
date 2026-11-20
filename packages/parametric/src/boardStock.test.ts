import { describe, expect, it } from 'vitest';
import type { CutlistRow } from '@lamna/types';
import {
  FALLBACK_BOARD_SIZE,
  boardSpecsFromCatalog,
  estimateSheetCount,
  stockSheetsFromCatalog,
} from './boardStock.js';

const row = (material: string, thick = 18): CutlistRow => ({
  panel: 'Side-L',
  length: 720,
  width: 560,
  thick,
  copies: 2,
  material,
  f: '1',
  b: '0',
  l: '1',
  r: '0',
  info: '',
});

describe('boardSpecsFromCatalog (E1)', () => {
  it('falls back to 1220×2440 when catalog has no sizes', () => {
    const specs = boardSpecsFromCatalog([row('MDF'), row('MDF', 18), row('Ply', 25)]);
    expect(specs).toHaveLength(2);
    expect(specs.map((s) => `${s.material}|${s.thick}|${s.length}x${s.width}`).sort()).toEqual([
      'MDF|18|2440x1220',
      'Ply|25|2440x1220',
    ]);
    expect(specs[0]!.kerf).toBe(FALLBACK_BOARD_SIZE.kerf);
  });

  it('emits one BoardSpec per declared size, largest first (Plus find uses first)', () => {
    const specs = boardSpecsFromCatalog([row('White Laminate')], [
      {
        name: 'White Laminate',
        boardSizes: [
          { length: 2440, width: 1220, qty: 4 },
          { length: 2100, width: 900, qty: 2 },
        ],
      },
    ]);
    expect(specs).toHaveLength(2);
    expect(specs[0]).toMatchObject({ material: 'White Laminate', length: 2440, width: 1220 });
    expect(specs[1]).toMatchObject({ length: 2100, width: 900 });
  });

  it('stock preview keeps qty; estimateSheetCount uses board area', () => {
    const stock = stockSheetsFromCatalog([row('White Laminate')], [
      { name: 'White Laminate', boardSizes: [{ length: 2440, width: 1220, qty: 4 }] },
    ]);
    expect(stock[0]?.qty).toBe(4);
    const panelArea = 720 * 560 * 2;
    expect(estimateSheetCount(panelArea, { length: 2440, width: 1220 })).toBe(1);
  });
});
