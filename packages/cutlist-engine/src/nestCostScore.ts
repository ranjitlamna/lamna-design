import type { GuillotineNestingResult } from './guillotineNesting.js';
import { countSawOperations } from './stackedBoards.js';

export type NestCostRates = {
  /** ₹ per stock sheet. */
  sheetInr: number;
  /** ₹ per saw operation (one guillotine cut pass). */
  sawOpInr: number;
  /** ₹ per leftover remnant (handling). */
  remnantInr: number;
};

export const DEFAULT_NEST_COST_RATES: NestCostRates = {
  sheetInr: 1800,
  sawOpInr: 8,
  remnantInr: 15,
};

export type NestCostScore = {
  sheetCost: number;
  sawTimeCost: number;
  handlingCost: number;
  totalInr: number;
  sheetCount: number;
  sawOps: number;
  remnantCount: number;
};

export function remnantCount(result: GuillotineNestingResult): number {
  return result.boards.reduce((n, b) => n + (b.remnants?.length ?? 0), 0);
}

export function scoreNestCost(
  result: GuillotineNestingResult,
  rates: Partial<NestCostRates> = {},
  stackHeight = 1,
): NestCostScore {
  const r = { ...DEFAULT_NEST_COST_RATES, ...rates };
  const sheetCount = result.summary?.sheetCount ?? result.boards.length;
  const sawOps = countSawOperations(result.boards, stackHeight);
  const remnants = remnantCount(result);
  const sheetCost = sheetCount * r.sheetInr;
  const sawTimeCost = sawOps * r.sawOpInr;
  const handlingCost = remnants * r.remnantInr;
  return {
    sheetCost,
    sawTimeCost,
    handlingCost,
    totalInr: sheetCost + sawTimeCost + handlingCost,
    sheetCount,
    sawOps,
    remnantCount: remnants,
  };
}

export type CostPickKind = 'cheapest' | 'fastest' | 'simplest';

export function pickCostKind<T extends { cost: NestCostScore }>(
  options: T[],
  kind: CostPickKind,
): T | null {
  if (!options.length) return null;
  const copy = [...options];
  copy.sort((a, b) => {
    if (kind === 'cheapest') return a.cost.totalInr - b.cost.totalInr;
    if (kind === 'fastest') return a.cost.sawOps - b.cost.sawOps;
    return a.cost.remnantCount - b.cost.remnantCount || a.cost.totalInr - b.cost.totalInr;
  });
  return copy[0] ?? null;
}
