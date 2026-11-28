/**
 * CAD / competitor panel-list import (PROD-1241).
 * Parses CSV panel lists (generic, SketchUp, 2020 Design) and DXF rectangle outlines.
 */
import { parseDxfPanelOutlines } from './dxfPanelImport.js';

export type CadImportSource = 'csv' | 'dxf' | 'sketchup_csv' | '2020design_csv';

export interface CadImportPanelRow {
  panel: string;
  copies: number;
  thick: number;
  width: number;
  length: number;
  material: string;
  info: string;
  source: CadImportSource;
}

export interface CadImportResult {
  source: CadImportSource;
  rows: CadImportPanelRow[];
  warnings: string[];
  skipped: number;
}

export interface CadImportOptions {
  source: CadImportSource;
  defaultThickness?: number;
  defaultMaterial?: string;
}

function toNumber(raw: string | undefined, fallback: number): number {
  if (raw == null) return fallback;
  const cleaned = raw.replace(/[^0-9.-]/g, '').trim();
  if (cleaned === '') return fallback;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
}

function splitCsvLine(line: string): string[] {
  if (line.includes('\t')) return line.split('\t').map((c) => c.trim());
  const out: string[] = [];
  let cur = '';
  let inQuote = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (ch === '"') {
      inQuote = !inQuote;
      continue;
    }
    if (ch === ',' && !inQuote) {
      out.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  out.push(cur.trim());
  return out;
}

function normalizeHeader(cell: string): string {
  return cell.trim().toLowerCase().replace(/[_\s]+/g, ' ');
}

function headerIndex(headers: string[], aliases: string[]): number {
  const norm = headers.map(normalizeHeader);
  for (const alias of aliases) {
    const idx = norm.indexOf(alias);
    if (idx >= 0) return idx;
  }
  return -1;
}

function rowFromMapped(
  cells: string[],
  map: Record<'panel' | 'copies' | 'thick' | 'width' | 'length' | 'material' | 'info', number>,
  source: CadImportSource,
  defaults: { thick: number; material: string },
): CadImportPanelRow | null {
  const pick = (key: keyof typeof map) => {
    const idx = map[key];
    return idx >= 0 ? (cells[idx] ?? '').trim() : '';
  };
  const panel = pick('panel') || `Panel ${cells[0] ?? ''}`.trim();
  const width = toNumber(pick('width'), 0);
  const length = toNumber(pick('length'), 0);
  const thick = toNumber(pick('thick'), defaults.thick);
  const copies = Math.max(1, Math.round(toNumber(pick('copies'), 1)));
  const material = pick('material') || defaults.material;
  const info = pick('info');
  if (!panel && width <= 0 && length <= 0) return null;
  return { panel, copies, thick, width, length, material, info, source };
}

function parseCsvByHeaders(text: string, source: CadImportSource, defaults: { thick: number; material: string }): CadImportResult {
  const lines = text
    .replace(/\r/g, '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const warnings: string[] = [];
  if (lines.length === 0) return { source, rows: [], warnings: ['Empty file'], skipped: 0 };

  const headerCells = splitCsvLine(lines[0]!);
  const hasHeader =
    headerIndex(headerCells, ['panel', 'name', 'part', 'component', 'panel name', 'part name']) >= 0 ||
    headerIndex(headerCells, ['width', 'w', 'len', 'length']) >= 0;

  const dataLines = hasHeader ? lines.slice(1) : lines;
  const headers = hasHeader ? headerCells : ['panel', 'copies', 'thick', 'width', 'length', 'material', 'info'];

  const map = {
    panel: headerIndex(headers, ['panel', 'name', 'part', 'component', 'panel name', 'part name', 'description']),
    copies: headerIndex(headers, ['copies', 'qty', 'quantity', 'cp', 'nos']),
    thick: headerIndex(headers, ['thick', 'thickness', 'thk', 't', 'tk']),
    width: headerIndex(headers, ['width', 'w']),
    length: headerIndex(headers, ['length', 'len', 'height', 'h', 'l', 'depth']),
    material: headerIndex(headers, ['material', 'mat', 'board', 'stock']),
    info: headerIndex(headers, ['info', 'notes', 'remark', 'remarks', 'layer']),
  };

  if (source === 'sketchup_csv' && map.length < 0 && map.width < 0) {
    warnings.push('SketchUp CSV: expected Name/Length/Width/Thickness columns');
  }
  if (source === '2020design_csv' && map.panel < 0) {
    warnings.push('2020 Design CSV: expected Part Name or Panel column');
  }

  // Positional fallback when no header detected.
  if (!hasHeader) {
    map.panel = 0;
    map.copies = 1;
    map.thick = 2;
    map.width = 3;
    map.length = 4;
    map.material = 5;
    map.info = 6;
  }

  const rows: CadImportPanelRow[] = [];
  let skipped = 0;
  for (const line of dataLines) {
    const cells = splitCsvLine(line);
    const row = rowFromMapped(cells, map, source, defaults);
    if (!row || (row.width <= 0 && row.length <= 0)) {
      skipped += 1;
      continue;
    }
    rows.push(row);
  }
  return { source, rows, warnings, skipped };
}

export { parseDxfPanelOutlines };

export function parseCadImport(text: string, options: CadImportOptions): CadImportResult {
  const defaults = {
    thick: options.defaultThickness ?? 18,
    material: options.defaultMaterial ?? '',
  };
  const source = options.source;
  if (source === 'dxf') return parseDxfPanelOutlines(text, defaults);
  const csvSource: CadImportSource =
    source === 'sketchup_csv' ? 'sketchup_csv' : source === '2020design_csv' ? '2020design_csv' : 'csv';
  return parseCsvByHeaders(text, csvSource, defaults);
}

export function cadRowsToBulkPanels(rows: CadImportPanelRow[]) {
  return rows.map((row) => ({
    panel_type: row.panel,
    description: row.info || null,
    num_copies: row.copies,
    panel: {
      length: row.length,
      width: row.width,
      thickness: row.thick,
    },
  }));
}
