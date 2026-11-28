import { describe, expect, it } from 'vitest';
import type { GuillotineBoardLayout } from './guillotineNesting.js';
import {
  boardPatternKey,
  buildStackingMeta,
  countSawOperations,
  groupStackedBoards,
  normalizeStackHeight,
  stackCountAt,
  stackCountForBoard,
} from './stackedBoards.js';

function board(
  index: number,
  cuts: GuillotineBoardLayout['cuts'],
  placed: GuillotineBoardLayout['placed'] = [],
): GuillotineBoardLayout {
  return {
    index,
    board: { material: 'PLY', thick: 18, width: 1220, length: 2440, kerf: 4 },
    utilization: 0.8,
    remnants: [],
    cuts,
    placed,
  };
}

const ripCross = [
  { cutNumber: 1, stage: 1 as const, axis: 'y' as const, positionMm: 400, lengthMm: 2440, releasesPanelIds: [] },
  { cutNumber: 2, stage: 2 as const, axis: 'x' as const, positionMm: 600, lengthMm: 400, releasesPanelIds: ['a'] },
];

describe('stackedBoards', () => {
  it('normalizeStackHeight defaults to 1 and clamps', () => {
    expect(normalizeStackHeight(undefined)).toBe(1);
    expect(normalizeStackHeight(0)).toBe(1);
    expect(normalizeStackHeight(4.9)).toBe(4);
    expect(normalizeStackHeight(99)).toBe(20);
  });

  it('same guillotine cuts + footprints share a pattern key', () => {
    const a = board(0, ripCross, [{ panelId: '1', panel: 'Side', x: 0, y: 0, w: 400, h: 600, rotated: false }]);
    const b = board(1, ripCross, [{ panelId: '2', panel: 'Side', x: 0, y: 0, w: 400, h: 600, rotated: false }]);
    expect(boardPatternKey(a)).toBe(boardPatternKey(b));
  });

  it('stackHeight 1 keeps one pass per sheet (today)', () => {
    const boards = [board(0, ripCross), board(1, ripCross), board(2, ripCross)];
    const groups = groupStackedBoards(boards, 1);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.stackPasses).toBe(3);
    expect(countSawOperations(boards, 1)).toBe(6);
  });

  it('stackHeight 3 on 3 identical sheets is one pass (saw ops ↓, waste same)', () => {
    const boards = [board(0, ripCross), board(1, ripCross), board(2, ripCross)];
    expect(countSawOperations(boards, 3)).toBe(2);
    expect(countSawOperations(boards, 3)).toBeLessThan(countSawOperations(boards, 1));
    const drop = 1 - countSawOperations(boards, 3) / countSawOperations(boards, 1);
    expect(drop).toBeGreaterThanOrEqual(0.25);
  });

  it('remainder pass is shorter than stackHeight', () => {
    const boards = [board(0, ripCross), board(1, ripCross), board(2, ripCross), board(3, ripCross), board(4, ripCross)];
    const meta = buildStackingMeta(
      {
        algorithm: 'maxrects-guillotine@1' as const,
        machine: 'beam-saw' as const,
        boards,
        unplaced: [],
        summary: {
          sheetCount: 5,
          overallUtilization: 0.8,
          totalBoardAreaMm2: 1,
          totalPlacedAreaMm2: 1,
          placedRectCount: 0,
          unplacedPanelCount: 0,
        },
      },
      2,
    );
    expect(meta.groups[0]?.stackPasses).toBe(3);
    expect(countSawOperations(boards, 2)).toBe(6);
    expect(stackCountAt(4, 5, 2)).toBe(1);
    expect([0, 1, 2, 3, 4].map((i) => stackCountForBoard(meta, i))).toEqual([2, 2, 2, 2, 1]);
  });

  it('buildStackingMeta attaches counts without mutating cuts', () => {
    const result = {
      algorithm: 'maxrects-guillotine@1' as const,
      machine: 'beam-saw' as const,
      boards: [board(0, ripCross), board(1, ripCross)],
      unplaced: [],
      summary: {
        sheetCount: 2,
        overallUtilization: 0.8,
        totalBoardAreaMm2: 1,
        totalPlacedAreaMm2: 1,
        placedRectCount: 0,
        unplacedPanelCount: 0,
      },
    };
    const meta = buildStackingMeta(result, 2);
    expect(meta.sawOps).toBe(2);
    expect(meta.unstackedSawOps).toBe(4);
    expect(result.boards[0]?.cuts).toHaveLength(2);
  });
});
