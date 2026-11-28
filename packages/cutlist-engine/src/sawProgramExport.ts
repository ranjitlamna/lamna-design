/**
 * OEM beam-saw program exports from guillotine cut lists.
 *
 * - Homag intelliDivide / CADmatic SAW (semicolon records, UTF-8)
 * - Biesse Selco CPOUT (comma records, NC500 cut codes)
 */

import type { GuillotineCut } from './guillotineNesting.js';

export interface SawProgramPartRef {
  partIndex: number;
}

export interface SawProgramBoard {
  boardNumber: number;
  boardCode?: string;
  materialName: string;
  width: number;
  length: number;
  thickness: number;
  cuts?: GuillotineCut[];
  parts?: SawProgramPartRef[];
}

export interface HomagSawExportOptions {
  /** Character encoding hint for File Agent / CADmatic. Output stays UTF-8 unless `us-ascii`. */
  encoding?: 'utf-8' | 'windows-1252' | 'us-ascii';
  /** Shorten job code to 8 chars (CADmatic 3). */
  shortFileName?: boolean;
}

export interface SawProgramExportInput {
  jobName: string;
  jobCode?: string;
  boards: SawProgramBoard[];
  homagOptions?: HomagSawExportOptions;
}

function fmt(n: number): string {
  return (Math.round(n * 1000) / 1000).toFixed(1);
}

function rawJobCode(input: SawProgramExportInput): string {
  return (input.jobCode || input.jobName || 'JOB').replace(/[;,]/g, '_').slice(0, 50);
}

function jobCode(input: SawProgramExportInput): string {
  const raw = rawJobCode(input);
  if (input.homagOptions?.shortFileName) return raw.slice(0, 8);
  return raw;
}

function sanitizeHomagText(text: string, encoding: HomagSawExportOptions['encoding']): string {
  const base = String(text ?? '').replace(/;/g, ',');
  if (encoding === 'us-ascii') return base.replace(/[^\x20-\x7E]/g, '?');
  return base;
}

function resolvePartIndex(panelId: string, board: SawProgramBoard): number {
  const parts = board.parts ?? [];
  const direct = parts.find((p) => String(p.partIndex) === panelId);
  if (direct) return direct.partIndex;
  const suffix = Number.parseInt(panelId.replace(/^[^\d]*(\d+).*$/, '$1'), 10);
  if (Number.isFinite(suffix) && suffix > 0) {
    const bySuffix = parts.find((p) => p.partIndex === suffix);
    if (bySuffix) return bySuffix.partIndex;
    return suffix;
  }
  return 0;
}

function releasedPartField(cut: GuillotineCut, board: SawProgramBoard): string {
  if (cut.releasesPanelIds.length === 0) return '';
  return cut.releasesPanelIds
    .map((id) => {
      const idx = resolvePartIndex(id, board);
      return idx > 0 ? String(idx) : id;
    })
    .join('|');
}

/** Homag SAW stage function (intelliDivide Cutting subset). */
function homagCutFunction(c: GuillotineCut): number {
  if (c.stage === 1) return 1;
  if (c.stage === 2) return 2;
  if (c.stage === 3) return 3;
  return 0;
}

/** Biesse NC500 / CPOUT machining code. */
function biesseNc500Code(c: GuillotineCut): number {
  if (c.stage === 3) return 1;
  if (c.stage === 1) return 4;
  if (c.stage === 2) return 5;
  return 4;
}

function boardCuts(board: SawProgramBoard): GuillotineCut[] {
  const cuts = board.cuts ?? [];
  if (cuts.length > 0) return cuts;
  return [
    {
      cutNumber: 1,
      stage: 1,
      axis: 'y',
      positionMm: board.length,
      lengthMm: board.width,
      releasesPanelIds: [],
    },
  ];
}

/**
 * Homag SAW semicolon file (intelliDivide / CADmatic import subset).
 *
 * Record types: SAW, JOB, BRD, CUT
 */
export function buildHomagSawDocument(input: SawProgramExportInput): string {
  const encoding = input.homagOptions?.encoding ?? 'utf-8';
  const shortName = input.homagOptions?.shortFileName ? 1 : 0;
  const code = jobCode(input);
  const lines: string[] = [
    `SAW;1.0;LAMNAPLUS`,
    `META;encoding=${encoding};shortname=${shortName}`,
    `JOB;${code};${sanitizeHomagText(input.jobName, encoding)}`,
  ];

  for (const board of input.boards) {
    const boardCode = board.boardCode || `A${board.boardNumber}`;
    lines.push(
      `BRD;${board.boardNumber};${boardCode};${sanitizeHomagText(board.materialName, encoding)};${fmt(board.width)};${fmt(board.length)};${fmt(board.thickness)}`
    );
    for (const cut of boardCuts(board)) {
      lines.push(
        `CUT;${board.boardNumber};${cut.cutNumber};${homagCutFunction(cut)};${fmt(cut.positionMm)};${fmt(cut.lengthMm)};${releasedPartField(cut, board)}`
      );
    }
  }

  return `${lines.join('\n')}\n`;
}

