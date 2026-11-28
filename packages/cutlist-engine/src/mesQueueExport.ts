/**
 * MES / production-assist cut queue export from saved guillotine layouts.
 *
 * Emits CSV or JSON worklists for beam-saw stations (productionManager,
 * productionAssist Cutting, or custom MES integrations).
 */

import type { GuillotineCut } from './guillotineNesting.js';
import { boardPatternKey, normalizeStackHeight, stackCountAt } from './stackedBoards.js';

export interface MesQueuePartRef {
  partIndex: number;
  description?: string;
  /** Nest placement (mm). Used for C16 pattern grouping when present. */
  x?: number;
  y?: number;
  width?: number;
  length?: number;
}

export interface MesQueueBoard {
  boardNumber: number;
  boardCode?: string;
  materialName: string;
  width: number;
  length: number;
  thickness: number;
  cuts: GuillotineCut[];
  parts?: MesQueuePartRef[];
}

export type MesQueueStatus = 'PENDING' | 'IN_PROGRESS' | 'DONE' | 'SKIPPED';

export interface MesQueueExportInput {
  jobName: string;
  jobCode?: string;
  runId?: number;
  /** Override for deterministic JSON goldens (defaults to `new Date().toISOString()`). */
  generatedAt?: string;
  /** Optional per-row status overrides keyed by queueId. */
  statusByQueueId?: Record<number, MesQueueStatus>;
  boards: MesQueueBoard[];
  /** CUT-EASE-C16. Default 1 — same row count as today. */
  stackHeight?: number;
}

const STAGE_TOKEN: Record<GuillotineCut['stage'], string> = {
  1: 'rip',
  2: 'crosscut',
  3: 'head',
};

function csvEsc(value: string): string {
  const s = String(value ?? '');
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function resolveReleasedParts(
  cut: GuillotineCut,
  board: MesQueueBoard
): string[] {
  if (cut.releasesPanelIds.length === 0) return [];
  const parts = board.parts ?? [];
  return cut.releasesPanelIds.map((id) => {
    const direct = parts.find((p) => String(p.partIndex) === id);
    if (direct) return String(direct.partIndex);
    const legacy = /^p-(\d+)$/.exec(id);
    if (legacy && parts.some(p => String(p.partIndex) === legacy[1])) return legacy[1]!;
    return id;
  });
}

export interface MesQueueRow {
  queueId: number;
  jobCode: string;
  boardCode: string;
  boardNumber: number;
  material: string;
  thicknessMm: number;
  boardWidthMm: number;
  boardLengthMm: number;
  cutNumber: number;
  stage: string;
  axis: GuillotineCut['axis'];
  positionMm: number;
  startMm?: number;
  lengthMm: number;
  releasedParts: string[];
  status: MesQueueStatus;
  /** Sheets cut together for this pattern. 1 = unstacked (today). */
  stackCount: number;
}

function partToPlaced(p: MesQueuePartRef, j: number) {
  const w = Number(p.width);
  const h = Number(p.length);
  return {
    panelId: String(p.partIndex),
    panel: p.description ?? String(p.partIndex),
    x: Number(p.x) || 0,
    y: Number(p.y) || 0,
    w: Number.isFinite(w) && w > 0 ? w : j + 1,
    h: Number.isFinite(h) && h > 0 ? h : 1,
    rotated: false,
  };
}

function stackCountByBoardNumber(input: MesQueueExportInput): Map<number, number> {
  const h = normalizeStackHeight(input.stackHeight);
  const keyToNums = new Map<string, number[]>();
  input.boards.forEach((board, i) => {
    const key = boardPatternKey({
      board: { material: board.materialName, thick: board.thickness, width: board.width, length: board.length },
      cuts: board.cuts ?? [],
      placed: (board.parts ?? []).map((p, j) => partToPlaced(p, j)),
    });
    const cur = keyToNums.get(key) ?? [];
    cur.push(board.boardNumber ?? i + 1);
    keyToNums.set(key, cur);
  });
  const out = new Map<number, number>();
  for (const nums of keyToNums.values()) {
    nums.forEach((n, i) => out.set(n, stackCountAt(i, nums.length, h)));
  }
  return out;
}

/** Flatten boards + guillotine cuts into MES queue rows. */
export function buildMesQueueRows(input: MesQueueExportInput): MesQueueRow[] {
  const jobCode = (input.jobCode || input.jobName || 'JOB').replace(/,/g, '_').slice(0, 50);
  const rows: MesQueueRow[] = [];
  let queueId = 0;
  const stackByBoard = stackCountByBoardNumber(input);

  for (const board of input.boards) {
    const boardCode = board.boardCode || `A${board.boardNumber}`;
    const cuts = board.cuts ?? [];
    if (cuts.length === 0) continue;
    const stackCount = stackByBoard.get(board.boardNumber) ?? 1;

    for (const cut of cuts) {
      queueId += 1;
      rows.push({
        queueId,
        jobCode,
        boardCode,
        boardNumber: board.boardNumber,
        material: board.materialName,
        thicknessMm: board.thickness,
        boardWidthMm: board.width,
        boardLengthMm: board.length,
        cutNumber: cut.cutNumber,
        stage: STAGE_TOKEN[cut.stage],
        axis: cut.axis,
        positionMm: Math.round(cut.positionMm * 1000) / 1000,
        startMm: cut.startMm,
        lengthMm: Math.round(cut.lengthMm * 1000) / 1000,
        releasedParts: resolveReleasedParts(cut, board),
        status: input.statusByQueueId?.[queueId] ?? 'PENDING',
        stackCount,
      });
    }
  }

  return rows;
}

/** CSV worklist for MES import (UTF-8). */
export function buildMesQueueCsv(input: MesQueueExportInput): string {
  const header = [
    'queue_id',
    'job_code',
    'board_code',
    'board_number',
    'material',
    'thickness_mm',
    'board_width_mm',
    'board_length_mm',
    'cut_number',
    'stage',
    'axis',
    'position_mm',
    'length_mm',
    'released_parts',
    'status',
    'stack_count',
    'start_mm',
  ];
  const rows = buildMesQueueRows(input).map((r) =>
    [
      String(r.queueId),
      csvEsc(r.jobCode),
      csvEsc(r.boardCode),
      String(r.boardNumber),
      csvEsc(r.material),
      String(r.thicknessMm),
      String(r.boardWidthMm),
      String(r.boardLengthMm),
      String(r.cutNumber),
      r.stage,
      r.axis,
      String(r.positionMm),
      String(r.lengthMm),
      csvEsc(r.releasedParts.join(';')),
      r.status,
      String(r.stackCount),
      r.startMm == null ? '' : String(r.startMm),
    ].join(',')
  );
  return [header.join(','), ...rows].join('\n');
}

/** JSON worklist for REST/MES bridges. */
export function buildMesQueueJson(input: MesQueueExportInput): string {
  const payload = {
    version: 1,
    source: 'lamnaplus',
    jobName: input.jobName,
    jobCode: (input.jobCode || input.jobName || 'JOB').replace(/,/g, '_').slice(0, 50),
    runId: input.runId ?? null,
    generatedAt: input.generatedAt ?? new Date().toISOString(),
    cuts: buildMesQueueRows(input),
  };
  return `${JSON.stringify(payload, null, 2)}\n`;
}
