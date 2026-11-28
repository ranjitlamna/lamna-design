import type { LeaderNote, AngularDimension, FloorTiling, DraftArc, DraftEntity, Dimension, Module, Point2D, SectionPlane, Wall } from '@lamna/types';
import { lCornerExtents, lCornerPlanPoints } from './carcassConstruction.js';
import { sampleSpline } from './spline.js';
import { sampleWall } from './arcs.js';
import { wallPlanBand } from './openingSetout.js';
import type { DecorInstance } from '@lamna/types';
import { catalogFurnitureOutline } from './furniture.js';

/** Paper millimetres for a world length drawn at a true scale (1:50 → 5000 mm = 100 mm). */
export function paperMillimetresAtScale(worldMm: number, scale: number): number {
  if (!(scale > 0)) return 0;
  return worldMm / scale;
}

export const PLAN_VIEW_PAD_MM = 6;
export const PLAN_VIEW_HEADER_MM = 4;

export interface PlanScaleDecision {
  /** Paper millimetres per world millimetre. */
  mmPerWorldMm: number;
  notation: 'NTS' | `SCALE 1:${number}`;
  fitsRequestedScale: boolean;
}

/**
 * One world-to-paper transform. A requested scale is used only when the
 * geometry fits the viewport. Otherwise the view is fitted and marked NTS
 * so the printed label cannot claim 1:50 for a fit-to-box drawing.
 */
export function planDrawScale(input: {
  worldWidthMm: number;
  worldHeightMm: number;
  viewWidthMm: number;
  viewHeightMm: number;
  requestedScale: number;
}): PlanScaleDecision {
  const innerW = Math.max(1, input.viewWidthMm - PLAN_VIEW_PAD_MM * 2);
  const innerH = Math.max(1, input.viewHeightMm - PLAN_VIEW_PAD_MM * 2 - PLAN_VIEW_HEADER_MM);
  const ww = Math.max(1, input.worldWidthMm);
  const hh = Math.max(1, input.worldHeightMm);
  const requested = input.requestedScale > 0 ? 1 / input.requestedScale : 0;
  const fits =
    requested > 0 && ww * requested <= innerW + 0.5 && hh * requested <= innerH + 0.5;
  if (fits) {
    return {
      mmPerWorldMm: requested,
      notation: `SCALE 1:${input.requestedScale}`,
      fitsRequestedScale: true,
    };
  }
  return {
    mmPerWorldMm: Math.min(innerW / ww, innerH / hh),
    notation: 'NTS',
    fitsRequestedScale: false,
  };
}

type PlanModule = Pick<Module, 'x' | 'y' | 'width' | 'depth' | 'orientation' | 'catalogItemId'> &
  Partial<Pick<Module, 'type' | 'massingProfile' | 'massingPitchDeg' | 'massingRollDeg' | 'importMeshGeometry'>>;

export function modulePlanPoint(mod: Pick<Module, 'x' | 'y' | 'orientation'>, x: number, y: number): Point2D {
  const rad = ((mod.orientation ?? 0) * Math.PI) / 180;
  const c = Math.cos(rad), s = Math.sin(rad);
  return { x: mod.x + x * c - y * s, y: mod.y + x * s + y * c };
}

function planRectangle(mod: PlanModule, left: number, top: number, right: number, bottom: number): Point2D[] {
  return [[left, top], [right, top], [right, bottom], [left, bottom]]
    .map(([x, y]) => modulePlanPoint(mod, x!, y!));
}

/** Four corners of the enclosing box, measured from the cabinet's back-left origin. */
export function modulePlanCorners(mod: PlanModule): Point2D[] {
  const ext = lCornerExtents(mod);
  return planRectangle(mod, 0, 0, ext?.spanX ?? mod.width, ext?.spanY ?? mod.depth);
}

/** Custom UVs are centred in the model. Plan groups are anchored at the back-left corner. */
export function localModuleOutline(mod: PlanModule): number[] | null {
  const profile = mod.massingProfile?.uvPoints;
  if (mod.type === 'massing' && !mod.importMeshGeometry && !mod.massingPitchDeg && !mod.massingRollDeg && profile && profile.length >= 3) {
    return profile.flatMap(p => [mod.width / 2 + p.u, mod.depth / 2 + p.v]);
  }
  return lCornerPlanPoints(mod);
}

