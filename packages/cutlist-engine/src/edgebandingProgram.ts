import type { CutlistRow } from './types.js';

/** One edge to run on the edgebander for a panel copy. */
export interface EdgebandingProgramLine {
  panelKey: string;
  panel: string;
  copyIndex: number;
  edge: 'f' | 'b' | 'l' | 'r';
  bandCode: string;
  /** Run length along the edge, mm. */
  lengthMm: number;
  /** Panel thickness, mm. */
  thickMm: number;
  material: string;
  /** Pre-mill from mfg rules (0 when unknown). */
  premillMm: number;
}

export interface EdgebandingProgramOptions {
  /** Stable row id; defaults to panel|L|W|T|material. */
  panelKeyFor?: (row: CutlistRow) => string;
  premillFor?: (row: CutlistRow) => number;
}

const EDGE_KEYS = ['f', 'b', 'l', 'r'] as const;

function defaultPanelKey(r: CutlistRow): string {
  return `${r.panel}|${r.length}|${r.width}|${r.thick}|${r.material}`;
}

function edgeLengthMm(row: CutlistRow, edge: (typeof EDGE_KEYS)[number]): number {
  // f/b run along panel length; l/r along width (flat 2D cutlist convention).
  return edge === 'f' || edge === 'b' ? row.length : row.width;
}

function isBand(code: string | undefined): boolean {
  const c = (code ?? '').trim().toLowerCase();
  return c.length > 0 && c !== 'none' && c !== '0' && c !== '-';
}

/**
 * Expand cutlist rows into edgebander program lines (one line per banded edge
 * per copy). Machine-neutral — OEM postprocessors can map `bandCode` later.
 */
export function edgebandingProgram(
  rows: CutlistRow[],
  opts: EdgebandingProgramOptions = {}
): EdgebandingProgramLine[] {
  const panelKeyFor = opts.panelKeyFor ?? defaultPanelKey;
  const premillFor = opts.premillFor ?? (() => 0);
  const out: EdgebandingProgramLine[] = [];

  for (const row of rows) {
    const panelKey = panelKeyFor(row);
    const premillMm = premillFor(row);
    for (let copyIndex = 0; copyIndex < row.copies; copyIndex++) {
      for (const edge of EDGE_KEYS) {
        const bandCode = row[edge];
        if (!isBand(bandCode)) continue;
        out.push({
          panelKey,
          panel: row.panel,
          copyIndex,
          edge,
          bandCode: bandCode.trim(),
          lengthMm: edgeLengthMm(row, edge),
          thickMm: row.thick,
          material: row.material,
          premillMm,
        });
      }
    }
  }
  return out;
}

export type EdgebandOemFormat = 'neutral' | 'homag' | 'biesse' | 'homag_native' | 'biesse_native';

function csvEsc(v: string | number): string {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV header + rows for shop-floor edgebander import. */
export function edgebandingProgramToCsv(lines: EdgebandingProgramLine[]): string {
  const header =
    'PanelKey,Panel,Copy,Edge,BandCode,LengthMm,ThickMm,Material,PremillMm';
  const body = lines.map((l) =>
    [
      l.panelKey,
      l.panel,
      l.copyIndex + 1,
      l.edge.toUpperCase(),
      l.bandCode,
      l.lengthMm.toFixed(2),
      l.thickMm.toFixed(2),
      l.material,
      l.premillMm.toFixed(2),
    ]
      .map(csvEsc)
      .join(',')
  );
  return [header, ...body].join('\n');
}

/** Homag EDGETEQ / woodWOP edge list — tape code + run length + thickness. */
export function edgebandingProgramToHomagCsv(lines: EdgebandingProgramLine[]): string {
  const header = 'PartName;Copy;EdgeSide;TapeCode;RunLengthMm;ThicknessMm;PremillMm;Material';
  const body = lines.map((l) =>
    [
      l.panel,
      l.copyIndex + 1,
      l.edge.toUpperCase(),
      l.bandCode,
      l.lengthMm.toFixed(1),
      l.thickMm.toFixed(1),
      l.premillMm.toFixed(1),
      l.material,
    ]
      .map(csvEsc)
      .join(';')
  );
  return [header, ...body].join('\n');
}

/** Biesse bSolid / Stream edge program — comma-separated shop import. */
export function edgebandingProgramToBiesseCsv(lines: EdgebandingProgramLine[]): string {
  const header = 'Panel,Copy,Edge,EdgeTape,Length,Thickness,Premill,Material,ProgramId';
  const body = lines.map((l, i) =>
    [
      l.panel,
      l.copyIndex + 1,
      l.edge.toUpperCase(),
      l.bandCode,
      l.lengthMm.toFixed(2),
      l.thickMm.toFixed(2),
      l.premillMm.toFixed(2),
      l.material,
      `EB-${i + 1}`,
    ]
      .map(csvEsc)
      .join(',')
  );
  return [header, ...body].join('\n');
}

/** Homag EDGETEQ native program (semicolon records, PROD-1213). */
export function edgebandingProgramToHomagNative(lines: EdgebandingProgramLine[]): string {
  const header = 'ETQ;1.0;LAMNAPLUS';
  const body = lines.map((l, i) =>
    [
      'EDGE',
      l.panel,
      l.copyIndex + 1,
      l.edge.toUpperCase(),
      l.bandCode,
      l.lengthMm.toFixed(1),
      l.thickMm.toFixed(1),
      l.premillMm.toFixed(1),
      l.material,
      `EB${i + 1}`,
    ].join(';')
  );
  return [header, ...body].join('\n');
}

/** Biesse Stream / bEdge native program (comma records, PROD-1213). */
export function edgebandingProgramToBiesseNative(lines: EdgebandingProgramLine[]): string {
  const header = 'BEDGE,1.0,lamnaplus';
  const body = lines.map((l, i) =>
    [
      'RUN',
      l.panel.replace(/,/g, ' '),
      l.copyIndex + 1,
      l.edge.toUpperCase(),
      l.bandCode.replace(/,/g, ' '),
      l.lengthMm.toFixed(2),
      l.thickMm.toFixed(2),
      l.premillMm.toFixed(2),
      l.material.replace(/,/g, ' '),
      `EB-${i + 1}`,
    ].join(',')
  );
  return [header, ...body].join('\n');
}

export function edgebandingProgramToOemCsv(
  lines: EdgebandingProgramLine[],
  format: EdgebandOemFormat
): string {
  switch (format) {
    case 'homag':
      return edgebandingProgramToHomagCsv(lines);
    case 'homag_native':
      return edgebandingProgramToHomagNative(lines);
    case 'biesse':
      return edgebandingProgramToBiesseCsv(lines);
    case 'biesse_native':
      return edgebandingProgramToBiesseNative(lines);
    default:
      return edgebandingProgramToCsv(lines);
  }
}
