import { componentFittingIssue } from "./componentFittingCompatibility.js";
import { selectedRunnerIssue } from './placementWarnings.js';
import { productionRoom } from './workscope.js';
import type { Module, Point2D, Space } from '@lamna/types';
import polygonClipping, { type Pair } from 'polygon-clipping';
import { modulePlanOutline, modulePlanRectangles } from './planDrawScale.js';
import { moduleCarcassCenterYMm, wallMounted } from './cabinetStack.js';
import { drawingUnitNumbers } from './drawingRegister.js';
import { drawingUnitLabel } from './schedules.js';
import { firstDrawingOpeningIssue } from './openingSetout.js';
import { doorSwingGeometry } from './doorSwing.js';
import { sampleWall, wallPointAtDistance } from './arcs.js';
import { wallSolids, wallChordPlanCorners } from './wallSolids.js';
import { supportsWorktop, buildWorktopFromModules, matchesCutoutTemplate } from './worktop.js';
import { isLCornerModule, lCornerExtents, isSlidingWardrobe, shelfLayout, slidingWardrobeLayout, splitBackJoint } from './carcassConstruction.js';
import { unresolvedHardwareMessages } from './parityPilot.js';
import { wardrobeBoard } from './wardrobeBoard.js';
import { slidingKitSku } from './issueEnvelope.js';
import { roomPolygon } from './roomPolygon.js';
import { enclosingRoomPerimeter, ROOM_WALL_JOIN_MM } from './roomPerimeter.js';
import { resolveAllPanels, placedPanelEnvironment } from './customModuleExpr.js';
import { isSensysCupBore, moduleFittingPlacements, sensysArticle } from './manufacturerFittings.js';
import { panelsOf } from './panelsOf.js';

// Separating-axis test on convex rectangles. Shared faces are valid cabinet joints.
function overlap(a: Point2D[], b: Point2D[]): boolean {
  for (const rect of [a, b]) {
    for (let i = 0; i < rect.length; i++) {
      const next = rect[(i + 1) % rect.length]!;
      const dx = next.x - rect[i]!.x, dy = next.y - rect[i]!.y;
      const len = Math.hypot(dx, dy);
      if (!len) return false;
      const project = (p: Point2D) => (-dy * p.x + dx * p.y) / len;
      const aa = a.map(project), bb = b.map(project);
      if (Math.min(Math.max(...aa), Math.max(...bb)) - Math.max(Math.min(...aa), Math.min(...bb)) <= 0.5) return false;
    }
  }
  return true;
}

function cabinetVolume(m: Module) {
  const mid = moduleCarcassCenterYMm(m);
  return { rectangles: modulePlanRectangles(m), low: mid - m.height / 2, high: mid + m.height / 2 };
}

export function cabinetConflicts(room: Space, candidate: Module, others: Module[] = room.modules): string[] {
  const m = cabinetVolume(candidate);
  const issues: string[] = [];
  const ceilingIssue = cabinetCeilingIssue(room, candidate);
  if (ceilingIssue) issues.push(ceilingIssue);
  for (const other of others) {
    if (other.id === candidate.id || other.hidden || other.type === 'massing' || candidate.excludedFromProduction || other.excludedFromProduction) continue;
    const o = cabinetVolume(other);
    if (m.low < o.high - 0.5 && m.high > o.low + 0.5 && m.rectangles.some(a => o.rectangles.some(b => overlap(a, b)))) {
      issues.push(`${candidate.id} overlaps ${other.id}`);
    }
  }
  const openings = [...(room.doors ?? []).map(door => ({ opening: door, door, sill: 0 })),
    ...(room.windows ?? []).map(window => ({ opening: window, door: undefined, sill: window.sillHeight ?? 900 }))];
  for (const { opening, door, sill } of openings) {
    const wall = room.walls.find(w => w.id === opening.wallId);
    if (!wall || opening.hidden || m.low >= sill + opening.height || m.high <= sill) continue;
    const start = wallPointAtDistance(wall, opening.position);
    const end = wallPointAtDistance(wall, opening.position + opening.width);
    const angle = Math.atan2(end.y - start.y, end.x - start.x);
    const reach = wall.thickness / 2 + 2;
    const edge = (p: Point2D, side: number) => ({ x: p.x - side * reach * Math.sin(angle), y: p.y + side * reach * Math.cos(angle) });
    const jamb = [edge(start,-1), edge(end,-1), edge(end,1), edge(start,1)];
    if (m.rectangles.some(rect => overlap(rect, jamb))) {
      issues.push(`${candidate.id} obstructs opening ${opening.id}`);
    } else if (door && m.rectangles.some(rect => overlap(rect, doorSwingGeometry(door, wall, room.walls).sector))) {
      issues.push(`${candidate.id} obstructs door swing ${door.id}`);
    }
  }
  return issues;
}

