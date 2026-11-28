import type { GuillotineBoardLayout, GuillotineNestingResult } from './guillotineNesting.js';

/** Module key from panel label: "Wardrobe 1/3 - Left" → "Wardrobe 1/3". */
export function moduleKeyFromPanel(panel: string): string {
  const name = String(panel || '').trim();
  if (!name) return '_';
  const dash = name.lastIndexOf(' - ');
  if (dash > 0) return name.slice(0, dash).trim() || name;
  return name.replace(/\s+\d+$/, '').trim() || name;
}

export function modulesOnBoard(board: GuillotineBoardLayout): string[] {
  const set = new Set<string>();
  for (const p of board.placed ?? []) {
    set.add(moduleKeyFromPanel(p.panel || p.panelId));
  }
  return [...set];
}

/**
 * Reorder boards so already-open modules finish before new ones open.
 * Does **not** change cuts on a board — only sequence. maxOpenStacks ≤ 0 = no-op.
 */
export function orderBoardsForDestack(
  boards: GuillotineBoardLayout[],
  maxOpenStacks = 0,
): GuillotineBoardLayout[] {
  if (!boards.length || !maxOpenStacks || maxOpenStacks < 1) return boards;
  const remaining = [...boards];
  const ordered: GuillotineBoardLayout[] = [];
  const open = new Set<string>();

  const shareCount = (board: GuillotineBoardLayout) => {
    const mods = new Set(modulesOnBoard(board));
    let n = 0;
    for (const other of remaining) {
      if (other === board) continue;
      if (modulesOnBoard(other).some((m) => mods.has(m))) n += 1;
    }
    return n;
  };

  while (remaining.length) {
    let bestIdx = 0;
    let bestScore = -Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const board = remaining[i]!;
      const mods = modulesOnBoard(board);
      const newMods = mods.filter((m) => !open.has(m));
      const overlap = mods.filter((m) => open.has(m)).length;
      const wouldOpen = open.size + newMods.length;
      const overCap = open.size > 0 && wouldOpen > maxOpenStacks && newMods.length > 0;
      const allOpen = mods.length > 0 && newMods.length === 0;
      const cluster = open.size === 0 ? shareCount(board) : 0;
      const score = overCap
        ? -10000 + overlap
        : overlap * 20 - newMods.length * 5 + (allOpen ? 50 : 0) + cluster * 8;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    const picked = remaining.splice(bestIdx, 1)[0]!;
    ordered.push(picked);
    for (const m of modulesOnBoard(picked)) open.add(m);
    const stillNeeded = new Set<string>();
    for (const b of remaining) {
      for (const m of modulesOnBoard(b)) stillNeeded.add(m);
    }
    for (const m of [...open]) {
      if (!stillNeeded.has(m)) open.delete(m);
    }
  }

  return ordered.map((b, i) => ({ ...b, index: i }));
}

export function applyDestackOrder(
  result: GuillotineNestingResult,
  maxOpenStacks = 0,
): GuillotineNestingResult {
  if (!maxOpenStacks || maxOpenStacks < 1) return result;
  return { ...result, boards: orderBoardsForDestack(result.boards, maxOpenStacks) };
}

export function peakOpenStacks(boards: GuillotineBoardLayout[]): number {
  const remainingMods = new Map<string, number>();
  for (const b of boards) {
    for (const m of modulesOnBoard(b)) {
      remainingMods.set(m, (remainingMods.get(m) ?? 0) + 1);
    }
  }
  let peak = 0;
  const open = new Set<string>();
  for (const b of boards) {
    for (const m of modulesOnBoard(b)) open.add(m);
    peak = Math.max(peak, open.size);
    for (const m of modulesOnBoard(b)) {
      const left = (remainingMods.get(m) ?? 1) - 1;
      remainingMods.set(m, left);
      if (left <= 0) open.delete(m);
    }
  }
  return peak;
}
