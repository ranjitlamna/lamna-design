import type { CutlistRow, ProjectSheet, StockCore } from '@lamna/types';
import { sheetScheduleKey } from '@lamna/types';
export { sheetScheduleKey };
import type { BoardSpec } from './nesting.js';

/** Last-resort 4×8 ft sheet when a material has no catalog sizes. */
export const FALLBACK_BOARD_SIZE = { width: 1220, length: 2440, kerf: 4 };

export interface BoardSizeStock {
  length: number;
  width: number;
  /** Inventory hint — Plus nest still instantiates unlimited sheets of the first matching size. */
  qty?: number;
}

export interface BoardCatalogEntry {
  name: string;
  boardSizes?: BoardSizeStock[];
}

export interface StockSheetPreview {
  material: string;
  thick: number;
  length: number;
  width: number;
  qty?: number;
}

function sizeArea(s: BoardSizeStock): number {
  return s.length * s.width;
}

export function sheetDimensions(value?: string | null): { width: number; length: number } | undefined {
  const match = value?.trim().match(/^(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)$/i);
  if (!match) return undefined;
  const width = Number(match[1]);
  const length = Number(match[2]);
  return Number.isFinite(width) && Number.isFinite(length) && width > 0 && length > 0 ? { width, length } : undefined;
}

export function projectSheetIdentity(sheet?: ProjectSheet): string | undefined {
  return sheet && JSON.stringify([sheet.projectId, sheet.materialId, sheet.catalogueName, sheet.finish,
    sheet.core, sheet.thick, sheet.width, sheet.length, sheet.hasGrain]);
}

export function applySheetSchedule(rows: CutlistRow[], sheets?: ProjectSheet[]): CutlistRow[] {
  if (!sheets?.length && !rows.some(row => row.stockSelection)) return rows;
  const available = (sheets ?? []).filter(sheet => !sheet.withdrawn);
  return rows.map(row => {
    if (row.stockSelection) {
      const pinned = row.stockSelection;
      const sameGauge = sheetScheduleKey(row.finishMaterial ?? row.material, row.stockCore, row.thick)
        === sheetScheduleKey(pinned.finish, pinned.core, pinned.thick);
      if (sameGauge && !pinned.withdrawn) return row;
      const { stockSelection: dropped, ...rest } = row;
      void dropped;
      return rest;
    }
    const key = sheetScheduleKey(row.finishMaterial ?? row.material, row.stockCore, row.thick);
    const matches = available.filter(sheet => sheetScheduleKey(sheet.finish, sheet.core, sheet.thick) === key);
    if (matches.length !== 1) return row;
    return { ...row, stockSelection: matches[0]! };
  });
}

/** A sheet reservation identifies one physical project-catalogue row, including its grain orientation. */
export function matchesProjectSheet(stock: unknown, sheet: ProjectSheet, projectId?: number): boolean {
  if (sheet.withdrawn || projectId !== sheet.projectId || !stock || typeof stock !== 'object') return false;
  const row = stock as Record<string, unknown>;
  const size = typeof row.boardSize === 'string' && sheetDimensions(row.boardSize);
  return !!size && size.width === sheet.width && size.length === sheet.length &&
    row.id === sheet.materialId && row.woodType === sheet.core && row.thickness === sheet.thick &&
    row.hasGrain === sheet.hasGrain && typeof row.name === 'string' && row.name === sheet.catalogueName &&
    matchesStockFinish(sheet.finish, row.name, stock);
}

