import type { GuillotineBoardLayout, GuillotineCut, GuillotineNestingResult } from './guillotineNesting.js';

/** Clamp saw stack height. 1 = today's one-sheet-at-a-time behaviour. */
export function normalizeStackHeight(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(20, Math.floor(n));
}

/**
 * Sheets in the same saw pass as occurrence `i` (0-based within a pattern group).
 * Remainder pass is smaller: 5 sheets @ height 2 → 2,2,2,2,1.
 */
export function stackCountAt(occurrenceIndex: number, groupSize: number, stackHeight: unknown): number {
  const h = normalizeStackHeight(stackHeight);
  const n = Math.max(0, Math.floor(Number(groupSize)) || 0);
  if (n <= 0) return 1;
  const i = Math.max(0, Math.floor(Number(occurrenceIndex)) || 0);
  const remaining = n - Math.floor(i / h) * h;
  return Math.min(h, remaining);
}

/** Signature of a guillotine pattern (cuts + footprints). Placement ids ignored. */
export function boardPatternKey(board: Pick<GuillotineBoardLayout, 'cuts' | 'placed'> & Partial<Pick<GuillotineBoardLayout, 'board'>>): string {
  const stock = board.board;
  const cuts = (board.cuts ?? []).map(cutToken);
  const parts = [...(board.placed ?? [])]
    .map(p => JSON.stringify([p.x, p.y, p.cutLengthMm ?? p.w, p.cutWidthMm ?? p.h]))
    .sort();
  return JSON.stringify([stock && [stock.material, stock.thick, stock.length, stock.width, stock.kerf ?? 4], cuts, parts]);
}

function cutToken(c: GuillotineCut): string {
  return JSON.stringify([c.stage, c.axis, c.startMm, c.positionMm, c.lengthMm]);
}

export type StackedBoardGroup = {
  patternKey: string;
  boardIndexes: number[];
  /** Sheets cut together per pass (≤ stackHeight). */
  stackCount: number;
  /** How many saw passes this pattern needs. */
  stackPasses: number;
};

export function groupStackedBoards(
  boards: GuillotineBoardLayout[],
  stackHeight = 1,
): StackedBoardGroup[] {
  const h = normalizeStackHeight(stackHeight);
  const byKey = new Map<string, number[]>();
  for (const b of boards) {
    const key = boardPatternKey(b);
    const cur = byKey.get(key) ?? [];
    cur.push(b.index);
    byKey.set(key, cur);
  }
  return [...byKey.entries()].map(([patternKey, boardIndexes]) => {
    const n = boardIndexes.length;
    const stackPasses = Math.ceil(n / h);
    return {
      patternKey,
      boardIndexes,
      stackCount: Math.min(h, n),
      stackPasses,
    };
  });
}

export function countSawOperations(boards: GuillotineBoardLayout[], stackHeight = 1): number {
  const groups = groupStackedBoards(boards, stackHeight);
  let ops = 0;
  for (const g of groups) {
    const sample = boards.find((b) => b.index === g.boardIndexes[0]);
    const cuts = sample?.cuts?.length ?? 0;
    ops += cuts * g.stackPasses;
  }
  return ops;
}

export type StackingMeta = {
  stackHeight: number;
  groups: StackedBoardGroup[];
  sawOps: number;
  unstackedSawOps: number;
};

export function buildStackingMeta(result: GuillotineNestingResult, stackHeight = 1): StackingMeta {
  const h = normalizeStackHeight(stackHeight);
  const groups = groupStackedBoards(result.boards, h);
  return {
    stackHeight: h,
    groups,
    sawOps: countSawOperations(result.boards, h),
    unstackedSawOps: countSawOperations(result.boards, 1),
  };
}

/** stackCount for a board index (1 when unstacked; remainder pass may be < stackHeight). */
export function stackCountForBoard(meta: StackingMeta, boardIndex: number): number {
  const g = meta.groups.find((x) => x.boardIndexes.includes(boardIndex));
  if (!g) return 1;
  const i = g.boardIndexes.indexOf(boardIndex);
  if (i < 0) return 1;
  return stackCountAt(i, g.boardIndexes.length, meta.stackHeight);
}