/** Trace one closed boundary independently of wall storage order or direction. */
export function closedRoomBoundary(room: Pick<Space, 'walls'>): Pair[] | null {
  const walls = room.walls.filter(w => !w.hidden);
  if (walls.length < 3) return null;
  const near = (a: Point2D, b: Point2D) => Math.hypot(a.x - b.x, a.y - b.y) <= ROOM_WALL_JOIN_MM;
  const remaining = new Set(walls.slice(1));
  const first = walls[0]!;
  const outline = (w: typeof first) => w.shape === 'arc' ? sampleWall(w, 96) : [w.start, w.end];
  const points = outline(first).slice(0, -1);
  let cursor = first.end;
  while (remaining.size) {
    const adjacent = [...remaining].filter(w => near(w.start, cursor) || near(w.end, cursor));
    if (adjacent.length !== 1) return enclosingRoomPerimeter(walls)?.map(p => [p.x, p.y]) ?? null;
    const next = adjacent[0]!;
    const forward = near(next.start, cursor);
    const line = outline(next);
    if (!forward) line.reverse();
    points.push(...line.slice(0, -1));
    cursor = forward ? next.end : next.start;
    remaining.delete(next);
  }
  return near(cursor, first.start) ? points.map(p => [p.x, p.y]) : null;
}

export function falseCeilingHeightMm(room: Pick<Space, 'walls' | 'falseCeiling'>): number {
  const highestWall = room.walls.reduce((h, wall) => Math.max(h, wall.height), 0) || 2700;
  return Math.max(0, highestWall - (room.falseCeiling?.dropMm ?? 0));
}

export function falseCeilingPolygon(room: Pick<Space, 'walls' | 'falseCeiling'>): Point2D[] {
  if (!room.falseCeiling?.enabled) return [];
  return room.falseCeiling.polygon ?? closedRoomBoundary(room)?.map(([x,y]) => ({ x, y })) ?? roomPolygon(room);
}

/** Check the drawn bulkhead footprint, including L-shaped cabinets and local drops. */
export function cabinetCeilingIssue(room: Space, mod: Module): string | undefined {
  if (!room.falseCeiling?.enabled || !wallMounted(mod)) return;
  const bottom = mod.mountBottomMm ?? 1400, top = bottom + mod.height;
  const ceiling = falseCeilingHeightMm(room);
  if (top <= ceiling || bottom > ceiling) return;
  const region = falseCeilingPolygon(room).map(({ x, y }): Pair => [x, y]);
  if (region.length < 3) return;
  const crosses = modulePlanRectangles(mod).some(rect =>
    polygonClipping.intersection([rect.map(({ x, y }): Pair => [x, y])], [region]).length > 0);
  if (!crosses) return;
  const number = drawingUnitNumbers(room).get(mod.id);
  const mark = number === undefined ? mod.id : drawingUnitLabel(number);
  return `${mark} top ${top} mm crosses the false ceiling at ${ceiling} mm by ${Number((top - ceiling).toFixed(3))} mm.`;
}

