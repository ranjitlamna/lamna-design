/**
 * Cut sizes for one interior bay. The wizard and the assembly kernel both call
 * this, so a sink, oven, or pull-out cuts the same boards in either place.
 * Shelf setback stays 60 mm until a shelf stores its own.
 */
import type { SectionContent } from './types.js';

/** Front zone taken by sliding shutters and their tracks. The wooden carcass starts behind it. */
export const SLIDING_TRACK_ZONE_MM = 100;

export function slidingTrackZoneMm(mod: {
  general?: { shutterMechanism?: string; hasShutter?: boolean };
}): number {
  if (mod.general?.hasShutter === false) return 0;
  if (mod.general?.shutterMechanism !== 'sliding') return 0;
  return SLIDING_TRACK_ZONE_MM;
}

/**
 * Depth budget for a sliding wardrobe. Overall 600 → track 100, carcass 500,
 * usable 480 once an 8 mm back in a 12 mm recess is taken out. Hinged modules
 * report the overall depth as both box and clear so callers can branch on `track`.
 */
export function slidingDepthBudget(mod: {
  depth: number;
  thick: number;
  general?: {
    shutterMechanism?: string;
    hasShutter?: boolean;
    hasBackPanel?: boolean;
    backPanelThickness?: number;
    backFixing?: string;
  };
}): { track: number; box: number; clear: number } {
  const track = slidingTrackZoneMm(mod);
  if (track <= 0) return { track: 0, box: mod.depth, clear: mod.depth };
  const box = Math.max(1, mod.depth - track);
  const hasBack = mod.general?.hasBackPanel !== false;
  const screwed = mod.general?.backFixing === 'screwed';
  const backThick = mod.general?.backPanelThickness ?? mod.thick;
  const clearance = hasBack && !screwed ? (backThick === 8 ? 20 : backThick) : 0;
  return { track, box, clear: Math.max(80, box - clearance) };
}

export const SINK_RAIL_MM = 100;
export const SINK_PLUMBING_SETBACK_MM = 150;
export const SINK_SHELF_CENTER_MM = 180;
export const OVEN_OPENING_MM = 600;
export const PULLOUT_MIN_FRONT_MM = 140;

export function sinkRailHeight(content: { railHeight?: number }): number {
  const n = content.railHeight ?? SINK_RAIL_MM;
  return Math.max(60, Math.min(180, Math.round(n)));
}

export function sinkDoorCount(content: { doorCount?: number }): number {
  const n = content.doorCount ?? 2;
  return Math.max(1, Math.min(2, Math.round(n)));
}

export function pulloutCount(content: { count?: number }): number {
  const n = content.count ?? 1;
  return Math.max(1, Math.min(3, Math.round(n)));
}

export function ovenOpeningHeight(content: { openingHeight?: number }): number {
  const n = content.openingHeight ?? OVEN_OPENING_MM;
  return Math.max(400, Math.min(900, Math.round(n)));
}

/** Centres of the two oven boards, measured from the bottom of the bay. */
export function ovenShelfCenters(bayH: number, thick: number, openingHeight?: number): { floor: number; ceiling: number } {
  const t = Math.max(1, thick);
  const want = ovenOpeningHeight({ openingHeight });
  const maxOpen = Math.max(120, bayH - 2 * t);
  const opening = Math.min(want, maxOpen);
  const spare = Math.max(0, bayH - opening - 2 * t);
  const below = spare / 2;
  return { floor: below + t / 2, ceiling: below + t + opening + t / 2 };
}

export function plumbingShelfDepth(depth: number, thick: number): number {
  return Math.max(80, depth - thick - 2 - SINK_PLUMBING_SETBACK_MM);
}

/** Oven boards sit full depth (setback 0). The 60 mm shelf default is not used. */
export function ovenShelfDepth(depth: number, thick: number): number {
  return Math.max(80, depth - thick - 2);
}

export interface PlannedRow {
  panel: string;
  width: number;
  length: number;
  copies?: number;
}

export interface PlannedBox {
  cavityWidth: number;
  boxHeight: number;
  boxDepth?: number;
}

function shelfSetbackAt(content: { setback?: number; setbacks?: number[] }, index: number): number {
  const per = content.setbacks?.[index];
  if (per != null && per >= 0) return per;
  if (content.setback != null && content.setback >= 0) return content.setback;
  return 60;
}

function doorLeafWidths(content: { count: number; widths?: number[] }, bayW: number): number[] {
  if (content.widths && content.widths.length === content.count && content.widths.every((w) => w > 0)) {
    return content.widths.slice();
  }
  const leaf = content.count <= 1 ? bayW - 2 : bayW / content.count - 2;
  return Array.from({ length: content.count }, () => leaf);
}

/**
 * Boards for one leaf. `layoutLeaf` is the zone tree (door height follows the bay).
 * A section bay keeps the older full-carcass door height.
 */
