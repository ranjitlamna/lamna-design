import { describe, expect, it } from 'vitest';
import type { CutlistRow } from '@lamna/types';
import {
  FALLBACK_BOARD_SIZE,
  applySheetSchedule,
  matchesProjectSheet,
  resolveRowStock,
  unresolvedStockDescription,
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
  it('identifies the core and catalogue record when a project sheet is missing', () => {
    expect(unresolvedStockDescription({
      ...row('Oak'), stockCore: 'BWR',
      finishCatalogue: { manufacturer: 'Stylam', code: '7404 SD', laminateMasterId: 147 },
    })).toBe('Stylam 7404 SD (18 mm · BWR · finish #147: select matching Plus stock)');
  });
  it('requires the selected laminate master when two finishes share a printed code', () => {
    const requested = { ...row('Oak'), finishCatalogue: { manufacturer: 'Stylam', code: '7404 SD', laminateMasterId: 11 } };
    const stock = { finishBrand: 'Stylam', finishCode: '7404 SD', thickness: 18, boardSize: '1220X2440', laminateMasterId: 11 };
    const duplicate = { ...stock, laminateMasterId: 12 };
    expect(resolveRowStock(new Map([['other', duplicate], ['exact', stock]]), requested, 2, () => undefined)).toBe(stock);
    expect(resolveRowStock(new Map([['other', duplicate]]), requested, 2, () => undefined)).toBeUndefined();
  });

  it('requires exact core and both laminate records for a layered panel', () => {
    const requested = { ...row('Oak'), panelMaterials: { core: 'MR plywood', outer: { id: 11, name: 'Oak' },
      inner: { id: 12, name: 'White' }, edgeBandCode: 'IN' } };
    const stock = { woodType: 'COMM', laminateMasterId: 11, innerLaminateMasterId: 12, thickness: 18, boardSize: '1220X2440' };
    const wrongCore = { ...stock, woodType: 'BWP' };
    const wrongOuter = { ...stock, laminateMasterId: 21 };
    const wrongInner = { ...stock, innerLaminateMasterId: 22 };
    const guess = () => stock;
    const choices = new Map([['core', wrongCore], ['outer', wrongOuter], ['inner', wrongInner]]);
    expect(resolveRowStock(choices, requested, 2, guess)).toBeUndefined();
    choices.set('exact', stock);
    expect(resolveRowStock(choices, requested, 2, guess)).toBe(stock);
    choices.set('duplicate', { ...stock });
    expect(resolveRowStock(choices, requested, 2, guess)).toBeUndefined();
  });

  it('matches Stylam Woodgrains prefix spacing while preserving the series and surface', () => {
    const requested = { ...row('Meribo Oak'), finishCatalogue: { manufacturer: 'Stylam', code: 'H 2803' } };
    const stock = { finishBrand: 'Stylam', finishCode: 'H2803', thickness: 18, boardSize: '1300X3050' };
    expect(resolveRowStock(new Map([['stock', stock]]), requested, 2, () => undefined)).toBe(stock);
    for (const finishCode of ['2803', 'H2803 SF']) {
      expect(resolveRowStock(new Map([['stock', { ...stock, finishCode }]]), requested, 2, () => undefined)).toBeUndefined();
    }
  });

  const sheet = { projectId: 2, materialId: 9, catalogueName: 'Oak / Ash BWR', finish: 'Oak', core: 'BWR' as const,
    thick: 18, width: 1525, length: 3050, hasGrain: false };
  const live = { id: 9, name: sheet.catalogueName, finishName: 'Oak', woodType: 'BWR', thickness: 18, boardSize: '1525X3050', hasGrain: false };

  it('preserves the specified size across catalogue previews and only applies it to matching panels', () => {
    const coreRows = [18, 8].map(thick => ({ ...row('Oak / BWR', thick), stockCore: sheet.core, finishMaterial: ' OAK ' }));
    const pinned = applySheetSchedule(coreRows, [sheet]);
    expect(pinned.map(r => r.stockSelection)).toEqual([sheet, undefined]);
    expect(boardSpecsFromCatalog(pinned)[0]).toMatchObject({ length: 3050, width: 1525 });
    expect(stockSheetsFromCatalog(pinned)[0]).toMatchObject({ length: 3050, width: 1525 });
    expect(applySheetSchedule([{ ...pinned[0]!, thick: 12 }], [sheet])[0]!.stockSelection).toBeUndefined();
  });

  it('rejects removal, relinking and changes to the composite faces, dimensions, core, gauge or grain', () => {
    expect(matchesProjectSheet(live, sheet, 2)).toBe(true);
    expect(matchesProjectSheet(live, sheet, 3)).toBe(false);
    for (const changed of [{ name: 'Oak / Birch BWR' }, { id: 8 }, { boardSize: '3050X1525' },
      { woodType: 'MDF' }, { thickness: 8 }, { hasGrain: true }, { hasGrain: undefined }]) {
      expect(matchesProjectSheet({ ...live, ...changed }, sheet, 2)).toBe(false);
    }
    const pinned = { ...row('Oak'), stockCore: sheet.core, stockSelection: sheet };
    expect(resolveRowStock(new Map(), pinned, 2, () => live)).toBeUndefined();
    expect(resolveRowStock(new Map([['oak', live]]), { ...pinned, thick: 8 }, 2, () => live)).toBeUndefined();
  });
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
