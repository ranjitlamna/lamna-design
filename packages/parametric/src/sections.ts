import type { Module, Point2D, SectionPlane, Wall, ModuleStyle, Space } from '@lamna/types';
import { moduleCarcassCenterYMm } from './cabinetStack.js';
import { modulePlanOutline } from './planDrawScale.js';
import { cutIntervals } from './sectionCut.js';
import { wallSolidSpans } from './wallSolids.js';
import { wallPlanBand } from './openingSetout.js';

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
  wallSegments: Array<{ wallId: string; layerIndex?: number; at: Point2D; bottom: number; top: number; thickness: number }>;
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

export function sectionWallCuts(start: Point2D, end: Point2D, walls: Wall[], doors: Space['doors'] = [], windows: Space['windows'] = []) {
  return walls.flatMap(wall => {
    const layers = wall.layers ?? [];
    const thickness = layers.reduce((sum, layer) => sum + layer.thickness, 0) || wall.thickness;
    let face = -1;
    const bands = layers.map((layer, layerIndex) => {
      const lo = face;
      face += 2 * layer.thickness / thickness;
      return { lo, hi: face, layerIndex };
    });
    const faces = bands.length ? bands : [{ lo: -1, hi: 1, layerIndex: undefined }];
    return wallSolidSpans(wall, doors, windows).flatMap(part => faces.flatMap(({ lo, hi, layerIndex }) => {
      const polygon = wallPlanBand(wall, walls, part.start, part.end, thickness, lo, hi);
      return cutIntervals(start, end, polygon).map(([from, to]) => ({
        wallId: wall.id, layerIndex, from, to, bottom: part.bottom, top: part.top,
      }));
    }));
  });
}

export function computeSection(
  plane: SectionPlane,
  walls: Wall[],
  modules: Module[],
  roomHeightMm: number = DEFAULT_HEIGHT,
  styles: ModuleStyle[] = [],
  doors: Space['doors'] = [],
  windows: Space['windows'] = [],
): SectionGeometry {
  const span = Math.hypot(plane.end.x - plane.start.x, plane.end.y - plane.start.y);
  const wallSegments = sectionWallCuts(plane.start, plane.end, walls, doors, windows).map(cut => {
    const t = (cut.from + cut.to) / (2 * span);
    return {
      wallId: cut.wallId, layerIndex: cut.layerIndex, bottom: cut.bottom, top: cut.top, thickness: cut.to - cut.from,
      at: { x: plane.start.x + (plane.end.x - plane.start.x) * t, y: plane.start.y + (plane.end.y - plane.start.y) * t },
    };
  });
  const moduleSegments: SectionGeometry['moduleSegments'] = [];
  for (const m of modules) {
    if (m.hidden) continue;
    const bottom = moduleCarcassCenterYMm(m, styles.find(style => style.moduleId === m.id)) - m.height / 2;
    for (const [lo, hi] of cutIntervals(plane.start, plane.end, modulePlanOutline(m))) {
      const t = (lo + hi) / (2 * span);
      const at = { x: plane.start.x + (plane.end.x - plane.start.x) * t,
        y: plane.start.y + (plane.end.y - plane.start.y) * t };
      moduleSegments.push({ moduleId: m.id, at, bottom, top: bottom + m.height, thicknessAlongCut: hi - lo });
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
