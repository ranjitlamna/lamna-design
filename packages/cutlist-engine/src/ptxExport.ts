/**
 * Magi-Cut Pattern Exchange (PTX) ASCII export — beam-saw / Cut Rite interchange.
 *
 * Emits the minimum viable PTX sections (HEADER, JOBS, PARTS_REQ, MATERIALS,
 * BOARDS, PATTERNS, CUTS) so Homag/CutListEvo-style importers can load
 * optimised layouts with guillotine cut programs.
 *
 * Coordinates follow lamnaplus optimizer convention: board origin bottom-left,
 * X = width axis, Y = length axis; part W = width, L = length on the sheet.
 */

import type { GuillotineCut } from './guillotineNesting.js';

export interface PtxPartReq {
  partIndex: number;
  code: string;
  length: number;
  width: number;
  qty: number;
  grain?: 0 | 1 | 2;
  description?: string;
}

export interface PtxPlacedPart {
  partIndex: number;
  x: number;
  y: number;
  width: number;
  length: number;
}

export interface PtxLayoutBoard {
  boardNumber: number;
  materialIndex: number;
  boardIndex: number;
  materialName: string;
  width: number;
  length: number;
  thickness: number;
  parts: PtxPlacedPart[];
  cuts?: GuillotineCut[];
}

export interface PtxExportOptions {
  /** Saw kerf width mm (MATERIALS record). Default 4.8. */
  kerfMm?: number;
  /** Stock edge trim mm (MATERIALS record). Default 5.0. */
  stockTrimMm?: number;
  /** Emit PARTS placement rows per pattern. Default true. */
  includePartPlacements?: boolean;
}

export interface PtxExportInput {
  jobName: string;
  jobCode?: string;
  parts: PtxPartReq[];
  boards: PtxLayoutBoard[];
  options?: PtxExportOptions;
}

function ptxNum(n: number): string {
  return (Math.round(n * 1000) / 1000).toFixed(1);
}

