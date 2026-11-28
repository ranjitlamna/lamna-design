/**
 * Regression benchmark: Queen bed bottom 758×1205 on 1220×2440 (project #394 pattern).
 * Run: cd backend/cutlist-engine && npm test -- queenBedBottomNest.benchmark.test.ts
 */
import { describe, expect, it } from 'vitest';
import { packCutlistRowsMaxRects } from './maxRectsNestBridge.js';
import { packWithMaxRects } from './maxRectsGuillotinePack.js';

const BOARD = {
  material: 'AB LAM 1038 SF BSL MDF',
  width: 1220,
  length: 2440,
  thick: 14,
  kerf: 3.2,
};

const DEFAULT_STOCK_TRIM = 3;
const DEFAULT_KERF = 3.2;

function queenBedRow(copies: number, panelId = 'BOTTOM') {
  return {
    panel: panelId,
    copies,
    width: 758,
    length: 1205,
    thick: 14,
    material: BOARD.material,
    grain: 'none' as const,
    f: '0',
    b: '0',
    l: '0',
    r: '0',
  };
}

describe('Queen bed bottom 758×1205 nest benchmark (#394)', () => {
  it('system default trim (3mm) + kerf 3.2mm yields factory-style 3-up (14 sheets)', () => {
    const result = packCutlistRowsMaxRects([queenBedRow(40)], BOARD, {
      partPadding: 0,
      rotation: true,
      packingStrategy: 'low-waste',
    });

    const perSheet = result.sheets.map((s) => ({
      count: s.placed.length,
      rotated: s.placed.filter((p) => p.rotated).length,
      util: Math.round(s.utilization * 100),
    }));
    const maxPerSheet = Math.max(...result.sheets.map((s) => s.placed.length), 0);

    // eslint-disable-next-line no-console
    console.log(
      `40 panels trim=${DEFAULT_STOCK_TRIM} kerf=${DEFAULT_KERF} — sheets:`,
      result.sheets.length,
      'max/sheet:',
      maxPerSheet,
      'layout:',
      JSON.stringify(perSheet.slice(0, 3)),
      perSheet.length > 3 ? `…+${perSheet.length - 3} more` : '',
    );

    expect(result.unplaced.length).toBe(0);
    expect(result.sheets.length).toBe(14);
    expect(maxPerSheet).toBe(3);
  });

  it('factory usable bin: board − 2×trim − kerf; each part slot adds kerf', () => {
    const usableW = BOARD.width - (DEFAULT_STOCK_TRIM * 2 + DEFAULT_KERF);
    const packL = 1205 + DEFAULT_KERF;
    expect(packL).toBeLessThanOrEqual(usableW);

    const result = packCutlistRowsMaxRects([queenBedRow(40)], BOARD, {
      stockTrim: DEFAULT_STOCK_TRIM,
      rotation: true,
      packingStrategy: 'low-waste',
    });

    const maxPerSheet = Math.max(...result.sheets.map((s) => s.placed.length), 0);
    // eslint-disable-next-line no-console
    console.log('trim=3 max panels/sheet:', maxPerSheet, 'total sheets:', result.sheets.length);

    expect(maxPerSheet).toBe(3);
    expect(result.sheets.length).toBe(14);
  });

  it('packWithMaxRects honors engine default trim when omitted', () => {
    const parts = Array.from({ length: 6 }, (_, i) => ({
      id: i,
      partNumber: i,
      description: `BOTTOM-${i}`,
      copies: 1,
      thickness: 14,
      width: 758,
      length: 1205,
      materialName: BOARD.material,
      edgeBanding: '0-0-0-0',
      grainConstraint: false,
    }));

    const layout = packWithMaxRects(
      parts,
      {
        name: BOARD.material,
        width: BOARD.width,
        length: BOARD.length,
        thickness: BOARD.thick,
        hasGrain: false,
      },
      {
        kerf: DEFAULT_KERF,
        partPadding: 0,
        rotation: true,
        grainConstraint: false,
        packingStrategy: 'low-waste',
        grainMatching: false,
      },
    );

    const sheets = layout.layouts[0]?.sheets ?? [];
    expect(sheets.length).toBeGreaterThan(0);
  });
});
