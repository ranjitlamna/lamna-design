import { describe, expect, it } from 'vitest';
import type { GuillotineBoardLayout } from './guillotineNesting.js';
import { applyDestackOrder, moduleKeyFromPanel, orderBoardsForDestack, peakOpenStacks } from './destackOrder.js';

function board(index: number, panels: string[]): GuillotineBoardLayout {
  return {
    index,
    board: { material: 'PLY', thick: 18, width: 1220, length: 2440, kerf: 4 },
    utilization: 0.5,
    remnants: [],
    cuts: [
      { cutNumber: 1, stage: 1, axis: 'y', positionMm: 400, lengthMm: 2440, releasesPanelIds: [] },
    ],
    placed: panels.map((panel, i) => ({
      panelId: `${index}-${i}`,
      panel,
      x: i * 10,
      y: 0,
      w: 400,
      h: 600,
      rotated: false,
    })),
  };
}

describe('destackOrder', () => {
  it('parses module key from panel labels', () => {
    expect(moduleKeyFromPanel('Wardrobe 1/3 - Left')).toBe('Wardrobe 1/3');
    expect(moduleKeyFromPanel('Base')).toBe('Base');
  });

  it('maxOpenStacks 0 leaves order unchanged', () => {
    const boards = [board(0, ['A - 1']), board(1, ['B - 1'])];
    expect(orderBoardsForDestack(boards, 0).map((b) => b.index)).toEqual([0, 1]);
  });

  it('reorders so one module finishes before opening many others', () => {
    const boards = [
      board(0, ['ModA - L', 'ModB - L']),
      board(1, ['ModC - L']),
      board(2, ['ModA - R', 'ModB - R']),
    ];
    const destacked = orderBoardsForDestack(boards, 2);
    expect(destacked.map((b) => b.placed.map((p) => p.panel))).toEqual([
      ['ModA - L', 'ModB - L'],
      ['ModA - R', 'ModB - R'],
      ['ModC - L'],
    ]);
    expect(destacked.every((b) => b.cuts.length === 1)).toBe(true);
    expect(peakOpenStacks(destacked)).toBeLessThanOrEqual(peakOpenStacks(boards));
  });

  it('applyDestackOrder is no-op when unset', () => {
    const result = {
      algorithm: 'maxrects-guillotine@1' as const,
      machine: 'beam-saw' as const,
      boards: [board(0, ['A - 1'])],
      unplaced: [],
      summary: {
        sheetCount: 1,
        overallUtilization: 1,
        totalBoardAreaMm2: 1,
        totalPlacedAreaMm2: 1,
        placedRectCount: 1,
        unplacedPanelCount: 0,
      },
    };
    expect(applyDestackOrder(result, 0)).toBe(result);
  });
});
