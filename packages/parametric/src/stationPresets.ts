import type { CutlistRow } from '@lamna/types';

/** Mirror Plus CUT-EASE-B15. Do not invent a second CutlistPreset table. */
export type LabelTemplateId = 'L12' | 'L30' | 'C70';

export type LabelTemplate = {
  id: LabelTemplateId;
  widthMm: number;
  heightMm: number;
  columns: number;
  rows: number;
  qr: { widthRatio: number; rightPaddingMm: number };
};

export const LABEL_TEMPLATE_PRESETS: Record<LabelTemplateId, LabelTemplate> = {
  L12: {
    id: 'L12',
    widthMm: 100,
    heightMm: 44,
    columns: 2,
    rows: 6,
    qr: { widthRatio: 0.25, rightPaddingMm: 6 },
  },
  L30: {
    id: 'L30',
    widthMm: 67,
    heightMm: 27,
    columns: 3,
    rows: 10,
    qr: { widthRatio: 0.3, rightPaddingMm: 3 },
  },
  C70: {
    id: 'C70',
    widthMm: 70,
    heightMm: 40,
    columns: 2,
    rows: 2,
    qr: { widthRatio: 0.28, rightPaddingMm: 4 },
  },
};

export function getLabelTemplate(id: string | null | undefined): LabelTemplate {
  if (id === 'L12') return LABEL_TEMPLATE_PRESETS.L12;
  if (id === 'C70') return LABEL_TEMPLATE_PRESETS.C70;
  return LABEL_TEMPLATE_PRESETS.L30;
}

function pieceCount(r: CutlistRow): number {
  return Math.max(1, r.copies) * Math.max(1, r.qty ?? 1);
}

export type SawGroupRow = {
  key: string;
  length: number;
  width: number;
  thick: number;
  material: string;
  qty: number;
};

export function sawGroupedQty(rows: CutlistRow[]): SawGroupRow[] {
  const map = new Map<string, SawGroupRow>();
  for (const r of rows) {
    const key = `${r.length}|${r.width}|${r.thick}|${r.material}`;
    const hit = map.get(key);
    const qty = pieceCount(r);
    if (hit) hit.qty += qty;
    else {
      map.set(key, {
        key,
        length: r.length,
        width: r.width,
        thick: r.thick,
        material: r.material,
        qty,
      });
    }
  }
  return [...map.values()].sort((a, b) => b.qty - a.qty || a.material.localeCompare(b.material));
}

export type EdgeSide = 'f' | 'b' | 'l' | 'r';

export type EdgeBandLine = {
  edge: EdgeSide;
  code: string;
  panelQty: number;
  lengthMm: number;
};

function isBanded(code: string | undefined): code is string {
  const s = (code ?? '').trim();
  if (!s || s === '0') return false;
  if (s.toUpperCase() === 'NIL') return false;
  return true;
}

function edgeLengthMm(r: CutlistRow, edge: EdgeSide): number {
  return edge === 'f' || edge === 'b' ? r.length : r.width;
}

export function edgeBandPerEdge(rows: CutlistRow[]): Record<EdgeSide, EdgeBandLine[]> {
  const acc: Record<EdgeSide, Map<string, EdgeBandLine>> = {
    f: new Map(),
    b: new Map(),
    l: new Map(),
    r: new Map(),
  };
  for (const r of rows) {
    const qty = pieceCount(r);
    for (const edge of ['f', 'b', 'l', 'r'] as const) {
      const code = r[edge];
      if (!isBanded(code)) continue;
      const map = acc[edge];
      const hit = map.get(code);
      const addLen = edgeLengthMm(r, edge) * qty;
      if (hit) {
        hit.panelQty += qty;
        hit.lengthMm += addLen;
      } else {
        map.set(code, { edge, code, panelQty: qty, lengthMm: addLen });
      }
    }
  }
  return {
    f: [...acc.f.values()],
    b: [...acc.b.values()],
    l: [...acc.l.values()],
    r: [...acc.r.values()],
  };
}

/** Plus persist `boardCode` default. Same dialect as `@lamna/cutlist-engine` nestBoardId. */
export function nestBoardId(index: number): string {
  return `A${index + 1}`;
}

function nestPanelId(row: CutlistRow, copyIndex: number): string {
  return `${row.panel}|${row.length}|${row.width}|${row.thick}|${row.material}::${copyIndex}`;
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