export function resolveRowStock<T>(
  index: Map<string, T>, row: CutlistRow, projectId: number | undefined,
  resolveByName: (index: Map<string, T>, finish: string, thick: number, core?: StockCore) => T | undefined,
): T | undefined {
  const finish = row.finishMaterial ?? row.material;
  const sheet = row.stockSelection;
  const spec = row.panelMaterials;
  if (spec?.outer || spec?.inner) {
    const core = spec.core ? namedBoardCore(spec.core) : row.stockCore;
    if (!core || !spec.outer) return undefined;
    const matches = [...new Set(index.values())].filter(item => {
      if (!item || typeof item !== 'object') return false;
      const stock = item as Record<string, unknown>;
      return stock.laminateMasterId === spec.outer?.id &&
        (stock.innerLaminateMasterId ?? null) === (spec.inner?.id ?? null) &&
        stock.thickness === row.thick && matchesStockCore(stock, core) &&
        typeof stock.boardSize === 'string' && !!sheetDimensions(stock.boardSize) &&
        (!sheet || matchesProjectSheet(stock, sheet, projectId));
    });
    return matches.length === 1 ? matches[0] : undefined;
  }
  if (row.finishCatalogue) {
    const normalize = (value: unknown) => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').toLowerCase() : '';
    const brand = normalize(row.finishCatalogue.manufacturer);
    // Fine Touch uses both “HW 712” and “712 HW” for one finish.
    const normalizeCode = (value: unknown) => {
      const code = normalize(value);
      // Stylam prints the Woodgrains series prefix with or without a space.
      if (brand === 'stylam') return code.replace(/^h (\d{4})(?= |$)/, 'h$1');
      return brand === 'fine touch' ? code.replace(/^([a-z]+) (\d+)$/, '$2 $1') : code;
    };
    const code = normalizeCode(row.finishCatalogue.code);
    const masterId = row.finishCatalogue.laminateMasterId;
    const matches = [...new Set(index.values())].filter(item => {
      if (!item || typeof item !== 'object') return false;
      const stock = item as Record<string, unknown>;
      return (masterId ? stock.laminateMasterId === masterId :
        normalize(stock.finishBrand) === brand && normalizeCode(stock.finishCode) === code) &&
        stock.thickness === row.thick && matchesStockCore(stock, row.stockCore) &&
        typeof stock.boardSize === 'string' && !!sheetDimensions(stock.boardSize) &&
        (!sheet || matchesProjectSheet(stock, sheet, projectId));
    });
    return matches.length === 1 ? matches[0] : undefined;
  }
  if (!sheet) return resolveByName(index, finish, row.thick, row.stockCore);
  if (sheetScheduleKey(finish, row.stockCore, row.thick) !== sheetScheduleKey(sheet.finish, sheet.core, sheet.thick)) return undefined;
  for (const item of index.values()) if (matchesProjectSheet(item, sheet, projectId)) return item;
  return undefined;
}

export function unresolvedStockDescription(row: CutlistRow): string {
  if (row.panelMaterials?.outer || row.panelMaterials?.inner) {
    const { core, outer, inner } = row.panelMaterials;
    return [row.panel, core ?? row.stockCore ?? 'select core', row.thick + ' mm',
      'outer ' + (outer?.name ?? 'select outer laminate'), 'inner ' + (inner?.name ?? 'none')].join(' · ') + ' (Plus board specification unresolved)';
  }
  if (row.finishCatalogue) {
    const { manufacturer, code, laminateMasterId } = row.finishCatalogue;
    const requirements = [`${row.thick} mm`, row.stockCore, laminateMasterId ? `finish #${laminateMasterId}` : undefined];
    return `${manufacturer} ${code} (${requirements.filter(Boolean).join(' · ')}: select matching Plus stock)`;
  }
  if (row.stockSelection?.withdrawn) {
    return `${row.panel}: specified sheet #${row.stockSelection.materialId} is withdrawn. Select a current project sheet before issue.`;
  }
  return row.stockSelection
    ? `${row.panel}: specified sheet #${row.stockSelection.materialId} changed or is unavailable. Specify a current project sheet in Materials.`
    : issuedStockName(row);
}

function matchCatalog(
  material: string,
  catalog: BoardCatalogEntry[] | undefined
): BoardSizeStock[] {
  if (!catalog?.length) return [];
  const needle = material.trim().toLowerCase();
  const hit = catalog.find((c) => c.name.trim().toLowerCase() === needle);
  return (hit?.boardSizes ?? []).filter((s) => s.length > 0 && s.width > 0);
}

/**
 * One Plus `BoardSpec` per unique material|thick × declared L×W.
 * Largest area first so Plus `boards.find(material+thick)` packs on the biggest sheet.
 * Qty is not sent — Plus `validateBoard` has no qty field.
 */
