import type { GuillotineNestingResult } from './guillotineNesting.js';

/** Leftover rectangles across all sheets. */
export function leftoverCount(result: GuillotineNestingResult): number {
  return result.boards.reduce((n, b) => n + (b.remnants?.length ?? 0), 0);
}

export function wastePct(result: GuillotineNestingResult): number {
  const u = result.summary?.overallUtilization ?? 0;
  return Math.round((1 - u) * 1000) / 10;
}

/**
 * Pick among already-computed **guillotine** nests.
 * Never invents non-through cuts. Prefers fewer leftovers, then lower waste,
 * then fewer sheets. Rejects a candidate if waste is worse than the best by >1pt.
 */
export function pickBeamSearchCandidate(candidates: GuillotineNestingResult[]): GuillotineNestingResult | null {
  const valid = candidates.filter((c) => c && Array.isArray(c.boards) && c.boards.length);
  if (!valid.length) return null;
  const bestWaste = Math.min(...valid.map(wastePct));
  const pool = valid.filter((c) => wastePct(c) <= bestWaste + 1);
  const ranked = [...pool].sort((a, b) => {
    const leftoverDelta = leftoverCount(a) - leftoverCount(b);
    if (leftoverDelta !== 0) return leftoverDelta;
    const wasteDelta = wastePct(a) - wastePct(b);
    if (wasteDelta !== 0) return wasteDelta;
    return (a.summary?.sheetCount ?? a.boards.length) - (b.summary?.sheetCount ?? b.boards.length);
  });
  return ranked[0] ?? null;
}