function cabinetFrontGeometryIssue(room: Space, m: Module): string | undefined {
  if (m.customPanelsRaw?.length) {
    try { resolveAllPanels(m.customPanelsRaw, placedPanelEnvironment(m), true); }
    catch (e) { return m.id + ': ' + (e instanceof Error ? e.message : 'Invalid panel formula'); }
  }
  if (isLCornerModule(m) && !lCornerExtents(m))
    return m.id + ': corner cabinet cannot fit both legs. Increase its width or return depth before issue.';
  const style = room.moduleStyles?.find(s => s.moduleId === m.id);
  const refs = (m.catalogAccessoryRefs ?? []).filter(ref => sensysArticle({
    catalogItemId:ref.catalogItemId,sku:ref.hardwareSku,brand:ref.hardwareVariant?.brand}));
  if (refs.length) {
    const solids = panelsOf(m,undefined,{style});
    const placed = moduleFittingPlacements(refs,solids);
    const overlap = placed.some((p,i) => placed.slice(i+1).some(q =>
      p.frontKey === q.frontKey && Math.hypot(p.cupX-q.cupX,p.cupY-q.cupY) < 35));
    if (overlap) return m.id+' has overlapping Sensys hinge cups.';
    for (const ref of refs) {
      const mounts = moduleFittingPlacements([ref],solids);
      const sku = mounts[0]?.sku ?? ref.hardwareSku ?? ref.catalogItemId;
      if (mounts.length !== (ref.qty ?? 1)) return m.id+' needs a valid shutter datum for every '+sku+' hinge.';
      const v = ref.hardwareVariant;
      if (!v?.documentDigest) continue;
      if (v.datum !== 'shutter-back-cup-centre-inward-up-mm' || v.face !== 'B' ||
        !v.holes?.some(h => isSensysCupBore(sku, h))) {
        return m.id+' requires a signed '+sku+' cup-centre hole table on the shutter back.';
      }
      for (const p of mounts) {
        const door = solids.find(s=>s.id===p.panelId)!;
        if (v.targetPart !== door.name || (v.handedness !== 'either' && v.handedness !== (p.right?'right':'left'))) {
          return m.id+' '+sku+' signed part or hand differs from its assigned shutter.';
        }
        if (v.holes.some(h => {
          const x=p.cupX+(p.right?-h.xMm:h.xMm), y=p.cupY+h.yMm, radius=h.diameterMm/2;
          return x<radius || x>door.width-radius || y<radius || y>door.length-radius || h.depthMm>door.thick;
        })) return m.id+' '+sku+' signed hole table extends outside its assigned shutter.';
      }
    }
  }
  if (isSlidingWardrobe(m) && !slidingWardrobeLayout(m, style?.revealMm))
    return m.id + ': the sliding opening cannot fit the doors. Export is blocked.';
}

export function firstDrawingGeometryIssue(rooms: Space[]): string | undefined {
  const opening = firstDrawingOpeningIssue(rooms);
  if (opening) return opening;
  for (const room of rooms) {
    const ids = new Set(room.modules.map(mod => mod.id));
    for (const top of room.worktops ?? []) {
      if (!top.hidden && top.sourceModuleIds?.some(id => !ids.has(id))) {
        return room.name + ' • Worktop ' + top.id + ' has a support outside the order. Include its supporting cabinets or rebuild the worktop for the accepted layout.';
      }
    }
    for (const mod of room.modules ?? []) {
      if (mod.csgOps?.some(op => op.toolRef.kind === 'module' && !ids.has(op.toolRef.entityId))) {
        return room.name + ' • Cabinet ' + mod.id + ' uses a modelling tool outside the order. Resolve its boolean geometry before issuing.';
      }
      const shape = cabinetFrontGeometryIssue(room, mod);
      if (shape) return room.name + ' • ' + shape;
      const runner = componentFittingIssue(mod) ?? selectedRunnerIssue(mod);
      if (runner) {
        const number = drawingUnitNumbers(room).get(mod.id);
        return room.name + ' • ' + (number ? drawingUnitLabel(number) : mod.id) + ' • ' + runner;
      }
      const message = cabinetCeilingIssue(room, mod);
      if (message) return room.name + ' • ' + message;
    }
  }
}

export function cabinetOutsideBoundary(candidate: Module, boundary: Pair[] | null): boolean {
  if (!boundary) return false;
  const footprint = modulePlanOutline(candidate).map(({ x, y }): Pair => [x, y]);
  return polygonClipping.difference([footprint], [boundary]).length > 0;
}

