import type { CutlistRow } from './types.js';
import { nestBoardId } from './nestBoardId.js';
import type { GuillotineBoardLayout, GuillotineCut, GuillotineNestingResult } from './guillotineNesting.js';

/**
 * Naive sawing / cut sequence: stable sort by panel label then thickness.
 * Replace with true part-link + grain-aware optimizer when MES integration lands.
 */
export function sawingCutSequence(rows: CutlistRow[]): string[] {
  return [...rows]
    .sort((a, b) => {
      const pa = a.panel ?? '';
      const pb = b.panel ?? '';
      if (pa !== pb) return pa.localeCompare(pb);
      return (b.thick ?? 0) - (a.thick ?? 0);
    })
    .map((r, i) => `${String(i + 1).padStart(3, '0')} — ${r.panel} (${r.thick ?? '?'} mm)`);
}

export interface GuillotineCutListLine {
  cutNumber: number;
  stage: GuillotineCut['stage'];
  stageLabel: string;
  axis: GuillotineCut['axis'];
  positionMm: number;
  lengthMm: number;
  releasesPanelIds: string[];
  /** Human-readable one-liner for operators. */
  text: string;
}

const STAGE_LABEL: Record<GuillotineCut['stage'], string> = {
  1: 'rip',
  2: 'crosscut',
  3: 'head',
};

function formatCutLine(c: GuillotineCut, boardCode: string, kerf: number): GuillotineCutListLine {
  const stageLabel = STAGE_LABEL[c.stage];
  const axisLabel = c.axis === 'y' ? 'length-wise' : 'width-wise';
  const parts =
    c.releasesPanelIds.length > 0 ? c.releasesPanelIds.join(', ') : '(waste separation)';
  const sawSpan = Number(c.lengthMm.toFixed(3));
  const start = c.startMm == null ? '' : ` · from ${Number(c.startMm.toFixed(3))} mm`;
  const text =
    `Board ${boardCode} · cut ${c.cutNumber} · ${stageLabel} ${axisLabel} · blade centre @ ${Number(c.positionMm.toFixed(3))} mm${start} · saw span ${sawSpan} mm · kerf ${kerf} mm · releases ${parts}`;
  return {
    cutNumber: c.cutNumber,
    stage: c.stage,
    stageLabel,
    axis: c.axis,
    positionMm: c.positionMm,
    lengthMm: c.lengthMm,
    releasesPanelIds: [...c.releasesPanelIds],
    text,
  };
}

/** Numbered cut list for one guillotine board (uses optimizer `cuts[]`). */
export function guillotineCutListForBoard(layout: GuillotineBoardLayout): GuillotineCutListLine[] {
  const kerf = layout.board.kerf ?? 4;
  const boardCode = layout.boardId?.trim() || nestBoardId(layout.index);
  return layout.cuts.map((c) => formatCutLine(c, boardCode, kerf));
}

/** Flat cut list across all boards in a guillotine nesting result. */
export function guillotineCutList(result: GuillotineNestingResult): GuillotineCutListLine[] {
  return result.boards.flatMap((b, i) => guillotineCutListForBoard({ ...b, boardId: b.boardId?.trim() || nestBoardId(i) }));
}

/** Operator-facing plain-text cut sheet. */
export function guillotineCutListText(result: GuillotineNestingResult): string {
  const lines: string[] = [`Algorithm: ${result.algorithm} · machine: ${result.machine}`, ''];
  for (const [i, layout] of result.boards.entries()) {
    const b = { ...layout, boardId: layout.boardId?.trim() || nestBoardId(i) };
    lines.push(
      `── Board ${b.boardId}: ${b.board.material} ${b.board.thick}mm (${b.board.length}×${b.board.width}) ──`
    );
    for (const line of guillotineCutListForBoard(b)) {
      lines.push(`  ${line.text}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

/**
 * Verify every placed panel is released by exactly one cut.
 * Single-panel layouts with zero cuts pass (whole-board pickup).
 */
export function validateGuillotineCutCoverage(layout: GuillotineBoardLayout): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  const placedIds = layout.placed.map((p) => p.panelId);
  if (placedIds.length === 0) return { valid: true, errors: [] };
  if (placedIds.length === 1 && layout.cuts.length === 0) return { valid: true, errors: [] };

  const releaseCount = new Map<string, number>();
  for (const c of layout.cuts) {
    for (const id of c.releasesPanelIds) {
      releaseCount.set(id, (releaseCount.get(id) ?? 0) + 1);
    }
  }

  for (const id of placedIds) {
    const n = releaseCount.get(id) ?? 0;
    if (n === 0) errors.push(`panel ${id} not released by any cut`);
    if (n > 1) errors.push(`panel ${id} released by ${n} cuts (expected 1)`);
  }

  for (const [id, n] of releaseCount) {
    if (!placedIds.includes(id)) errors.push(`cut releases unknown panel ${id}`);
    if (n > 1 && !errors.some((e) => e.includes(id))) {
      errors.push(`panel ${id} released by ${n} cuts (expected 1)`);
    }
  }

  return { valid: errors.length === 0, errors };
}