/** Exterior outline used for drawings, sections and physical envelopes. */
export function modulePlanOutline(mod: PlanModule): Point2D[] {
  const outline = localModuleOutline(mod);
  if (!outline) return modulePlanCorners(mod);
  const points: Point2D[] = [];
  for (let i = 0; i < outline.length; i += 2) points.push(modulePlanPoint(mod, outline[i]!, outline[i + 1]!));
  return points;
}

/** Convex, non-overlapping rectangles for interference checks and worktop unions. */
export function modulePlanRectangles(mod: PlanModule): Point2D[][] {
  const ext = lCornerExtents(mod);
  if (!ext) return [modulePlanCorners(mod)];
  return [planRectangle(mod, 0, 0, ext.spanX, ext.leg), planRectangle(mod, 0, ext.leg, ext.leg, ext.spanY)];
}

export function planExtents(room: {
  walls: Array<Pick<Wall, 'start' | 'end' | 'shape' | 'arc'>>;
  modules?: Array<{ x: number; y: number; width: number; depth: number; orientation?: number }>;
}): { minX: number; minY: number; width: number; height: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const add = (x: number, y: number) => {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  };
  for (const wall of room.walls) {
    const outline = wall.shape === 'arc' ? sampleWall({ id: '', thickness: 1, height: 1, ...wall }, 96) : [wall.start, wall.end];
    for (const p of outline) add(p.x, p.y);
  }
  for (const mod of room.modules ?? []) {
    for (const p of modulePlanCorners(mod)) add(p.x, p.y);
  }
  if (!Number.isFinite(minX)) return { minX: 0, minY: 0, width: 1, height: 1 };
  return { minX, minY, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY) };
}

/** Printed wall faces can extend beyond the model axes, especially at mitred corners. */
export function dimensionEndpoints(dim: Dimension) {
  const dx = dim.end.x - dim.start.x, dy = dim.end.y - dim.start.y;
  const length = Math.hypot(dx, dy);
  if (!length) return undefined;
  const factor = (dim.offset ?? 200) / length;
  return {
    start: { x: dim.start.x - dy * factor, y: dim.start.y + dx * factor },
    end: { x: dim.end.x - dy * factor, y: dim.end.y + dx * factor },
    length,
  };
}

/** Callout geometry in plan millimetres. The same line breaks are used on screen and in both issue formats. */
export function leaderNoteLayout(note: LeaderNote) {
  const { anchor, textPos } = note;
  const dx = textPos.x - anchor.x, dy = textPos.y - anchor.y;
  const length = Math.hypot(dx, dy);
  const ux = length ? dx / length : 0, uy = length ? dy / length : 0;
  const head = Math.min(length, 120);
  const left = { x: anchor.x + ux * head - uy * head * 5 / 12, y: anchor.y + uy * head + ux * head * 5 / 12 };
  const right = { x: anchor.x + ux * head + uy * head * 5 / 12, y: anchor.y + uy * head - ux * head * 5 / 12 };
  const lines = note.text.split(/\r?\n/).flatMap(paragraph =>
    paragraph.match(/.{1,36}(?:\s+|$)|.{1,36}/gu)?.map(line => line.trimEnd()) ?? ['']);
  const width = Math.max(220, ...lines.map(line => Array.from(line).length * 70 + 40));
  const height = lines.length * 132 + 40;
  const box = { x: textPos.x - 20, y: textPos.y - 90, width, height };
  return { left, right, lines, box };
}

/** Clockwise angle in editor coordinates, shared by the canvas and issued drawings. */
export function angularDimensionGeometry(dim: AngularDimension) {
  const { vertex, from, to } = dim;
  const direction = (p: Point2D) => Math.atan2(p.y - vertex.y, p.x - vertex.x) * 180 / Math.PI;
  const startAngle = direction(from);
  const endAngle = direction(to);
  const radius = dim.radius ?? 600;
  const arc: DraftArc = { id: dim.id, kind: 'arc', center: vertex, radius, startAngle, endAngle };
  const sweep = draftArcSweep(arc);
  const bisector = (startAngle + sweep / 2) * Math.PI / 180;
  const labelPoint = { x: vertex.x + (radius + 200) * Math.cos(bisector),
    y: vertex.y + (radius + 200) * Math.sin(bisector) };
  const defined = (from.x !== vertex.x || from.y !== vertex.y) && (to.x !== vertex.x || to.y !== vertex.y);
  return { arc, sweep, defined, labelPoint, text: dim.label ?? `${sweep.toFixed(1)}°` };
}