function ptxEsc(text: string): string {
  const s = String(text ?? '').replace(/"/g, '""');
  return `"${s}"`;
}

function ptxLine(record: string, fields: (string | number)[]): string {
  return [record, ...fields.map((f) => (typeof f === 'number' ? ptxNum(f) : String(f)))].join(',');
}

/** Map guillotine stage to PTX cut comment token. */
function cutComment(c: GuillotineCut): string {
  if (c.stage === 1) return 'RIP';
  if (c.stage === 2) return 'CROSS';
  if (c.stage === 3) return 'HEAD';
  return '';
}

function ptxCutFunction(c: GuillotineCut): number {
  if (c.stage === 1) return 1;
  if (c.stage === 2) return 2;
  if (c.stage === 3) return 3;
  return 0;
}

/** Resolve a guillotine panel id to a PARTS_REQ index using board placement. */
function resolvePartIndex(panelId: string, board: PtxLayoutBoard): number {
  const direct = board.parts.find((p) => String(p.partIndex) === panelId);
  if (direct) return direct.partIndex;
  const suffix = Number.parseInt(panelId.replace(/^[^\d]*(\d+).*$/, '$1'), 10);
  if (Number.isFinite(suffix) && suffix > 0) {
    const bySuffix = board.parts.find((p) => p.partIndex === suffix);
    if (bySuffix) return bySuffix.partIndex;
    return suffix;
  }
  return 0;
}

/** Build one PATTERN's CUTS rows from guillotine data (or a single MAIN cut fallback). */
function buildPatternCuts(
  jobIndex: number,
  patternIndex: number,
  board: PtxLayoutBoard
): string[] {
  const lines: string[] = [];
  const cuts = board.cuts ?? [];

  if (cuts.length === 0) {
    lines.push(ptxLine('CUTS', [jobIndex, patternIndex, 1, 0, 0, board.length, 0, 0, 0, 'MAIN']));
    return lines;
  }

  lines.push(ptxLine('CUTS', [jobIndex, patternIndex, 1, 0, 0, board.length, 0, 0, 0, 'MAIN']));

  for (const c of cuts) {
    const partIndex =
      c.releasesPanelIds.length === 1 ? resolvePartIndex(c.releasesPanelIds[0]!, board) : 0;
    const func = ptxCutFunction(c);
    const dim = c.positionMm;
    const comment = cutComment(c);
    lines.push(
      ptxLine('CUTS', [
        jobIndex,
        patternIndex,
        c.cutNumber + 1,
        c.cutNumber,
        func,
        dim,
        1,
        partIndex || 0,
        c.releasesPanelIds.length,
        comment,
      ])
    );
  }
  return lines;
}

/**
 * Render a complete PTX document for one optimisation job.
 * One PATTERN row per nested board sheet.
 */
export function buildPtxDocument(input: PtxExportInput): string {
  const jobIndex = 1;
  const jobCode = (input.jobCode || input.jobName || 'JOB1').replace(/,/g, '_').slice(0, 50);
  const kerfMm = input.options?.kerfMm ?? 4.8;
  const stockTrimMm = input.options?.stockTrimMm ?? 5.0;
  const includePartPlacements = input.options?.includePartPlacements !== false;
  const lines: string[] = [];

  lines.push(
    ptxLine('HEADER', [1, ptxEsc(`lamnaplus ${input.jobName}`), 0, 0, 1])
  );
  lines.push(ptxLine('JOBS', [jobIndex, jobCode, ptxEsc(input.jobName), '', '', '', 1, input.parts.length, 0]));

  for (const p of input.parts) {
    lines.push(
      ptxLine('PARTS_REQ', [
        jobIndex,
        p.partIndex,
        p.code,
        1,
        p.length,
        p.width,
        p.qty,
        0,
        0,
        p.grain ?? 0,
        p.qty,
        0,
        0,
        0,
      ])
    );
    if (p.description) {
      lines.push(ptxLine('PARTS_INF', [jobIndex, p.partIndex, ptxEsc(p.description), '', '', '', '', '', '', '', '', '', '', '', '', '', '', '']));
    }
  }

  const materialKeys = new Map<string, number>();
  let matCounter = 0;
  for (const b of input.boards) {
    const key = `${b.materialName}|${b.thickness}`;
    if (!materialKeys.has(key)) {
      matCounter += 1;
      materialKeys.set(key, matCounter);
      lines.push(
        ptxLine('MATERIALS', [
          jobIndex,
          matCounter,
          `MAT${matCounter}`,
          ptxEsc(b.materialName),
          b.thickness,
          1,
          kerfMm,
          kerfMm,
          10.0,
          10.0,
          10.0,
          10.0,
          stockTrimMm,
          stockTrimMm,
          0.0,
          1,
          1,
          0,
          0,
        ])
      );
    }
  }

  for (let i = 0; i < input.boards.length; i++) {
    const b = input.boards[i]!;
    const matIdx = materialKeys.get(`${b.materialName}|${b.thickness}`) ?? 1;
    lines.push(
      ptxLine('BOARDS', [
        jobIndex,
        b.boardIndex || i + 1,
        `BRD${b.boardNumber}`,
        1,
        b.length,
        b.width,
        0,
        0,
        1.0,
        0,
        `Board${b.boardNumber}`,
      ])
    );
    const cutCount = (b.cuts?.length ?? 0) + 1;
    const patternIndex = i + 1;
    lines.push(
      ptxLine('PATTERNS', [jobIndex, patternIndex, matIdx, 0, 1, 1, 1, '', cutCount, cutCount])
    );
    if (includePartPlacements) {
      let partSeq = 0;
      for (const p of b.parts) {
        partSeq += 1;
        lines.push(
          ptxLine('PARTS', [
            jobIndex,
            patternIndex,
            partSeq,
            p.partIndex,
            p.x,
            p.y,
            p.width,
            p.length,
            0,
          ])
        );
      }
    }
    lines.push(...buildPatternCuts(jobIndex, patternIndex, b));
  }

  return `${lines.join('\n')}\n`;
}
