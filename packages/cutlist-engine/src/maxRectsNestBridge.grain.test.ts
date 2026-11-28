import { describe, expect, it } from 'vitest';
import { packCutlistRowsMaxRects } from './maxRectsNestBridge.js';
import { packWithMaxRects } from './maxRectsGuillotinePack.js';
import type { CutlistRow } from './types.js';

const board = { material: 'Test', thick: 18, width: 1220, length: 2440, kerf: 4 };

function row(overrides: Partial<CutlistRow> & Pick<CutlistRow, 'panel'>): CutlistRow {
  return {
    copies: 1,
    thick: 18,
    width: 560,
    length: 720,
    material: 'Test',
    f: '0',
    b: '0',
    l: '0',
    r: '0',
    info: '',
    grain: 'none',
    ...overrides,
  };
}

describe('packWithMaxRects grain lock', () => {
  it('does not rotate grain-locked panels when both orientations fit', () => {
    const material = { name: 'Test', width: 1220, length: 2440, thickness: 18, hasGrain: true };
    const config = {
      kerf: 4,
      stockTrim: 5,
      partPadding: 0,
      rotation: true,
      grainConstraint: true,
      packingStrategy: 'low-waste' as const,
      grainMatching: false,
    };
    const parts = [
      {
        id: 1,
        partNumber: 1,
        description: 'Side',
        copies: 1,
        thickness: 18,
        width: 560,
        length: 720,
        materialName: 'Test',
        edgeBanding: '0-0-0-0',
        grainConstraint: true,
      },
    ];
    const result = packWithMaxRects(parts, material, config);
    const placed = result.layouts[0]?.sheets[0]?.parts[0];
    expect(placed?.rotated).toBe(false);
  });

  it('does not rotate 560×700 grain-locked panel when both orientations fit', () => {
    const material = { name: 'Test', width: 1220, length: 2440, thickness: 18, hasGrain: true };
    const config = {
      kerf: 4,
      stockTrim: 5,
      partPadding: 0,
      rotation: true,
      grainConstraint: true,
      packingStrategy: 'low-waste' as const,
      grainMatching: false,
    };
    const parts = [
      {
        id: 1,
        partNumber: 1,
        description: 'Side',
        copies: 1,
        thickness: 18,
        width: 560,
        length: 700,
        materialName: 'Test',
        edgeBanding: '0-0-0-0',
        grainConstraint: true,
      },
    ];
    const result = packWithMaxRects(parts, material, config);
    const placed = result.layouts[0]?.sheets[0]?.parts[0];
    expect(placed?.rotated).toBe(false);
    expect(placed?.width).toBe(560);
    expect(placed?.length).toBe(700);
  });
});

describe('packCutlistRowsMaxRects grain', () => {
  it('honours row.grain length with cutlist panel tokens', () => {
    const result = packCutlistRowsMaxRects(
      [
        row({
          panel: 'cutlist:396',
          grain: 'length',
          info: '__lamna:{"desc":"Side Panel"}__',
        }),
      ],
      board,
      { rotation: true },
    );
    const placed = result.sheets[0]?.placed ?? [];
    expect(placed.length).toBe(1);
    expect(placed[0]?.rotated).toBe(false);
  });

  it('does not rotate 560×700 via nest bridge when row.grain is length', () => {
    const result = packCutlistRowsMaxRects(
      [
        row({
          panel: 'cutlist:1',
          width: 560,
          length: 700,
          grain: 'length',
          info: '__lamna:{"desc":"Side Panel"}__',
        }),
      ],
      board,
      { rotation: true },
    );
    const placed = result.sheets[0]?.placed ?? [];
    expect(placed.length).toBe(1);
    expect(placed[0]?.rotated).toBe(false);
  });

  it('does not rotate back panels when row.grain is length (strict grain lock)', () => {
    const result = packCutlistRowsMaxRects(
      [
        row({
          panel: 'cutlist:397',
          width: 192.4,
          length: 772.4,
          grain: 'length',
          info: '__lamna:{"desc":"BACK PANEL 1"}__',
        }),
        row({
          panel: 'cutlist:396',
          width: 560,
          length: 700,
          grain: 'length',
          info: '__lamna:{"desc":"Side Panel"}__',
        }),
      ],
      board,
      { rotation: true },
    );
    const byPanel = new Map(result.sheets.flatMap((s) => s.placed).map((p) => [p.panel, p.rotated]));
    expect(byPanel.get('cutlist:396')).toBe(false);
    expect(byPanel.get('cutlist:397')).toBe(false);
  });
});
