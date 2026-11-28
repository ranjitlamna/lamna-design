import type { CutlistRow, PanelDefinitionLike } from './types.js';

/**
 * Human-readable length strings for **exports** (CSV, PDF footers).
 * Model geometry stays in millimetres.
 */
export type ExportDisplayUnit = 'mm' | 'cm' | 'm' | 'ft-in';

function trimTrailingZeros(s: string): string {
  return s.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
}

/** Short labels for cutlist / label PDFs (no thousands separators). */
export function formatExportLengthMmCompact(mm: number, unit: ExportDisplayUnit): string {
  if (!Number.isFinite(mm)) return '—';
  const sign = mm < 0 ? '-' : '';
  const v = Math.abs(mm);
  switch (unit) {
    case 'mm':
      return `${sign}${Math.round(v)} mm`;
    case 'cm':
      return `${sign}${trimTrailingZeros((v / 10).toFixed(1))} cm`;
    case 'm':
      return `${sign}${trimTrailingZeros((v / 1000).toFixed(v >= 1000 ? 2 : 3))} m`;
    case 'ft-in': {
      const inches = v / 25.4;
      const ft = Math.floor(inches / 12);
      const inch = Math.round((inches - ft * 12) * 10) / 10;
      const inchStr = trimTrailingZeros(inch.toFixed(1));
      if (ft === 0) return `${sign}${inchStr}\u2033`;
      return `${sign}${ft}\u2032 ${inchStr}\u2033`;
    }
    default:
      return `${sign}${Math.round(v)} mm`;
  }
}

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
  p: Pick<PanelDefinitionLike, 'f' | 'b' | 'l' | 'r' | 'edgeBands'>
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

export function panelsToCutlistRows(panels: PanelDefinitionLike[]): CutlistRow[] {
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

/**
 * Aggregate identical cutlist rows. The key includes panel name, dimensions,
 * material, and *all four* edge-band specs so that panels with different
 * edge requirements are not silently merged.
 *
 * Generic so callers carrying extra fields (e.g. lamnaplus rows with
 * `machining` payloads) keep them — the first row of each merge group wins.
 */
export function aggregateRows<T extends CutlistRow>(rows: T[]): T[] {
  const map = new Map<string, T>();
  for (const r of rows) {
    const key = `${r.panel}|${r.thick}|${r.width}|${r.length}|${r.material}|${r.f}|${r.b}|${r.l}|${r.r}`;
    const existing = map.get(key);
    if (existing) existing.copies += r.copies;
    else map.set(key, { ...r });
  }
  return Array.from(map.values());
}

export function aggregateCutlist<T extends CutlistRow>(rows: T[]): T[] {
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
  /** CSV comment lines (each prefixed with `# `) before the header. */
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