export function planLeafRows(args: {
  content: SectionContent;
  tag: string;
  bayW: number;
  bayH: number;
  depth: number;
  thick: number;
  carcassHeight: number;
  hwr: number;
  hhr: number;
  layoutLeaf: boolean;
  /** Set on sliding wardrobes: shelf and appliance boards are this clear depth, not `depth - thick - setback`. */
  clearDepth?: number;
}): { rows: PlannedRow[]; boxes: PlannedBox[] } {
  const { content: c, tag, bayW, bayH, depth, thick, carcassHeight, hwr, hhr, layoutLeaf } = args;
  const rows: PlannedRow[] = [];
  const boxes: PlannedBox[] = [];

  if (c.kind === 'shelves') {
    const kind = c.adjustable ? 'Adj Shelf' : 'Fixed Shelf';
    for (let k = 0; k < c.count; k++) {
      const explicit = c.setbacks?.[k] ?? c.setback;
      const sb = args.clearDepth != null
        ? (explicit != null && explicit >= 0 ? explicit : 0)
        : shelfSetbackAt(c, k);
      const shelfW = args.clearDepth != null ? args.clearDepth - sb : depth - thick - 2 - sb;
      rows.push({ panel: `${tag} ${kind} ${k + 1}`, width: shelfW, length: bayW - (c.adjustable ? 1 : 0) });
    }
  } else if (c.kind === 'drawers' && c.count > 0) {
    const evenH = Math.max(80, Math.floor((bayH - (c.count - 1) * 4) / c.count));
    const heights = c.heights;
    const hasCustom = Boolean(heights && heights.length === c.count && heights.every((x) => x > 0));
    for (let k = 0; k < c.count; k++) {
      const dh = hasCustom ? Math.max(80, heights![k] ?? 80) : evenH;
      rows.push({ panel: `${tag} Drawer Front ${k + 1}`, width: bayW - hwr, length: dh - hhr });
      const perDepth = c.boxDepths?.[k];
      const boxDepth = perDepth != null && perDepth > 0 ? perDepth : c.boxDepth;
      boxes.push({ cavityWidth: bayW, boxHeight: dh, boxDepth });
    }
  } else if (c.kind === 'hanging') {
    const rods = Math.max(1, c.rodCount ?? 1);
    for (let r = 0; r < rods; r++) {
      rows.push({ panel: `${tag} Hanging Rail Support ${r + 1}`, width: 100, length: 40, copies: 2 });
    }
  } else if (c.kind === 'doors' && c.count > 0) {
    const leaves = doorLeafWidths(c, bayW);
    const leafL = layoutLeaf ? bayH - 4 : carcassHeight - 4;
    for (let k = 0; k < c.count; k++) {
      rows.push({
        panel: `${tag} Door ${k + 1}`,
        width: Math.max(1, (leaves[k] ?? 1) - hwr),
        length: Math.max(1, leafL - hhr),
      });
    }
  } else if (c.kind === 'sink') {
    const rail = sinkRailHeight(c);
    const doors = sinkDoorCount(c);
    rows.push({ panel: `${tag} Sink Fascia`, width: Math.max(1, bayW - 4), length: rail });
    const leafW = doors <= 1 ? bayW - 2 : bayW / doors - 2;
    const leafL = Math.max(1, bayH - rail - 4);
    for (let k = 0; k < doors; k++) {
      rows.push({
        panel: `${tag} Door ${k + 1}`,
        width: Math.max(1, leafW - hwr),
        length: Math.max(1, leafL - hhr),
      });
    }
    if (c.plumbingShelf !== false) {
      const plumbing = args.clearDepth != null
        ? Math.max(80, args.clearDepth - SINK_PLUMBING_SETBACK_MM)
        : plumbingShelfDepth(depth, thick);
      rows.push({ panel: `${tag} Fixed Shelf 1`, width: plumbing, length: bayW });
    }
  } else if (c.kind === 'oven') {
    const board = args.clearDepth != null ? args.clearDepth : ovenShelfDepth(depth, thick);
    rows.push({ panel: `${tag} Oven shelf 1`, width: board, length: bayW });
    rows.push({ panel: `${tag} Oven shelf 2`, width: board, length: bayW });
  } else if (c.kind === 'pullout') {
    const count = pulloutCount(c);
    const evenH = Math.max(PULLOUT_MIN_FRONT_MM, Math.floor((bayH - (count - 1) * 4) / count));
    for (let k = 0; k < count; k++) {
      rows.push({
        panel: `${tag} Pull-out Front ${k + 1}`,
        width: Math.max(1, bayW - hwr),
        length: Math.max(1, evenH - hhr),
      });
      boxes.push({ cavityWidth: bayW, boxHeight: evenH });
    }
  }

  return { rows, boxes };
}
