/**
 * Offcut / remnant library helpers (PROD-1230).
 * Merge org offcuts ahead of stock boards and derive remnants from layouts.
 */
import type { BoardSpec, PlacedRect, RemnantHint } from './nesting.js';
import type { CutlistRow } from './types.js';
import { cutlistRowKey, rowKeyFromNestPanelId } from './cutlistRowKey.js';

export interface OffcutBoardSpec extends BoardSpec {
  /** Stable id from inventory (stringified for engine portability). */
  offcutId?: string;
  barcode?: string;
  isOffcut?: boolean;
}

export interface OffcutInventoryRecord {
  id: number | string;
  barcode: string;
  materialName: string;
  thickness: number;
  widthMm: number;
  lengthMm: number;
  grainDirection?: string | null;
}

const OFFCUT_STATUS_AVAILABLE = 'available';

export function offcutRecordToBoardSpec(record: OffcutInventoryRecord): OffcutBoardSpec {
  return {
    material: record.materialName,
    thick: record.thickness,
    width: record.widthMm,
    length: record.lengthMm,
    offcutId: String(record.id),
    barcode: record.barcode,
    isOffcut: true,
  };
}

/** Prefer largest offcuts first, then stock sheets (unchanged order within each bucket). */
export function mergeOffcutBoards(
  stockBoards: BoardSpec[],
  offcuts: OffcutBoardSpec[],
): OffcutBoardSpec[] {
  if (!offcuts.length) return stockBoards.map((b) => ({ ...b }));
  const byKey = new Map<string, OffcutBoardSpec[]>();
  for (const o of offcuts) {
    const key = `${o.material}|${o.thick}`;
    const list = byKey.get(key) ?? [];
    list.push(o);
    byKey.set(key, list);
  }
  for (const list of byKey.values()) {
    list.sort((a, b) => b.width * b.length - a.width * a.length);
  }
  const out: OffcutBoardSpec[] = [];
  const stockByKey = new Map<string, BoardSpec[]>();
  for (const b of stockBoards) {
    const key = `${b.material}|${b.thick}`;
    const list = stockByKey.get(key) ?? [];
    list.push(b);
    stockByKey.set(key, list);
  }
  const keys = new Set([...byKey.keys(), ...stockByKey.keys()]);
  for (const key of keys) {
    out.push(...(byKey.get(key) ?? []));
    out.push(...(stockByKey.get(key) ?? []).map((b) => ({ ...b })));
  }
  return out;
}

/** One labelled remnant can be consumed once. A second claim explains the hold. */
export function claimOffcut(used: Set<string>, id: string): { ok: true } | { ok: false; reason: string } {
  if (used.has(id)) return { ok: false, reason: `Remnant ${id} is already allocated. It cannot be used on a second board.` };
  used.add(id);
  return { ok: true };
}

export function isAvailableOffcutStatus(status: string | null | undefined): boolean {
  return (status ?? OFFCUT_STATUS_AVAILABLE) === OFFCUT_STATUS_AVAILABLE;
}

export interface RemnantComputeOptions {
  trimMm?: number;
  kerf?: number;
  minAreaMm2?: number;
}

/** Axis-aligned remnant hints from placed rects on a full sheet. */
export function computeRemnantsFromPlacements(
  boardLength: number,
  boardWidth: number,
  placed: PlacedRect[],
  opts: RemnantComputeOptions = {},
): RemnantHint[] {
  const trim = opts.trimMm ?? 5;
  const kerf = opts.kerf ?? 4;
  const boardArea = boardLength * boardWidth;
  const minA = opts.minAreaMm2 ?? Math.max(50_000, boardArea * 0.015);
  if (!placed.length) {
    const w = boardLength - trim * 2;
    const h = boardWidth - trim * 2;
    const area = w * h;
    return area >= minA ? [{ x: trim, y: trim, w, h, areaMm2: area }] : [];
  }

  let maxX = trim;
  let maxY = trim;
  for (const p of placed) {
    maxX = Math.max(maxX, p.x + p.w);
    maxY = Math.max(maxY, p.y + p.h);
  }

  const free: Array<{ x: number; y: number; w: number; h: number }> = [];
  if (maxX + kerf < boardLength - trim) {
    free.push({
      x: maxX + kerf,
      y: trim,
      w: boardLength - trim - maxX - kerf,
      h: maxY - trim,
    });
  }
  if (maxY + kerf < boardWidth - trim) {
    free.push({
      x: trim,
      y: maxY + kerf,
      w: boardLength - trim * 2,
      h: boardWidth - trim - maxY - kerf,
    });
  }

  return free
    .map((fr) => ({ ...fr, areaMm2: fr.w * fr.h }))
    .filter((r) => r.areaMm2 >= minA && r.w > 0 && r.h > 0)
    .sort((a, b) => b.areaMm2 - a.areaMm2)
    .slice(0, 8)
    .map(({ x, y, w, h, areaMm2 }) => ({ x, y, w, h, areaMm2 }));
}

