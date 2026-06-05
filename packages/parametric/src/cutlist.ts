import type { CutlistRow, PanelDefinition } from '@lamna/types';
import { aggregateRows } from './engine.js';
import { formatExportLengthMmCompact, type ExportDisplayUnit } from './exportLengthFormat.js';

const norm = (s: string | undefined | 'none', fb: string): string => {
  if (s === 'none' || s === '0' || s === undefined) {
    if (s === 'none' || s === '0') return '';
    return fb;
  }
  return s;
};

/**
 * Merges optional `edgeBands` (top/bot/L/R) into cutlist f/b/L/R. Maps
 * top→F, bottom→B, left→L, right→R (same 4-tuple, alternate inspector labels).
 */
export function resolvePanelDefinitionEdges(
  p: Pick<PanelDefinition, 'f' | 'b' | 'l' | 'r' | 'edgeBands'>
): { f: string; b: string; l: string; r: string } {
  const eb = p.edgeBands;
  if (!eb) return { f: p.f, b: p.b, l: p.l, r: p.r };
  return {
    f: norm(eb.top, p.f),
    b: norm(eb.bottom, p.b),
    l: norm(eb.left, p.l),
    r: norm(eb.right, p.r),
  };
}

export function panelsToCutlistRows(panels: PanelDefinition[]): CutlistRow[] {
  const rows: CutlistRow[] = [];
  for (const p of panels) {
    const e = resolvePanelDefinitionEdges(p);
    for (let i = 0; i < (p.copies || 1); i++) {
      rows.push({
        panel: p.name,
        copies: 1,
        thick: p.thick,
        width: p.width,
        length: p.length,
        material: p.material,
        f: e.f,
        b: e.b,
        l: e.l,
        r: e.r,
        info: '',
      });
    }
  }
  return rows;
}

export function aggregateCutlist(rows: CutlistRow[]): CutlistRow[] {
  return aggregateRows(rows);
}

const csvEscape = (v: string | number) => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export type CsvProfile = 'human' | 'machine';

export interface CutlistCsvOptions {
  /** When set (human profile only), append display-unit columns; numeric columns stay mm. */
  displayUnit?: ExportDisplayUnit;
  /** BI-Doc3 — CSV comment lines (each prefixed with `# `) before the header. */
  headerPrefixLines?: string[];
}

export function cutlistToCsv(
  rows: CutlistRow[],
  profile: CsvProfile = 'human',
  opts: CutlistCsvOptions = {}
): string {
  if (profile === 'machine') {
    // Tab-separated, no quotes, no header. Suitable for older CNC line-savers.
    return rows
      .map((r) => [r.panel, r.copies, r.thick, r.width, r.length, r.material, r.f, r.b, r.l, r.r].join('\t'))
      .join('\n');
  }
  const du = opts.displayUnit;
  const withDisp = du && du !== 'mm';
  const prefixLines = (opts.headerPrefixLines ?? []).map((l) => l.trim()).filter(Boolean);
  const headers = [
    'Panel',
    'Copies',
    'Thick',
    'Width',
    'Length',
    'Material',
    'EdgeF',
    'EdgeB',
    'EdgeL',
    'EdgeR',
    'Grain',
    'Info',
    ...(withDisp ? (['Thick_disp', 'Width_disp', 'Length_disp'] as const) : []),
  ];
  const body = rows.map((r) => {
    const core = [
      r.panel,
      r.copies,
      r.thick,
      r.width,
      r.length,
      r.material,
      r.f,
      r.b,
      r.l,
      r.r,
      r.grain ?? '',
      r.info ?? '',
    ];
    if (withDisp && du) {
      core.push(
        formatExportLengthMmCompact(r.thick, du),
        formatExportLengthMmCompact(r.width, du),
        formatExportLengthMmCompact(r.length, du)
      );
    }
    return core.map(csvEscape).join(',');
  });
  const lines: string[] = [];
  for (const l of prefixLines) {
    lines.push(`# ${l}`);
  }
  if (withDisp && du) {
    lines.push(`# Lamna cutlist — Thick/Width/Length are model mm; *_disp columns use ${du}`);
  }
  lines.push(headers.join(','), ...body);
  return lines.join('\n');
}
