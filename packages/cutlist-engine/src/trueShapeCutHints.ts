/**
 * True-shape common-line and stay-down tab hints (PROD-1234 extension).
 *
 * v1: axis-aligned placements only — detects shared edges between neighbours
 * and suggests bridge tabs on small / narrow parts for CNC stay-down.
 */
import type { PlacedRect } from './nesting.js';

export interface CommonLineSegment {
  axis: 'x' | 'y';
  /** Cut line offset along the axis perpendicular to the segment. */
  positionMm: number;
  spanStartMm: number;
  spanEndMm: number;
  panelIds: [string, string];
  sharedLengthMm: number;
}

export interface CutTabHint {
  axis: 'x' | 'y';
  /** Cut line position (same convention as guillotine cuts). */
  positionMm: number;
  /** Position along the cut span where the tab sits. */
  atMm: number;
  widthMm: number;
  purpose: 'stay-down' | 'bridge';
  panelId: string;
}

export interface TrueShapeBoardCutHints {
  commonLines: CommonLineSegment[];
  tabs: CutTabHint[];
}

export interface TrueShapeCutHintOptions {
  toleranceMm?: number;
  tabWidthMm?: number;
  /** Parts with shorter side below this get stay-down tabs on outer edges. */
  smallPartMaxSideMm?: number;
  maxTabsPerPanel?: number;
}

const DEFAULT_OPTS: Required<TrueShapeCutHintOptions> = {
  toleranceMm: 0.75,
  tabWidthMm: 8,
  smallPartMaxSideMm: 280,
  maxTabsPerPanel: 2,
};

function overlap1d(a0: number, a1: number, b0: number, b1: number): number {
  const start = Math.max(a0, b0);
  const end = Math.min(a1, b1);
  return Math.max(0, end - start);
}

function nearlyEqual(a: number, b: number, tol: number): boolean {
  return Math.abs(a - b) <= tol;
}

/** Find shared straight edges between placed rectangles (common-line candidates). */
export function findCommonLineSegments(
  placed: PlacedRect[],
  toleranceMm = DEFAULT_OPTS.toleranceMm,
): CommonLineSegment[] {
  const out: CommonLineSegment[] = [];
  for (let i = 0; i < placed.length; i++) {
    const a = placed[i]!;
    for (let j = i + 1; j < placed.length; j++) {
      const b = placed[j]!;

      if (nearlyEqual(a.x + a.w, b.x, toleranceMm) || nearlyEqual(b.x + b.w, a.x, toleranceMm)) {
        const yOverlap = overlap1d(a.y, a.y + a.h, b.y, b.y + b.h);
        if (yOverlap > toleranceMm) {
          const pos = nearlyEqual(a.x + a.w, b.x, toleranceMm) ? a.x + a.w : b.x + b.w;
          const spanStart = Math.max(a.y, b.y);
          const spanEnd = Math.min(a.y + a.h, b.y + b.h);
          out.push({
            axis: 'y',
            positionMm: pos,
            spanStartMm: spanStart,
            spanEndMm: spanEnd,
            panelIds: [a.panelId, b.panelId],
            sharedLengthMm: yOverlap,
          });
        }
      }

      if (nearlyEqual(a.y + a.h, b.y, toleranceMm) || nearlyEqual(b.y + b.h, a.y, toleranceMm)) {
        const xOverlap = overlap1d(a.x, a.x + a.w, b.x, b.x + b.w);
        if (xOverlap > toleranceMm) {
          const pos = nearlyEqual(a.y + a.h, b.y, toleranceMm) ? a.y + a.h : b.y + b.h;
          const spanStart = Math.max(a.x, b.x);
          const spanEnd = Math.min(a.x + a.w, b.x + b.w);
          out.push({
            axis: 'x',
            positionMm: pos,
            spanStartMm: spanStart,
            spanEndMm: spanEnd,
            panelIds: [a.panelId, b.panelId],
            sharedLengthMm: xOverlap,
          });
        }
      }
    }
  }
  return out;
}

function isSmallPart(p: PlacedRect, maxSide: number): boolean {
  return Math.min(p.w, p.h) <= maxSide;
}

/** Bridge tabs on common lines; stay-down tabs centred on small parts' long edges. */
export function suggestCutTabs(
  placed: PlacedRect[],
  board: { width: number; length: number },
  commonLines: CommonLineSegment[],
  opts: TrueShapeCutHintOptions = {},
): CutTabHint[] {
  const o = { ...DEFAULT_OPTS, ...opts };
  const tabs: CutTabHint[] = [];

  for (const line of commonLines) {
    if (line.sharedLengthMm < o.tabWidthMm * 2) continue;
    const mid = (line.spanStartMm + line.spanEndMm) / 2;
    tabs.push({
      axis: line.axis,
      positionMm: line.positionMm,
      atMm: mid - o.tabWidthMm / 2,
      widthMm: o.tabWidthMm,
      purpose: 'bridge',
      panelId: line.panelIds[0],
    });
  }

  for (const p of placed) {
    if (!isSmallPart(p, o.smallPartMaxSideMm)) continue;
    let added = 0;
    const longIsX = p.w >= p.h;
    const candidates: Array<{ axis: 'x' | 'y'; position: number; at: number }> = longIsX
      ? [
          { axis: 'y', position: p.x + p.w / 2, at: p.y },
          { axis: 'y', position: p.x + p.w / 2, at: p.y + p.h - o.tabWidthMm },
        ]
      : [
          { axis: 'x', position: p.y + p.h / 2, at: p.x },
          { axis: 'x', position: p.y + p.h / 2, at: p.x + p.w - o.tabWidthMm },
        ];
    for (const c of candidates) {
      if (added >= o.maxTabsPerPanel) break;
      const onSheetEdge =
        (c.axis === 'y' && (nearlyEqual(c.at, 0, o.toleranceMm) || nearlyEqual(c.at + o.tabWidthMm, board.width, o.toleranceMm))) ||
        (c.axis === 'x' && (nearlyEqual(c.at, 0, o.toleranceMm) || nearlyEqual(c.at + o.tabWidthMm, board.length, o.toleranceMm)));
      if (!onSheetEdge && longIsX) continue;
      tabs.push({
        axis: c.axis,
        positionMm: c.position,
        atMm: c.at,
        widthMm: o.tabWidthMm,
        purpose: 'stay-down',
        panelId: p.panelId,
      });
      added += 1;
    }
  }

  return tabs;
}

export function buildTrueShapeBoardCutHints(
  placed: PlacedRect[],
  board: { width: number; length: number },
  opts: TrueShapeCutHintOptions = {},
): TrueShapeBoardCutHints {
  const commonLines = findCommonLineSegments(placed, opts.toleranceMm ?? DEFAULT_OPTS.toleranceMm);
  const tabs = suggestCutTabs(placed, board, commonLines, opts);
  return { commonLines, tabs };
}
