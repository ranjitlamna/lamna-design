import { describe, expect, it } from 'vitest';
import type { GuillotineNestingResult } from './guillotineNesting.js';
import { leftoverCount, pickBeamSearchCandidate, wastePct } from './guillotineBeamSearch.js';

function result(util: number, remnants: number, sheets = 2): GuillotineNestingResult {
  return {
    algorithm: 'maxrects-guillotine@1',
    machine: 'beam-saw',
    boards: Array.from({ length: sheets }, (_, i) => ({
      index: i,
      board: { material: 'PLY', thick: 18, width: 1220, length: 2440, kerf: 4 },
      utilization: util,
      remnants: Array.from({ length: remnants }, () => ({ x: 0, y: 0, w: 80, h: 80, areaMm2: 6400 })),
      cuts: [{ cutNumber: 1, stage: 1 as const, axis: 'y' as const, positionMm: 400, lengthMm: 2440, releasesPanelIds: [] }],
      placed: [],
    })),
    unplaced: [],
    summary: {
      sheetCount: sheets,
      overallUtilization: util,
      totalBoardAreaMm2: 1,
      totalPlacedAreaMm2: util,
      placedRectCount: 0,
      unplacedPanelCount: 0,
    },
  };
}

describe('guillotineBeamSearch', () => {
  it('picks fewer leftovers when waste is not worse', () => {
    const highWasteFewLeft = result(0.7, 1);
    const lowWasteManyLeft = result(0.9, 8);
    const picked = pickBeamSearchCandidate([highWasteFewLeft, lowWasteManyLeft]);
    expect(picked).toBe(lowWasteManyLeft);
    expect(wastePct(lowWasteManyLeft)).toBeLessThan(wastePct(highWasteFewLeft));
  });

  it('among similar waste prefers leftover count down', () => {
    const a = result(0.85, 6);
    const b = result(0.85, 2);
    expect(leftoverCount(pickBeamSearchCandidate([a, b])!)).toBe(4);
  });
});
