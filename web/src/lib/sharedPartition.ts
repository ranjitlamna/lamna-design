import type { Dimension, Door, Point2D, Space, Wall, WindowOpening } from '@lamna/types';
import { arcGeometry, autoDimensionRoom, autoDimensionWall, closestPointOnWall, drawingWallIndices, identifyLegacyDimensions, isArcWall, lockDimsSatisfied, openingPlacementError, refreshDimensionsAfterWallEdit, solveCassowary, wallLength, wallPointAtDistance } from '@lamna/parametric';

type End = 'start' | 'end';
const ends = ['start', 'end'] as const;
const near = (a: Point2D, b: Point2D, tolerance = 0.05) => Math.hypot(a.x - b.x, a.y - b.y) <= tolerance;

interface Edit {
  room: Space;
  before: Wall;
  after: Wall;
}

function changed(edit: Edit) {
  return !near(edit.before.start, edit.after.start) || !near(edit.before.end, edit.after.end)
    || edit.before.arc?.bulge !== edit.after.arc?.bulge || edit.before.shape !== edit.after.shape;
}

function samePartition(a: Wall, b: Wall) {
  const sameEnds = (near(a.start, b.start, 1) && near(a.end, b.end, 1))
    || (near(a.start, b.end, 1) && near(a.end, b.start, 1));
  return sameEnds && near(wallPointAtDistance(a, wallLength(a) / 2), wallPointAtDistance(b, wallLength(b) / 2), 1);
}

// Intersect the stem's surveyed direction with the new, finite host.
// A shortened host can genuinely cease to contain the joint.
function intersectStem(stem: Edit, end: End, host: Wall): Point2D | undefined {
  const other = end === 'start' ? 'end' : 'start';
  const origin = stem.after[other];
  const dx = stem.before[end].x - stem.before[other].x;
  const dy = stem.before[end].y - stem.before[other].y;
  const circle = arcGeometry(host);
  if (circle) {
    const len = Math.hypot(dx, dy);
    if (len < 0.05) return;
    const ux = dx / len, uy = dy / len;
    const cx = circle.centre.x - origin.x, cy = circle.centre.y - origin.y;
    const along = cx * ux + cy * uy;
    const across = cx * uy - cy * ux;
    const squared = circle.radius ** 2 - across ** 2;
    if (squared < -1e-6) return;
    const delta = Math.sqrt(Math.max(0, squared));
    return [along - delta, along + delta].filter(t => t > 0)
      .sort((a, b) => Math.abs(a - len) - Math.abs(b - len))
      .map(t => ({ x: origin.x + t * ux, y: origin.y + t * uy }))
      .find(p => closestPointOnWall(host, p).distance < 0.05);
  }
  const hx = host.end.x - host.start.x;
  const hy = host.end.y - host.start.y;
  const cross = dx * hy - dy * hx;
  if (Math.abs(cross) < 1e-6) return;
  const x = host.start.x - origin.x;
  const y = host.start.y - origin.y;
  const t = (x * hy - y * hx) / cross;
  const u = (x * dy - y * dx) / cross;
  if (t <= 0 || u < -1e-8 || u > 1 + 1e-8) return;
  return { x: origin.x + t * dx, y: origin.y + t * dy };
}

type Result = { rooms: Space[] } | { error: string };

function splitDimensionChains(room: Space, next: Space, host: Wall, secondId: string, newDimensionId: () => string): Dimension[] {
  const existing = room.dimensions ?? [];
  const dimensions = existing.some(d => !d.tape && !d.autoWallId)
    ? identifyLegacyDimensions(existing, autoDimensionRoom(room.walls, room.doors, room.windows)) : existing;
  const original = dimensions.filter(d => d.autoWallId === host.id);
  const retained = dimensions.filter(d => d.autoWallId !== host.id).map(dim => {
    if (!dim.tape) return dim;
    const tape = { ...dim.tape };
    for (const key of ends) {
      const ref = tape[key];
      if (ref?.wallId === host.id && ref.endpoint === 'end') tape[key] = { ...ref, wallId: secondId };
    }
    return { ...dim, tape };
  });
  if (!original.length) return retained;
  for (const wall of next.walls.filter(w => w.id === host.id || w.id === secondId)) {
    for (const member of autoDimensionWall(wall, next.doors, next.windows)) {
      // A split beyond an opening changes its host and station but leaves its
      // world-space width dimension intact, including any drawing references.
      const index = original.findIndex(d => d.offset === member.offset && d.label === member.label
        && near(d.start, member.start) && near(d.end, member.end));
      const previous = index >= 0 ? original.splice(index, 1)[0] : undefined;
      retained.push({ ...previous, ...member, id: previous?.id ?? newDimensionId() });
    }
  }
  return retained;
}