export interface OffcutCandidateInput {
  materialName: string;
  thickness: number;
  widthMm: number;
  lengthMm: number;
  posX?: number | null;
  posY?: number | null;
  grainDirection?: string | null;
  sourceRunId?: number | null;
  sourceBoardId?: number | null;
  sourceBoardCode?: string | null;
}

export function remnantsToOffcutCandidates(
  materialName: string,
  thickness: number,
  remnants: RemnantHint[],
  ctx: {
    sourceRunId?: number | null;
    sourceBoardId?: number | null;
    sourceBoardCode?: string | null;
    grainDirection?: string | null;
  } = {},
): OffcutCandidateInput[] {
  return remnants.map((r) => ({
    materialName,
    thickness,
    widthMm: r.h,
    lengthMm: r.w,
    posX: r.x,
    posY: r.y,
    grainDirection: ctx.grainDirection ?? null,
    sourceRunId: ctx.sourceRunId ?? null,
    sourceBoardId: ctx.sourceBoardId ?? null,
    sourceBoardCode: ctx.sourceBoardCode ?? null,
  }));
}

/** CLE-style minimum keeper size — smaller remnants are auto-discarded at registration. */
export const DEFAULT_OFFCUT_MIN_WIDTH_MM = 200;
export const DEFAULT_OFFCUT_MIN_LENGTH_MM = 200;

export interface OffcutAutoDiscardRules {
  minWidthMm?: number;
  minLengthMm?: number;
}

export function shouldKeepOffcutCandidate(
  candidate: Pick<OffcutCandidateInput, 'widthMm' | 'lengthMm'>,
  rules: OffcutAutoDiscardRules = {},
): boolean {
  const minW = rules.minWidthMm ?? DEFAULT_OFFCUT_MIN_WIDTH_MM;
  const minL = rules.minLengthMm ?? DEFAULT_OFFCUT_MIN_LENGTH_MM;
  const shortSide = Math.min(Number(candidate.widthMm) || 0, Number(candidate.lengthMm) || 0);
  const longSide = Math.max(Number(candidate.widthMm) || 0, Number(candidate.lengthMm) || 0);
  return shortSide >= minW && longSide >= minL;
}

export function filterOffcutCandidates(
  candidates: OffcutCandidateInput[],
  rules: OffcutAutoDiscardRules = {},
): { kept: OffcutCandidateInput[]; discarded: OffcutCandidateInput[] } {
  const kept: OffcutCandidateInput[] = [];
  const discarded: OffcutCandidateInput[] = [];
  for (const c of candidates) {
    if (shouldKeepOffcutCandidate(c, rules)) kept.push(c);
    else discarded.push(c);
  }
  return { kept, discarded };
}

/** Reduce row copies after a pack pass using placed panel ids (row-key aware). */
export function remainingRowsAfterPlaced(allRows: CutlistRow[], allPlaced: PlacedRect[]): CutlistRow[] {
  const placedByRowKey = new Map<string, number>();
  const placedByPanelLegacy = new Map<string, number>();
  for (const p of allPlaced) {
    const rowKey = rowKeyFromNestPanelId(p.panelId);
    if (rowKey) {
      placedByRowKey.set(rowKey, (placedByRowKey.get(rowKey) ?? 0) + 1);
    } else {
      placedByPanelLegacy.set(p.panel, (placedByPanelLegacy.get(p.panel) ?? 0) + 1);
    }
  }
  const out: CutlistRow[] = [];
  for (const row of allRows) {
    const rowKey = cutlistRowKey(row);
    const used = placedByRowKey.get(rowKey) ?? placedByPanelLegacy.get(row.panel) ?? 0;
    const left = row.copies - used;
    if (left > 0) out.push({ ...row, copies: left });
    if (used > 0) {
      if (placedByRowKey.has(rowKey)) {
        placedByRowKey.set(rowKey, Math.max(0, used - row.copies));
      } else {
        placedByPanelLegacy.set(row.panel, Math.max(0, used - row.copies));
      }
    }
  }
  return out;
}