/** Cabinets may touch a wall face. Intersections with solid wall material are obstructions. */
export function cabinetIntersectsWall(room: Space, candidate: Module): boolean {
  const m = cabinetVolume(candidate);
  return room.walls.some(wall => wallSolids(wall, room.doors ?? [], room.windows ?? []).some(part => {
    if (m.high <= part.bottom || m.low >= part.bottom + part.height) return false;
    const rect = wallChordPlanCorners(part);
    return m.rectangles.some(r => overlap(r, rect));
  }));
}

export function roomIssueConflicts(room: Space): string[] {
  room = productionRoom(room);
  const modules = room.modules.filter(m => !m.hidden && m.type !== 'massing');
  const conflicts = modules.flatMap((m, i) => cabinetConflicts(room, m, modules.slice(0,i)));
  const boundary = closedRoomBoundary(room);
  for (const m of modules) {
    const style = room.moduleStyles?.find(s => s.moduleId === m.id);
    if (m.drawerFrontGapMm != null && m.drawers > 1 &&
        panelsOf(m, undefined, { style }).some(p => p.frontKey && p.role === 'drawer-front' && p.length <= 0)) {
      conflicts.push(m.id + ': drawer front gap exceeds the available drawer spacing.');
    }
    if (m.shutterFace || m.customPanelsRaw?.some(p => p.shutterFace) || style?.leaves?.some(leaf => leaf.shutterFace)) {
      for (const panel of panelsOf(m, undefined, { style })) {
        for (const groove of panel.shutterFace?.grooves ?? []) {
          if (groove.depthMm >= panel.thick) conflicts.push(
            `${m.id}: groove ${groove.id} is ${groove.depthMm} mm deep in a ${panel.thick} mm shutter. Reduce its depth before issue.`);
        }
      }
    }
    if (m.backJoint) {
      const joint = splitBackJoint(m);
      if (!joint || !shelfLayout(m)) {
        conflicts.push(`${m.id} cannot fit the specified split back and partition`);
      } else {

        for (const insert of room.wardrobeInternals ?? []) {
          if (insert.moduleId !== m.id) continue;
          const board = wardrobeBoard(m, insert, style);
          if (board && joint.axes.some(at => Math.abs(board.origin[0] + m.width / 2 - at) < (board.boxSize[0] + m.thick) / 2 - 0.01)) {
            conflicts.push(`${insert.kind} ${insert.id} crosses the rear joint partition in ${m.id}`);
          }
        }
      }
    }
    if (isSlidingWardrobe(m) && !slidingKitSku(m)) {
      conflicts.push(`${m.id} needs a sliding system SKU for the factory hardware pick list`);
    }
    const shape = cabinetFrontGeometryIssue(room, m);
    if (shape) conflicts.push(shape);
    conflicts.push(...unresolvedHardwareMessages(m));
    if (m.installationImageRemoved) {
      conflicts.push(`${m.id}: the installation image was deleted. Attach it again before issue.`);
    }
    if (cabinetOutsideBoundary(m, boundary)) conflicts.push(`${m.id} extends outside the room boundary`);
  }
  return [...conflicts, ...worktopIssueConflicts(room)];
}

export function worktopIssueConflicts(room: Space): string[] {
  const conflicts: string[] = [];
  for (const top of room.worktops ?? []) {
    if (top.hidden) continue;
    const supportIds = top.sourceModuleIds ?? [];
    const sources = room.modules.filter(m => supportIds.includes(m.id));
    if (!top.outlineLocked && sources.length && sources.every(supportsWorktop)
      && !buildWorktopFromModules(sources, { overhang: top.overhang, thickness: top.thickness, topZ: top.topZ, room })) {
      conflicts.push(`Worktop ${top.id} no longer forms one slab over its supports`);
    }
    for (const id of top.sourceModuleIds ?? []) {
      const source = room.modules.find(m => m.id === id);
      if (!source || !supportsWorktop(source)) conflicts.push(`Worktop ${top.id} has an ineligible support ${id}`);
      if (source?.worktopCutout && !top.cutouts?.some(ring => matchesCutoutTemplate(ring, source))) {
        conflicts.push(`Worktop ${top.id} needs the opening from template ${source.worktopCutout.reference} on ${id}`);
      }
    }
  }
  return conflicts;
}
