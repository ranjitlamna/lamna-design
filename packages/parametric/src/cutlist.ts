import type { CutlistRow, PanelDefinition } from '@lamna/types';
import { aggregateRows } from './engine.js';
import { formatExportLengthMmCompact, type ExportDisplayUnit } from './exportLengthFormat.js';

export function panelsToCutlistRows(panels: PanelDefinition[]): CutlistRow[] {
  const rows: CutlistRow[] = [];
  for (const p of panels) {
    for (let i = 0; i < (p.copies || 1); i++) {
      rows.push({
        panel: p.name,
        copies: 1,
        thick: p.thick,
        width: p.width,
        length: p.length,
        material: p.material,
        f: p.f,
        b: p.b,
        l: p.l,
        r: p.r,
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
  if (withDisp && du) {
    lines.push(`# Lamna cutlist — Thick/Width/Length are model mm; *_disp columns use ${du}`);
  }
  lines.push(headers.join(','), ...body);
  return lines.join('\n');
}
