import type { SheetViewport, Space, Wall } from '@lamna/types';
import { lightingPlanExtents } from './lightingSetout.js';
import { wallLength } from './arcs.js';
import { drawingPlanExtents, planDrawScale, planExtents } from './planDrawScale.js';
import { modulePlanCenter } from './worktop.js';

export function pickElevationWall(room: Pick<Space, 'walls'>, wallId?: string) {
  if (wallId !== undefined) return room.walls.find(wall => wall.id === wallId);
  return room.walls.reduce<Wall | undefined>((best, wall) =>
      !best || wallLength(wall) > wallLength(best) ? wall : best, undefined);
}

export function elevationPaperLayout(wall: Wall, width: number, height: number, scale: number) {
  const notesWidth = Math.min(90, width / 3);
  const usableHeight = height - 14;
  const bandHeight = usableHeight >= 56 ? (usableHeight - 4) / 2 : undefined;
  const decision = planDrawScale({
    worldWidthMm: wallLength(wall), worldHeightMm: wall.height || 2700,
    viewWidthMm: bandHeight === undefined ? width : Math.max(10, width - notesWidth - 10),
    viewHeightMm: bandHeight === undefined ? height : Math.max(8, bandHeight - 14),
    requestedScale: scale,
  });
  return { decision, notesWidth, bandHeight };
}

export function sectionPaperLayout(room: Space, planeId: string | undefined, width: number, height: number, scale: number) {
  const plane = room.sectionPlanes?.find(section => section.id === planeId);
  const bounds = planExtents(room);
  const first = room.modules.find(mod => !mod.hidden);
  const autoY = first ? modulePlanCenter(first).y : bounds.minY + bounds.height / 2;
  // With world Y up in the preview camera, its screen-right axis points
  // towards the authored start when viewing from the right of the cut.
  const reversed = plane?.viewDirection === 'right';
  const start = (reversed ? plane?.end : plane?.start) ?? { x: bounds.minX, y: autoY };
  const end = (reversed ? plane?.start : plane?.end) ?? { x: bounds.minX + bounds.width, y: autoY };
  const span = Math.hypot(end.x - start.x, end.y - start.y);
  const wallH = Math.max(...room.walls.map(wall => wall.height));
  const notesWidth = Math.min(90, width / 3);
  const decision = planDrawScale({
    worldWidthMm: span, worldHeightMm: wallH, viewWidthMm: width - notesWidth - 6,
    viewHeightMm: height - 12, requestedScale: scale,
  });
  return { plane, autoY, start, end, span, wallH, notesWidth, decision };
}

/** Report the actual main projection on paper, including space reserved for installation notes. */
export function workingViewScale(view: SheetViewport, room?: Space): string | undefined {
  const { kind, width, height, scale = 50 } = view;
  if (kind === 'assembly') return room?.modules.some(mod => mod.id === view.moduleId) ? '1:' + scale : 'NTS';
  if (kind !== 'plan' && kind !== 'elevation' && kind !== 'section') return undefined;
  if (!room?.walls.length) return 'NTS';
  let decision;
  if (kind === 'elevation') {
    const wall = pickElevationWall(room, view.wallId);
    if (!wall) return 'NTS';
    decision = elevationPaperLayout(wall, width, height, scale).decision;
  } else if (kind === 'section') {
    const section = sectionPaperLayout(room, view.sectionPlaneId, width, height, scale);
    if (!section.span) return 'NTS';
    decision = section.decision;
  } else {
    const extents = view.lightingPlan ? lightingPlanExtents(room) : drawingPlanExtents(room);
    decision = planDrawScale({ worldWidthMm: extents.width, worldHeightMm: extents.height,
      viewWidthMm: width, viewHeightMm: height, requestedScale: scale });
  }
  return decision.fitsRequestedScale ? '1:' + scale : 'NTS';
}
