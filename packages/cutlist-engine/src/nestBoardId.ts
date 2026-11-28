import type { CutlistRow } from './types.js';
import { nestPanelId } from './cutlistRowKey.js';

/** Plus persist `boardCode` default (`A${index+1}`). Stable across Design nest view + labels. */
export function nestBoardId(index: number): string {
  return `A${index + 1}`;
}

export function stampNestBoardIds<T extends { boardId?: string }>(boards: T[]): T[] {
  return boards.map((b, i) => {
    const existing = typeof b.boardId === 'string' ? b.boardId.trim() : '';
    return { ...b, boardId: existing || nestBoardId(i) };
  });
}

export function panelBoardIdsFromNest(
  boards: Array<{ boardId?: string; placed?: Array<{ panelId?: string }> | null }>
): Map<string, string> {
  const map = new Map<string, string>();
  if (!Array.isArray(boards)) return map;
  boards.forEach((b, i) => {
    const id = (b.boardId ?? '').trim() || nestBoardId(i);
    for (const p of b.placed ?? []) {
      if (p?.panelId) map.set(p.panelId, id);
    }
  });
  return map;
}

export function boardIdsForCutlistRows(
  rows: CutlistRow[],
  boards: Array<{ boardId?: string; placed?: Array<{ panelId?: string }> | null }>
): Array<string | undefined> {
  if (!Array.isArray(rows)) return [];
  const map = panelBoardIdsFromNest(boards ?? []);
  const out: Array<string | undefined> = [];
  for (const r of rows) {
    for (let i = 0; i < r.copies; i++) {
      out.push(map.get(nestPanelId(r, i)));
    }
  }
  return out;
}

export function nestBoardLabel(
  layout: {
    boardId?: string;
    board: { material: string; thick: number };
    utilization: number;
    placed: unknown[];
  },
  index: number
): string {
  const id = (layout.boardId ?? '').trim() || nestBoardId(index);
  return `${id} · ${layout.board.material} · ${layout.board.thick}mm · ${(layout.utilization * 100).toFixed(1)}% · ${layout.placed.length} panels`;
}
