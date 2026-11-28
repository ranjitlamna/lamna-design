import { describe, expect, it } from 'vitest';
import type { GuillotineNestingResult } from './guillotineNesting.js';
import { pickCostKind, scoreNestCost } from './nestCostScore.js';

function result(sheets: number, remnants: number, cutsPerBoard = 2): GuillotineNestingResult {
  const boards = Array.from({ length: sheets }, (_, i) => ({
    index: i,
    board: { material: 'PLY', thick: 18, width: 1220, length: 2440, kerf: 4 },
    utilization: 0.7,
    remnants: Array.from({ length: remnants }, () => ({ x: 0, y: 0, w: 100, h: 100, areaMm2: 10000 })),
    cuts: Array.from({ length: cutsPerBoard }, (_, c) => ({
      cutNumber: c + 1,
      stage: (c === 0 ? 1 : 2) as 1 | 2,
      axis: (c === 0 ? 'y' : 'x') as 'x' | 'y',
      positionMm: 400,
      lengthMm: 1000,
      releasesPanelIds: [],
    })),
    placed: [],
  }));
  return {
    algorithm: 'maxrects-guillotine@1',
    machine: 'beam-saw',
    boards,
    unplaced: [],
    summary: {
      sheetCount: sheets,
      overallUtilization: 0.7,
      totalBoardAreaMm2: 1,
      totalPlacedAreaMm2: 1,
      placedRectCount: 0,
      unplacedPanelCount: 0,
    },
  };
}

describe('nestCostScore', () => {
  it('scores sheet + saw + remnant in ₹', () => {
    const s = scoreNestCost(result(2, 1), { sheetInr: 1000, sawOpInr: 10, remnantInr: 5 }, 1);
    expect(s.sheetCount).toBe(2);
    expect(s.sawOps).toBe(4);
    expect(s.sheetCost).toBe(2000);
    expect(s.sawTimeCost).toBe(40);
    expect(s.handlingCost).toBe(10);
    expect(s.totalInr).toBe(2050);
  });

  it('pickCostKind cheapest / fastest / simplest', () => {
    const cheap = { id: 'c', cost: scoreNestCost(result(2, 3)) };
    const fast = { id: 'f', cost: scoreNestCost(result(3, 0, 1)) };
    const simple = { id: 's', cost: scoreNestCost(result(4, 0)) };
    expect(pickCostKind([cheap, fast, simple], 'cheapest')?.id).toBe('c');
    expect(pickCostKind([cheap, fast, simple], 'fastest')?.id).toBe('f');
    expect(pickCostKind([cheap, fast, simple], 'simplest')?.id).toBe('f');
  });
});
