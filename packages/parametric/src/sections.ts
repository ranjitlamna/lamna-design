import type { Module, Point2D, SectionPlane, Wall } from '@lamna/types';
import { isArcWall, sampleWall } from './arcs.js';

/**
 * Compute the geometry that intersects a vertical section plane.
 *
 * A section plane is defined by two plan-space endpoints (mm). The plane is
 * vertical (Z = up). We return:
 *  - `wallSegments`: each crossed wall's intersection point + the wall
 *    height range (so the elevation renderer can draw a rectangle),
 *  - `moduleSegments`: each crossed module's intersection slab,
 *  - `cameraPose`: a camera position + look-at suitable for an orthographic
 *    elevation pane.
 */
export interface SectionGeometry {
  wallSegments: Array<{ wallId: string; at: Point2D; bottom: number; top: number; thickness: number }>;
  moduleSegments: Array<{ moduleId: string; at: Point2D; bottom: number; top: number; thicknessAlongCut: number }>;
  cameraPose: {
    /** mm-space position of the camera. */
    position: { x: number; y: number; z: number };
    /** mm-space look-at point on the section plane. */
    target: { x: number; y: number; z: number };
    /** Half-width (mm) of the orthographic frustum along the plane. */
    halfW: number;
    /** Half-height (mm). */
    halfH: number;
  };
}

const DEFAULT_HEIGHT = 2700;
const CAMERA_OFFSET_MM = 5_000;

export function computeSection(
  plane: SectionPlane,
  walls: Wall[],
  modules: Module[],
  roomHeightMm: number = DEFAULT_HEIGHT
): SectionGeometry {
  const wallSegments: SectionGeometry['wallSegments'] = [];
  for (const w of walls) {
    const hit = isArcWall(w) ? arcSectionHit(plane, w) : segmentSegmentHit(plane.start, plane.end, w.start, w.end);
    if (!hit) continue;
    const partial = w.partialHeight;
    wallSegments.push({
      wallId: w.id,
      at: hit,
      bottom: partial?.bottom ?? 0,
      top: partial?.top ?? w.height ?? roomHeightMm,
      thickness: w.thickness,
    });
  }

  const moduleSegments: SectionGeometry['moduleSegments'] = [];
  for (const m of modules) {
    const corners = moduleCorners(m);
    const hits: Point2D[] = [];
    for (let i = 0; i < 4; i++) {
      const a = corners[i];
      const b = corners[(i + 1) % 4];
      if (!a || !b) continue;
      const hit = segmentSegmentHit(plane.start, plane.end, a, b);
      if (hit) hits.push(hit);
    }
    const h0 = hits[0];
    const h1 = hits[1];
    if (h0 && h1) {
      const thickness = Math.hypot(h0.x - h1.x, h0.y - h1.y);
      const at = { x: (h0.x + h1.x) / 2, y: (h0.y + h1.y) / 2 };
      moduleSegments.push({ moduleId: m.id, at, bottom: 0, top: m.height, thicknessAlongCut: thickness });
    }
  }

  const dx = plane.end.x - plane.start.x;
  const dy = plane.end.y - plane.start.y;
  const len = Math.hypot(dx, dy) || 1;
  // Normal pointing to the chosen view side.
  const sign = plane.viewDirection === 'left' ? -1 : 1;
  const nx = (dy / len) * sign;
  const ny = (-dx / len) * sign;
  const midX = (plane.start.x + plane.end.x) / 2;
  const midY = (plane.start.y + plane.end.y) / 2;
  const halfH = (roomHeightMm + 1000) / 2;
  const halfW = (len + 2000) / 2;
  const off =
    plane.clipDistanceMm != null && Number.isFinite(plane.clipDistanceMm) && plane.clipDistanceMm > 0
      ? Math.min(100_000, Math.max(500, plane.clipDistanceMm))
      : CAMERA_OFFSET_MM;

  return {
    wallSegments,
    moduleSegments,
    cameraPose: {
      position: { x: midX + nx * off, y: midY + ny * off, z: roomHeightMm / 2 },
      target: { x: midX, y: midY, z: roomHeightMm / 2 },
      halfW,
      halfH,
    },
  };
}

function moduleCorners(m: Module): Point2D[] {
  const cos = Math.cos(((m.orientation ?? 0) * Math.PI) / 180);
  const sin = Math.sin(((m.orientation ?? 0) * Math.PI) / 180);
  const w = m.width;
  const d = m.depth;
  const local: Point2D[] = [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: d },
    { x: 0, y: d },
  ];
  return local.map((p) => ({
    x: m.x + p.x * cos - p.y * sin,
    y: m.y + p.x * sin + p.y * cos,
  }));
}

function arcSectionHit(plane: SectionPlane, w: Wall): Point2D | null {
  const pts = sampleWall(w, 64);
  let best: Point2D | null = null;
  let bestD = Infinity;
  const mx = (plane.start.x + plane.end.x) / 2;
  const my = (plane.start.y + plane.end.y) / 2;
  for (let i = 0; i < pts.length - 1; i++) {
    const hit = segmentSegmentHit(plane.start, plane.end, pts[i]!, pts[i + 1]!);
    if (!hit) continue;
    const d = Math.hypot(hit.x - mx, hit.y - my);
    if (d < bestD) {
      best = hit;
      bestD = d;
    }
  }
  return best;
}

function segmentSegmentHit(p1: Point2D, p2: Point2D, p3: Point2D, p4: Point2D): Point2D | null {
  const denom = (p1.x - p2.x) * (p3.y - p4.y) - (p1.y - p2.y) * (p3.x - p4.x);
  if (Math.abs(denom) < 1e-6) return null;
  const t = ((p1.x - p3.x) * (p3.y - p4.y) - (p1.y - p3.y) * (p3.x - p4.x)) / denom;
  const u = ((p1.x - p3.x) * (p1.y - p2.y) - (p1.y - p3.y) * (p1.x - p2.x)) / denom;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { x: p1.x + t * (p2.x - p1.x), y: p1.y + t * (p2.y - p1.y) };
}