/** Subdivide the host and its shared copy in one edit, keeping opening jambs in world space. */
export function splitPartition(rooms: Space[], roomId: string, wallId: string, station: number, allocateId: (kind: 'wall' | 'dim') => string): Result {
  const source = rooms.find(r => r.id === roomId)?.walls.find(w => w.id === wallId);
  if (!source) return { error: 'Select a wall to split.' };
  if (!Number.isFinite(station) || Math.min(station, wallLength(source) - station) < 50) {
    return { error: 'Leave at least 50 mm on each side of the split.' };
  }
  const point = wallPointAtDistance(source, station);
  const updated: Space[] = [];
  for (const room of rooms) {
    const host = room.id === roomId ? source : room.walls.find(w => samePartition(w, source));
    if (!host) { updated.push(room); continue; }
    const cut = host === source ? station : closestPointOnWall(host, point).offsetAlong;
    if (room.walls.length >= 500) return { error: room.name + ' has reached its wall limit.' };
    const openings = [...room.doors ?? [], ...room.windows ?? []].filter(o => o.wallId === host.id);
    if (openings.some(o => o.position < cut - 1e-6 && o.position + o.width > cut + 1e-6)) {
      return { error: 'The split crosses an opening in ' + room.name + '. Choose a solid part of the wall.' };
    }
    if (room.constraints?.some(c => c.refs.includes(host.id)) || host.elevationDimensions?.length
      || room.sweepSolids?.some(s => s.bindTo?.kind === 'wall' && s.bindTo.wallId === host.id)) {
      return { error: 'Remove or reassign wall constraints, elevation dimensions and bound mouldings on this wall before splitting.' };
    }
    const treatment = room.wallTreatments?.find(t => t.wallId === host.id);
    const length = wallLength(host);
    const newId = allocateId('wall');
    const joint = wallPointAtDistance(host, cut);
    const end = { x: joint.x, y: joint.y };
    const circle = arcGeometry(host);
    // Half-angle form of the sagitta remains accurate for shallow child arcs.
    const curve = (span: number) => circle ? { arc: {
      bulge: Math.sign(host.arc!.bulge) * 2 * circle.radius * Math.sin(span / (4 * circle.radius)) ** 2,
    } } : {};
    const rehost = <T extends Door | WindowOpening>(o: T): T =>
      o.wallId === host.id && o.position >= cut - 1e-6 ? { ...o, wallId: newId, position: Math.max(0, o.position - cut) } : o;
    const indices = drawingWallIndices(room.walls);
    const nextIndex = Math.max(...indices.values()) + 1;
    const next: Space = { ...room, walls: room.walls.flatMap(w => {
      const marked = { ...w, drawingWallIndex: indices.get(w.id)! };
      return w.id === host.id ? [{ ...marked, end, ...curve(cut) },
        { ...w, id: newId, start: end, drawingWallIndex: nextIndex, ...curve(length - cut) }] : [marked];
    }) };
    if (room.doors) next.doors = room.doors.map(rehost);
    if (room.windows) next.windows = room.windows.map(rehost);
    if (room.dimensions?.length) {
      next.dimensions = splitDimensionChains(room, next, host, newId, () => allocateId('dim'));
      if (next.dimensions.length > 500) return { error: 'The split would exceed the 500-dimension limit in ' + room.name + '.' };
    }
    if (treatment) {
      const segments = [{ id: host.id, a: 0, b: cut / length }, { id: newId, a: cut / length, b: 1 }];
      next.wallTreatments = room.wallTreatments!.filter(t => t !== treatment);
      for (const seg of segments) {
        const mask = treatment.shapeMask;
        if (mask && (mask.u1 <= seg.a || mask.u0 >= seg.b)) continue;
        next.wallTreatments.push({ ...treatment, wallId: seg.id, ...(mask && { shapeMask: { ...mask,
          u0: (Math.max(mask.u0, seg.a) - seg.a) / (seg.b - seg.a),
          u1: (Math.min(mask.u1, seg.b) - seg.a) / (seg.b - seg.a) } }) });
      }
    }
    updated.push(next);
  }
  return { rooms: updated };
}