/**
 * Biesse Selco CPOUT comma file (OptiCut / NC500 bridge subset).
 *
 * Record types: CPOUT, JOB, BOARD, CUT
 */
export function buildBiesseCpoutDocument(input: SawProgramExportInput): string {
  const lines: string[] = [`CPOUT,1.0`, `JOB,1,${rawJobCode(input)},${input.jobName.replace(/,/g, ' ')}`];

  for (const board of input.boards) {
    const code = board.boardCode || `A${board.boardNumber}`;
    lines.push(
      `BOARD,1,${board.boardNumber},${code},${board.materialName.replace(/,/g, ' ')},${fmt(board.width)},${fmt(board.length)},${fmt(board.thickness)}`
    );
    for (const cut of boardCuts(board)) {
      const partIdx =
        cut.releasesPanelIds.length === 1
          ? resolvePartIndex(cut.releasesPanelIds[0]!, board)
          : 0;
      lines.push(
        `CUT,1,${board.boardNumber},${cut.cutNumber},${biesseNc500Code(cut)},${fmt(cut.positionMm)},${fmt(cut.lengthMm)},${partIdx || 0}`
      );
    }
  }

  return `${lines.join('\n')}\n`;
}

/**
 * Biesse Selco NC500 program (OptiCut postprocessor subset).
 *
 * Record types: NC500, PROGRAM, PANEL, OPERATION
 */
export function buildBiesseNc500Document(input: SawProgramExportInput): string {
  const code = rawJobCode(input);
  const lines: string[] = [
    `NC500,1.0`,
    `PROGRAM,1,${code},${input.jobName.replace(/,/g, ' ')}`,
  ];

  for (const board of input.boards) {
    const panelCode = board.boardCode || `A${board.boardNumber}`;
    lines.push(
      `PANEL,1,${board.boardNumber},${panelCode},${board.materialName.replace(/,/g, ' ')},${fmt(board.width)},${fmt(board.length)},${fmt(board.thickness)}`
    );
    for (const cut of boardCuts(board)) {
      const partIdx =
        cut.releasesPanelIds.length === 1
          ? resolvePartIndex(cut.releasesPanelIds[0]!, board)
          : 0;
      lines.push(
        `OPERATION,1,${board.boardNumber},${cut.cutNumber},${biesseNc500Code(cut)},${fmt(cut.positionMm)},${fmt(cut.lengthMm)},${partIdx || 0}`
      );
    }
  }

  return `${lines.join('\n')}\n`;
}

function xmlEsc(text: string): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Biesse Selco OSI/XML (OptiCut postprocessor subset).
 *
 * Mirrors CPOUT/NC500 cut data in XML for shops that import `.osi` / XML handoff.
 */
export function buildBiesseSelcoOsiDocument(input: SawProgramExportInput): string {
  const code = rawJobCode(input);
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<OSI version="1.0" source="lamnaplus">',
    `  <Job code="${xmlEsc(code)}" name="${xmlEsc(input.jobName)}" pattern="1"/>`,
    '  <Boards>',
  ];

  for (const board of input.boards) {
    const panelCode = board.boardCode || `A${board.boardNumber}`;
    lines.push(
      `    <Board number="${board.boardNumber}" code="${xmlEsc(panelCode)}" material="${xmlEsc(board.materialName)}" width="${fmt(board.width)}" length="${fmt(board.length)}" thickness="${fmt(board.thickness)}">`
    );
    lines.push('      <Cuts>');
    for (const cut of boardCuts(board)) {
      const partIdx =
        cut.releasesPanelIds.length === 1
          ? resolvePartIndex(cut.releasesPanelIds[0]!, board)
          : 0;
      lines.push(
        `        <Cut number="${cut.cutNumber}" nc500="${biesseNc500Code(cut)}" position="${fmt(cut.positionMm)}" length="${fmt(cut.lengthMm)}" partIndex="${partIdx || 0}"/>`
      );
    }
    lines.push('      </Cuts>');
    lines.push('    </Board>');
  }

  lines.push('  </Boards>');
  lines.push('</OSI>');
  lines.push('');
  return lines.join('\n');
}
