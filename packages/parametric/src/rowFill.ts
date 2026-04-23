import type { CatalogItem, Module, Point2D } from '@lamna/types';
import { applyCatalogModuleDefaults } from './catalogPlacement.js';
import { newId as defaultNewId } from './ids.js';

/**
 * Auto-fill a wall span with cabinet modules picked from a library.
 *
 * Inputs:
 *  - `span`: the start + end of the wall span (mm),
 *  - `library`: catalog items eligible for fill (filtered by caller — kitchen
 *    bases, wardrobes, etc.),
 *  - `prefs`: optional gap, preferred widths, corner unit,
 *
 * Output: an array of `Module` ready to push onto the room. The caller is
 * responsible for revisioning + selection.
 *
 * Algorithm (greedy, deterministic):
 *  1. Determine span vector + length.
 *  2. Optionally place a corner unit at the start.
 *  3. Repeatedly pick the widest library item that still fits the remaining
 *     span minus a tail margin; insert with `gapMm` between modules.
 *  4. The tail filler (remaining < min library width) is *not* placed — the
 *     caller can show a "needs custom-cut filler panel" hint.
 */
export interface FillPrefs {
  /** Gap between modules, mm. */
  gapMm?: number;
  /** Insert a corner unit at the start of the span. */
  cornerUnit?: CatalogItem;
  /** Insert a corner unit at the end of the span. */
  endCornerUnit?: CatalogItem;
  /** Module depth (mm). Defaults to the median library depth. */
  depthMm?: number;
  /** Module height (mm). Defaults to the median library height. */
  heightMm?: number;
  /** Material id to apply on every placed module. */
  material?: string;
  /** Reserve this much room at the end of the span (e.g. for an appliance). */
  tailReserveMm?: number;
  /** Override the default id factory (used in tests). */
  newId?: (prefix: string) => string;
}

export interface FillResult {
  modules: Module[];
  /** mm of un-allocated span at the end. */
  remainderMm: number;
  /** Total module count. */
  count: number;
}

export function fillRow(
  start: Point2D,
  end: Point2D,
  library: CatalogItem[],
  prefs: FillPrefs = {}
): FillResult {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const len = Math.hypot(dx, dy);
  const gap = prefs.gapMm ?? 0;
  const tailReserve = prefs.tailReserveMm ?? 0;
  const newId = prefs.newId ?? defaultNewId;
  if (len === 0 || library.length === 0) {
    return { modules: [], remainderMm: len, count: 0 };
  }
  const ux = dx / len;
  const uy = dy / len;
  const orientationDeg = (Math.atan2(dy, dx) * 180) / Math.PI;

  const sortedDesc = [...library].sort((a, b) => b.defaultWidth - a.defaultWidth);
  const smallest = sortedDesc[sortedDesc.length - 1];
  if (!smallest) return { modules: [], remainderMm: len, count: 0 };
  const minWidth = smallest.defaultWidth;
  const depth = prefs.depthMm ?? median(library.map((l) => l.defaultDepth));
  const height = prefs.heightMm ?? median(library.map((l) => l.defaultHeight));

  const modules: Module[] = [];
  let cursor = 0;
  const usableEnd = len - tailReserve;

  if (prefs.cornerUnit) {
    modules.push(toModule(prefs.cornerUnit, start, ux, uy, orientationDeg, 0, depth, height, prefs.material, newId));
    cursor += prefs.cornerUnit.defaultWidth + gap;
  }

  let endCornerWidth = 0;
  if (prefs.endCornerUnit) {
    endCornerWidth = prefs.endCornerUnit.defaultWidth + gap;
  }

  while (cursor + minWidth <= usableEnd - endCornerWidth) {
    const remaining = usableEnd - cursor - endCornerWidth;
    const pick = sortedDesc.find((it) => it.defaultWidth <= remaining);
    if (!pick) break;
    modules.push(toModule(pick, start, ux, uy, orientationDeg, cursor, depth, height, prefs.material, newId));
    cursor += pick.defaultWidth + gap;
  }

  if (prefs.endCornerUnit) {
    const at = usableEnd - prefs.endCornerUnit.defaultWidth;
    if (at >= cursor) {
      modules.push(
        toModule(prefs.endCornerUnit, start, ux, uy, orientationDeg, at, depth, height, prefs.material, newId)
      );
      cursor = at + prefs.endCornerUnit.defaultWidth;
    }
  }

  return { modules, remainderMm: Math.max(0, len - cursor), count: modules.length };
}

function toModule(
  item: CatalogItem,
  start: Point2D,
  ux: number,
  uy: number,
  orientationDeg: number,
  offset: number,
  depth: number,
  height: number,
  material: string | undefined,
  newId: (prefix: string) => string
): Module {
  const usePublishedCutlist =
    item.publishedCustomCutlist && item.publishedCustomCutlist.length > 0;
  const base: Module = {
    id: newId('mod'),
    type: usePublishedCutlist ? 'custom' : item.type,
    x: start.x + ux * offset,
    y: start.y + uy * offset,
    width: item.defaultWidth,
    height,
    depth,
    thick: item.defaultThick,
    shelves: item.defaultShelves,
    drawers: item.defaultDrawers,
    material: material ?? 'mdf-18',
    orientation: orientationDeg,
    ...(item.customModuleId ? { customModuleId: item.customModuleId } : {}),
    ...(item.customPanels ? { customPanels: item.customPanels } : {}),
    ...(usePublishedCutlist ? { customPanels: item.publishedCustomCutlist } : {}),
    ...(item.publishedCustomPanelsRaw && item.publishedCustomPanelsRaw.length > 0
      ? { customPanelsRaw: item.publishedCustomPanelsRaw }
      : {}),
    ...(item.id ? { catalogItemId: item.id } : {}),
  };
  return applyCatalogModuleDefaults(item, base);
}

function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  if (s.length % 2 === 1) return s[mid] ?? 0;
  return ((s[mid - 1] ?? 0) + (s[mid] ?? 0)) / 2;
}