/** Reconcile a proposed wall edit on the active floor before writing any room. */
export function applyConnectedWallEdit(rooms: Space[], roomId: string, proposed: Wall[]): Result {
  const proposedById = new Map(proposed.map(w => [w.id, w]));
  const edits = rooms.flatMap(room => room.walls.map(before => ({
    room, before, after: room.id === roomId ? proposedById.get(before.id) ?? before : before,
  })));
  const pending = new Set(edits.filter(changed));
  function move(edit: Edit, end: End, target: Point2D) {
    if (near(edit.after[end], target)) return true;
    if (!near(edit.before[end], edit.after[end])) return false;
    edit.after = { ...edit.after, [end]: { x: target.x, y: target.y } };
    pending.add(edit);
    return true;
  }

  for (const host of pending) {
    pending.delete(host);
    for (const stem of edits) {
      if (stem === host) continue;
      const twin = stem.room !== host.room && samePartition(stem.before, host.before);
      if (stem.room !== host.room && !twin) continue;
      if (twin && (host.before.arc?.bulge !== host.after.arc?.bulge || host.before.shape !== host.after.shape)) {
        const reversed = near(stem.before.start, host.before.end, 1);
        const arc = host.after.arc && { ...host.after.arc, bulge: host.after.arc.bulge * (reversed ? -1 : 1) };
        if (stem.after.arc?.bulge !== arc?.bulge || stem.after.shape !== host.after.shape) {
          stem.after = { ...stem.after, shape: host.after.shape, arc };
          pending.add(stem);
        }
      }
      for (const end of ends) {
        const joint = ends.find(e => near(stem.before[end], host.before[e], 1));
        if (joint) {
          if (!near(host.before[joint], host.after[joint]) && !move(stem, end, host.after[joint])) {
            return { error: 'The edit gives a shared wall corner two different positions.' };
          }
          continue;
        }
        if (twin) continue;
        const was = closestPointOnWall(host.before, stem.before[end]);
        if (was.distance > 1 || was.offsetAlong < 1 || wallLength(host.before) - was.offsetAlong < 1) continue;
        if (closestPointOnWall(host.after, stem.after[end]).distance <= 1) continue;
        // A straight stem retains its surveyed bearing at the new host intersection.
        const at = !isArcWall(stem.after) ? intersectStem(stem, end, host.after) : undefined;
        if (!at || !move(stem, end, at)) return { error: 'This edit would detach a wall junction. Move the intersecting wall first.' };
      }
    }
  }

  const updated: Space[] = [];
  for (const room of rooms) {
    const local = edits.filter(e => e.room === room);
    const moving = local.filter(changed);
    if (!moving.length) {
      updated.push(room.id === roomId ? { ...room, walls: proposed } : room);
      continue;
    }
    const walls = local.map(e => e.after);
    if (room.constraints?.length) {
      const solution = solveCassowary(walls, room.constraints);
      if (!lockDimsSatisfied(walls, room.constraints) || !solution.converged
        || solution.walls.some((w, i) => !near(w.start, walls[i]!.start, 0.5) || !near(w.end, walls[i]!.end, 0.5))) {
        return { error: 'The edit conflicts with a wall constraint in ' + room.name + '.' };
      }
    }
    const movingById = new Map(moving.map(e => [e.before.id, e]));
    const stations = new Map<string, Array<{ from: number; to: number }>>();
    let invalidOpening = false;
    function anchor<T extends Door | WindowOpening>(opening: T): T {
      const e = movingById.get(opening.wallId);
      if (!e) return opening;
      // Both jambs move with a translated host, including on a curved wall.
      const translatedStart = { x: e.before.start.x + e.after.end.x - e.before.end.x,
        y: e.before.start.y + e.after.end.y - e.before.end.y };
      if (near(translatedStart, e.after.start) && e.before.shape === e.after.shape &&
          e.before.arc?.bulge === e.after.arc?.bulge) return opening;
      const from = wallPointAtDistance(e.before, opening.position);
      const projected = closestPointOnWall(e.after, from);
      const length = wallLength(e.after);
      // A straight projection onto the unbounded axis detects a jamb beyond the start.
      const behindStart = !isArcWall(e.after) && length > 0
        && (from.x - e.after.start.x) * (e.after.end.x - e.after.start.x)
          + (from.y - e.after.start.y) * (e.after.end.y - e.after.start.y) < -0.5 * length;
      if (behindStart || projected.offsetAlong + opening.width > length + 0.5) invalidOpening = true;
      const position = Math.max(0, Math.min(length - opening.width, projected.offsetAlong));
      const marks = stations.get(opening.wallId) ?? [];
      marks.push({ from: opening.position, to: position }, { from: opening.position + opening.width, to: position + opening.width });
      stations.set(opening.wallId, marks);
      return { ...opening, position };
    }
    const doors = room.doors?.map(anchor);
    const windows = room.windows?.map(anchor);
    if (invalidOpening) return { error: 'The wall edit would cut through an opening in ' + room.name + '. Move or resize the opening first.' };
    const candidate = { ...room, walls, doors, windows };
    for (const [kind, openings, original] of [
      ['door', doors, room.doors], ['window', windows, room.windows],
    ] as const) {
      for (const [index, opening] of (openings ?? []).entries()) {
        if (!movingById.has(opening.wallId)) continue;
        const reason = openingPlacementError(candidate, opening, kind);
        if (reason && reason !== openingPlacementError(room, original![index]!, kind)) {
          return { error: room.name + ': ' + reason };
        }
      }
    }
    const dimensions = room.dimensions && refreshDimensionsAfterWallEdit(room.dimensions, room.walls, walls, stations);
    updated.push({ ...room, walls, doors, windows, dimensions });
  }
  return { rooms: updated };
}