export function boardSpecsFromCatalog(
  rows: CutlistRow[],
  catalog?: BoardCatalogEntry[],
  fallback: { width: number; length: number; kerf?: number } = FALLBACK_BOARD_SIZE
): BoardSpec[] {
  const out: BoardSpec[] = [];
  const seen = new Set<string>();
  for (const r of rows) {
    const sizes = r.stockSelection ? [r.stockSelection] : matchCatalog(r.material, catalog);
    const list = sizes.length
      ? [...sizes].sort((a, b) => sizeArea(b) - sizeArea(a))
      : [{ length: fallback.length, width: fallback.width }];
    for (const s of list) {
      const k = `${r.material}|${r.thick}|${s.length}|${s.width}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({
        material: r.material,
        thick: r.thick,
        width: s.width,
        length: s.length,
        kerf: fallback.kerf ?? FALLBACK_BOARD_SIZE.kerf,
      });
    }
  }
  return out;
}

/** Stock cards for nest preview (one per declared size, including qty). */
export function stockSheetsFromCatalog(
  rows: CutlistRow[],
  catalog?: BoardCatalogEntry[],
  fallback: { width: number; length: number } = FALLBACK_BOARD_SIZE
): StockSheetPreview[] {
  const out: StockSheetPreview[] = [];
  const seen = new Set<string>();
  for (const r of rows) {
    const sizes: BoardSizeStock[] = r.stockSelection ? [r.stockSelection] : matchCatalog(r.material, catalog);
    const list = sizes.length ? sizes : [{ length: fallback.length, width: fallback.width }];
    for (const s of list) {
      const k = `${r.material}|${r.thick}|${s.length}|${s.width}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({
        material: r.material,
        thick: r.thick,
        length: s.length,
        width: s.width,
        qty: s.qty,
      });
    }
  }
  return out;
}

export function estimateSheetCount(areaMm2: number, sheet: { length: number; width: number }): number {
  const board = sheet.length * sheet.width;
  if (board <= 0 || areaMm2 <= 0) return 0;
  return Math.ceil(areaMm2 / board);
}

/** A named substrate or an explicit board SKU. Finish names do not establish a core. */
export function namedBoardCore(material: string): StockCore | undefined {
  if (/^MR(?:[ -]ply(?:wood)?)?(?:[ -]\d+(?:\.\d+)?(?:\s*mm)?)?$/i.test(material.trim())) return 'COMM';
  if (/^block[ -]?board(?:[ -]\d+(?:\.\d+)?(?:\s*mm)?)?$/i.test(material.trim())) return 'BOARD';
  const match = /^(BWP|HDHMR|RELWOOD|MDF|BOARD|WPC|BWR|COMM)(?:[ -](?:ply(?:wood)?|board))?(?:[ -]\d+(?:\.\d+)?(?:\s*mm)?)?$/i.exec(material.trim());
  return match?.[1]?.toUpperCase() as StockCore | undefined;
}

export function issuedStockName(row: Pick<CutlistRow, 'material' | 'stockCore' | 'finishMaterial'>): string {
  if (!row.stockCore || row.finishMaterial || namedBoardCore(row.material) === row.stockCore ||
      row.material.endsWith(' / ' + row.stockCore)) return row.material;
  return row.material + ' / ' + row.stockCore;
}

/** Plus names append core and sometimes identify both faces. A partial trade name is a different finish. */
export function matchesStockFinish(request: string, displayName: string, stock: unknown): boolean {
  const wanted = request.trim().toLowerCase();
  if (!wanted) return false;
  const label = displayName.trim().toLowerCase();
  if (wanted === label) return true;
  if (stock && typeof stock === 'object') {
    if ('finishName' in stock && typeof stock.finishName === 'string' &&
        stock.finishName.trim().toLowerCase() === wanted) return true;
    if ('thickness' in stock && typeof stock.thickness === 'number' &&
        (wanted === label + ' ' + stock.thickness || wanted === label + ' ' + stock.thickness + ' mm')) return true;
  }
  // Covers older catalog responses that only supplied the composite display name.
  const coreAt = label.lastIndexOf(' ');
  return coreAt > 0 && Boolean(namedBoardCore(label.slice(coreAt + 1))) && wanted === label.slice(0, coreAt);
}

/** Both the browser and the factory API use the structured grade supplied by Plus. */
export function matchesStockCore(material: unknown, required?: StockCore): boolean {
  if (!required) return true;
  return !!material && typeof material === 'object' && 'woodType' in material && material.woodType === required;
}
