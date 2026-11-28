import { knownEdgeTapeGaugeMm } from '@lamna/cutlist-engine';
import { BUILTIN_SUPPLY_CATALOG, runnerArticle } from './builtInSupplyCatalog.js';
import { isSlidingWardrobe } from './carcassConstruction.js';
import type { CatalogAccessoryRef, CutlistRow, HardwarePickListItem, Module } from '@lamna/types';

export const ISSUE_SCHEMA = 'lamna.issue.v1' as const;
export const ISSUE_ENVELOPE_KIND = 'issue_envelope' as const;

export function factoryDrawingArchiveKey(designId: string, revision: number, scopeId: string) {
  return JSON.stringify(['lamna-factory-drawings', designId, revision, scopeId]);
}

/** Format the first 128 bits of a SHA-256 digest as an RFC 9562 custom UUID. */
export function factoryDrawingIssueId(digest: Uint8Array) {
  const bytes = Uint8Array.from(digest.subarray(0, 16));
  bytes[6] = (bytes[6]! & 15) | 128;
  bytes[8] = (bytes[8]! & 63) | 128;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

export type IssueReceipt = 'draft' | 'failed' | 'accepted' | 'superseded';

export interface IssuePiece {
  partId: string;
  copyId: string;
  material: string;
  stockCore?: CutlistRow['stockCore'];
  stockSelection?: CutlistRow['stockSelection'];
  edge: string;
  grain: 'length' | 'width' | 'none';
  lengthMm: number;
  widthMm: number;
  thickMm: number;
  /** Issue size after adding the tape gauge. The saw cuts the finished size minus that gauge. */
  sawLengthMm?: number;
  sawWidthMm?: number;
  blankLengthMm: number;
  blankWidthMm: number;
}

export interface IssueEnvelope {
  schemaVersion: typeof ISSUE_SCHEMA;
  tenantId: string;
  projectId: string;
  designId: string;
  revision: number;
  scopeId: string;
  releaseKey: string;
  contentHash: string;
  drawingHash: string;
  drawingIssueId?: string;
  hardwareSkus: string[];
  pieces: IssuePiece[];
  /** Full per-copy count. `pieces` may stop at the cap. */
  pieceCount: number;
  units: 'mm';
  receipt: IssueReceipt;
  /** Hash of the build that produced this issue. Absent on envelopes written before it. */
  releaseIdentity?: string;
}

const PIECE_CAP = 2000;

function edgeOf(row: CutlistRow): string {
  const bands = [row.f, row.b, row.l, row.r].map((band) => band?.trim() || '0');
  return bands.join('/');
}

/** Stable within an issue, including repeated part names with different dimensions. */
export function* factoryCopies(rows: CutlistRow[]) {
  const counters = new Map<string, number>();
  for (const [rowIndex, row] of rows.entries()) {
    const owner = row.moduleId?.trim();
    const partId = owner ? owner + '|' + row.panel : row.panel;
    const count = Math.max(1, row.copies) * Math.max(1, row.qty ?? 1);
    for (let index = 0; index < count; index++) {
      const copyIndex = (counters.get(partId) ?? 0) + 1;
      counters.set(partId, copyIndex);
      yield { row, rowIndex, index, partId, copyIndex, copyId: partId + '#' + copyIndex };
    }
  }
}

function bandMm(token: string | undefined): number {
  return knownEdgeTapeGaugeMm(token);
}

function piecesOf(rows: CutlistRow[]): { pieces: IssuePiece[]; pieceCount: number } {
  const pieces: IssuePiece[] = [];
  let pieceCount = 0;
  for (const { row, partId, copyId } of factoryCopies(rows)) {
    pieceCount++;
    if (pieces.length < PIECE_CAP) {
      pieces.push({ partId, copyId, material: row.material, ...(row.stockCore ? { stockCore: row.stockCore } : {}), edge: edgeOf(row), grain: row.grain ?? 'none',
        ...(row.stockSelection && { stockSelection: row.stockSelection }),
        lengthMm: row.length, widthMm: row.width, thickMm: row.thick,
        sawLengthMm: row.length - bandMm(row.l) - bandMm(row.r),
        sawWidthMm: row.width - bandMm(row.f) - bandMm(row.b),
        blankLengthMm: row.length + bandMm(row.l) + bandMm(row.r),
        blankWidthMm: row.width + bandMm(row.f) + bandMm(row.b) });
    }
  }
  return { pieces, pieceCount };
}

const builtInSupplyByKey = new Map(BUILTIN_SUPPLY_CATALOG.flatMap(item =>
  [item.id, item.skuCode].filter((key): key is string => Boolean(key)).map(key => [key, item] as const)
));

export function accessoryHardwareSku(ref: CatalogAccessoryRef): string | undefined {
  if (ref.hardwareSku) return ref.hardwareSku;
  const item = builtInSupplyByKey.get(ref.catalogItemId);
  if (item) return item.domain === 'hardware' ? item.skuCode ?? undefined : undefined;
  // Older K&W preferences stored vendor codes directly alongside their hardware role.
  if (['hinge', 'runner', 'slide', 'sliding-system', 'handle', 'gola'].includes(ref.role ?? '')) return ref.catalogItemId;
  return undefined;
}

export function slidingKitSku(mod: Pick<Module, 'catalogItemId' | 'slidingFront' | 'catalogAccessoryRefs'>) {
  if (!isSlidingWardrobe(mod)) return undefined;
  const linked = mod.catalogAccessoryRefs?.find(ref => ref.role === 'sliding-system');
  return mod.slidingFront?.systemSku?.trim() || (linked && accessoryHardwareSku(linked));
}

const tandemLocks = ['T51.1700.04 L', 'T51.1700.04 R'] as const;

function tandemLockPairs(ref: CatalogAccessoryRef): number {
  const article = runnerArticle({ catalogItemId: ref.catalogItemId, sku: ref.hardwareSku, brand: ref.hardwareVariant?.brand });
  return article?.brand === 'Blum' && article.sku.startsWith('560H') ? ref.qty ?? 1 : 0;
}

export function moduleAccessoryHardware(mod: Pick<Module, 'id' | 'catalogItemId' | 'slidingFront' | 'catalogAccessoryRefs' | 'orderQuantity'>): HardwarePickListItem[] {
  const lines: HardwarePickListItem[] = [];
  let lockPairs = 0;
  for (const ref of mod.catalogAccessoryRefs ?? []) {
    const sku = accessoryHardwareSku(ref);
    if (sku) lines.push({ moduleId: mod.id, sku, qty: (ref.qty ?? 1) * (mod.orderQuantity ?? 1) });
    lockPairs += tandemLockPairs(ref);
  }
  for (const sku of tandemLocks) {
    const explicitQty = lines.filter(line => line.sku.toUpperCase() === sku).reduce((sum, line) => sum + line.qty, 0);
    const missingQty = lockPairs * (mod.orderQuantity ?? 1) - explicitQty;
    if (missingQty > 0) lines.push({ moduleId: mod.id, sku, qty: missingQty });
  }
  const systemSku = slidingKitSku(mod);
  if (systemSku && !lines.some(line => line.sku.toLowerCase() === systemSku.toLowerCase())) {
    lines.push({ moduleId: mod.id, sku: systemSku, qty: mod.orderQuantity ?? 1 });
  }
  return lines;
}

export function hardwareSkusFromModules(
  modules: Array<Pick<Module, 'catalogItemId' | 'slidingFront' | 'catalogAccessoryRefs'>>,
): string[] {
  const skus = new Set<string>();
  for (const mod of modules) {
    const systemSku = slidingKitSku(mod);
    if (systemSku) skus.add(systemSku);
    for (const ref of mod.catalogAccessoryRefs ?? []) {
      const sku = accessoryHardwareSku(ref);
      if (sku) skus.add(sku);
      if (tandemLockPairs(ref)) for (const lock of tandemLocks) skus.add(lock);
    }
  }
  return [...skus].sort();
}

export function buildIssueEnvelope(input: {
  tenantId: string;
  projectId: string;
  designId: string;
  revision: number;
  scopeId: string;
  releaseKey: string;
  contentHash: string;
  drawingHash: string;
  rows: CutlistRow[];
  hardwareSkus: string[];
  receipt: IssueReceipt;
  releaseIdentity?: string;
}): IssueEnvelope {
  const { pieces, pieceCount } = piecesOf(input.rows);
  return {
    schemaVersion: ISSUE_SCHEMA,
    tenantId: input.tenantId,
    projectId: input.projectId,
    designId: input.designId,
    revision: input.revision,
    scopeId: input.scopeId,
    releaseKey: input.releaseKey,
    contentHash: input.contentHash,
    drawingHash: input.drawingHash,
    hardwareSkus: [...input.hardwareSkus].sort(),
    pieces,
    pieceCount,
    units: 'mm',
    receipt: input.receipt,
    ...(input.releaseIdentity ? { releaseIdentity: input.releaseIdentity } : {}),
  };
}

export function stampIssueEnvelope(existing: unknown[], envelope: IssueEnvelope): unknown[] {
  const rest = existing.filter((item) => {
    if (!item || typeof item !== 'object') return true;
    return (item as { kind?: string }).kind !== ISSUE_ENVELOPE_KIND;
  });
  return [...rest, { kind: ISSUE_ENVELOPE_KIND, envelope }];
}

export function readIssueEnvelope(raw: unknown): IssueEnvelope | null {
  const list = Array.isArray(raw) ? raw : [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const row = item as { kind?: string; envelope?: IssueEnvelope };
    if (row.kind !== ISSUE_ENVELOPE_KIND || !row.envelope) continue;
    if (row.envelope.schemaVersion !== ISSUE_SCHEMA) continue;
    return row.envelope;
  }
  return null;
}