/** Positive sweep in the editor's Y-down plan coordinates. */
export function draftArcSweep(arc: DraftArc): number {
  const delta = arc.endAngle - arc.startAngle;
  return Math.abs(delta) >= 360 ? 360 : (delta % 360 + 360) % 360;
}

export function draftPlanPoints(d: DraftEntity): Point2D[] {
  if (d.kind === 'line') return [d.start, d.end];
  if (d.kind === 'polyline') return d.points;
  if (d.kind === 'spline') return sampleSpline(d.points, d.resolution);
  const angles = d.kind === 'circle' ? [0, 90, 180, 270] : [
    d.startAngle, d.endAngle,
    ...[0,90,180,270].filter(a => ((a - d.startAngle) % 360 + 360) % 360 <= draftArcSweep(d)),
  ];
  return angles.map(a => ({ x: d.center.x + d.radius * Math.cos(a * Math.PI / 180),
    y: d.center.y + d.radius * Math.sin(a * Math.PI / 180) }));
}

export function drawingPlanExtents(room: { setoutDatum?: { position: Point2D }; decor?: DecorInstance[]; walls: Wall[]; modules: Module[]; dimensions?: Dimension[]; angularDims?: AngularDimension[]; leaders?: LeaderNote[]; drafts?: DraftEntity[]; floorTilings?: FloorTiling[]; sectionPlanes?: SectionPlane[] }) {
  const bounds = planExtents(room);
  let { minX, minY } = bounds;
  let maxX = minX + bounds.width, maxY = minY + bounds.height;
  const datum = room.setoutDatum?.position ?? (!room.walls.length && room.decor?.length ? { x: 0, y: 0 } : undefined);
  if (datum) {
    minX = Math.min(minX, datum.x); minY = Math.min(minY, datum.y);
    maxX = Math.max(maxX, datum.x); maxY = Math.max(maxY, datum.y);
  }
  for (const position of (room.decor ?? []).flatMap(item => [item.position, ...catalogFurnitureOutline(item)])) {
    minX = Math.min(minX, position.x); minY = Math.min(minY, position.y);
    maxX = Math.max(maxX, position.x); maxY = Math.max(maxY, position.y);
  }
  for (const plane of room.sectionPlanes ?? []) {
    if (plane.hidden) continue;
    for (const p of [plane.start, plane.end]) {
      minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
    }
  }
  for (const wall of room.walls) {
    for (const p of wallPlanBand(wall, room.walls)) {
      minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
    }
  }
  for (const dim of room.dimensions ?? []) {
    const line = dimensionEndpoints(dim);
    if (dim.hidden || !line) continue;
    for (const p of [dim.start, dim.end, line.start, line.end]) {
      minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
    }
  }
  for (const note of room.leaders ?? []) {
    if (note.hidden) continue;
    const { left, right, box } = leaderNoteLayout(note);
    for (const p of [note.anchor, left, right, box, { x: box.x + box.width, y: box.y + box.height }]) {
      minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
    }
  }
  for (const dim of room.angularDims ?? []) {
    if (dim.hidden) continue;
    const { arc, labelPoint, defined } = angularDimensionGeometry(dim);
    if (!defined) continue;
    for (const p of [dim.vertex, dim.from, dim.to, labelPoint, ...draftPlanPoints(arc)]) {
      minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
    }
  }
  for (const tile of room.floorTilings ?? []) {
    if (tile.hidden) continue;
    for (const p of tile.polygon) {
      minX = Math.min(minX,p.x); minY = Math.min(minY,p.y);
      maxX = Math.max(maxX,p.x); maxY = Math.max(maxY,p.y);
    }
  }
  for (const d of room.drafts ?? []) {
    if (d.hidden) continue;
    for (const p of draftPlanPoints(d)) {
      minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
    }
  }
  return { minX, minY, width: maxX - minX, height: maxY - minY };
}
