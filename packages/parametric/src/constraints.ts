import type { Constraint, Wall } from '@lamna/types';

/**
 * Lightweight 2D constraint solver — declaration-order priority.
 *
 * Not a full Lagrangian / SAT solver. We process constraints sequentially
 * and adjust the *second* wall in each pair to satisfy the constraint while
 * keeping the first wall fixed. `lockDim` is single-arity and rescales the
 * wall's `end` point so the segment length matches `value`.
 *
 * Returns a *new* wall array so callers can swap atomically.
 */
export function solveConstraints(walls: Wall[], constraints: Constraint[]): Wall[] {
  const byId = new Map<string, Wall>();
  for (const w of walls) byId.set(w.id, { ...w, start: { ...w.start }, end: { ...w.end } });

  for (const c of constraints) {
    const r0 = c.refs[0];
    const r1 = c.refs[1];
    switch (c.kind) {
      case 'lockDim': {
        if (!r0) break;
        const w = byId.get(r0);
        if (!w || !c.value) break;
        const cur = length(w);
        if (cur === 0) break;
        const moveStart = c.anchor === 'start';
        const fixed = moveStart ? w.end : w.start;
        const moving = moveStart ? w.start : w.end;
        const oldMoving = { ...moving };
        const k = c.value / cur;
        const next = {
          x: fixed.x + (moving.x - fixed.x) * k,
          y: fixed.y + (moving.y - fixed.y) * k,
        };
        if (moveStart) w.start = next;
        else w.end = next;
        closeJoint(byId, w.id, oldMoving, next);
        break;
      }
      case 'parallel': {
        if (!r0 || !r1) break;
        const a = byId.get(r0);
        const b = byId.get(r1);
        if (!a || !b) break;
        rotateToAngle(b, angle(a));
        break;
      }
      case 'perpendicular': {
        if (!r0 || !r1) break;
        const a = byId.get(r0);
        const b = byId.get(r1);
        if (!a || !b) break;
        rotateToAngle(b, angle(a) + Math.PI / 2);
        break;
      }
      case 'equal': {
        if (!r0 || !r1) break;
        const a = byId.get(r0);
        const b = byId.get(r1);
        if (!a || !b) break;
        const target = length(a);
        const cur = length(b);
        if (cur === 0) break;
        const k = target / cur;
        b.end = {
          x: b.start.x + (b.end.x - b.start.x) * k,
          y: b.start.y + (b.end.y - b.start.y) * k,
        };
        break;
      }
    }
  }
  return Array.from(byId.values());
}

function length(w: Wall): number {
  return Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y);
}

const JOINT_TOL_MM = 0.1;

function pointDist(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function addPoint(p: { x: number; y: number }, d: { x: number; y: number }) {
  return { x: p.x + d.x, y: p.y + d.y };
}

/**
 * A length change moves one corner. Walls that shared that corner stay joined.
 * A perpendicular wall translates with the corner so a closed rectangle stays
 * a closed rectangle instead of opening an 800 mm gap.
 */
export function closeJoint(
  byId: Map<string, Wall>,
  driverId: string,
  oldPoint: { x: number; y: number },
  newPoint: { x: number; y: number },
): void {
  const delta = { x: newPoint.x - oldPoint.x, y: newPoint.y - oldPoint.y };
  if (pointDist(delta, { x: 0, y: 0 }) < 0.05) return;
  const hits: { wall: Wall; atStart: boolean; far: { x: number; y: number }; dirx: number; diry: number }[] = [];
  for (const wall of byId.values()) {
    if (wall.id === driverId) continue;
    const startHit = pointDist(wall.start, oldPoint) <= JOINT_TOL_MM;
    const endHit = pointDist(wall.end, oldPoint) <= JOINT_TOL_MM;
    if (!startHit && !endHit) continue;
    if (startHit !== endHit) {
      const far = startHit ? { ...wall.end } : { ...wall.start };
      const near = startHit ? wall.start : wall.end;
      hits.push({
        wall,
        atStart: startHit,
        far,
        dirx: far.x - near.x,
        diry: far.y - near.y,
      });
    }
    if (startHit) wall.start = addPoint(wall.start, delta);
    if (endHit) wall.end = addPoint(wall.end, delta);
  }
  const dlen = Math.hypot(delta.x, delta.y) || 1;
  for (const hit of hits) {
    const wlen = Math.hypot(hit.dirx, hit.diry) || 1;
    const dot = Math.abs(hit.dirx * delta.x + hit.diry * delta.y) / (wlen * dlen);
    if (dot > 0.25) continue;
    const farNext = addPoint(hit.far, delta);
    if (hit.atStart) hit.wall.end = farNext;
    else hit.wall.start = farNext;
    for (const other of byId.values()) {
      if (other.id === hit.wall.id || other.id === driverId) continue;
      if (pointDist(other.start, hit.far) <= JOINT_TOL_MM) other.start = { ...farNext };
      if (pointDist(other.end, hit.far) <= JOINT_TOL_MM) other.end = { ...farNext };
    }
  }
}

/**
 * A stem whose endpoint sits on the middle of another wall, not on a corner.
 * After a length edit, report the stem when that point has left the host segment.
 * Corner joints are handled by {@link closeJoint} and are not listed here.
 */
export function detachedInteriorJoints(
  before: Wall[],
  after: Wall[],
  tol = 1,
): string[] {
  const afterById = new Map(after.map((wall) => [wall.id, wall]));
  const flagged = new Set<string>();
  for (const stem of before) {
    const next = afterById.get(stem.id);
    if (!next) continue;
    for (const end of ['start', 'end'] as const) {
      const host = before.find(
        (wall) => wall.id !== stem.id && interiorParameter(wall, stem[end], tol) != null,
      );
      if (!host) continue;
      const hostNext = afterById.get(host.id);
      const still = hostNext ? interiorParameter(hostNext, next[end], tol) : null;
      if (still == null) flagged.add(stem.id);
    }
  }
  return [...flagged];
}

/** 0–1 along the wall when the point lies on the open segment. Endpoints return null. */
function interiorParameter(
  wall: Wall,
  point: { x: number; y: number },
  tol: number,
): number | null {
  const len = length(wall);
  if (len < 1) return null;
  const dx = wall.end.x - wall.start.x;
  const dy = wall.end.y - wall.start.y;
  const t = ((point.x - wall.start.x) * dx + (point.y - wall.start.y) * dy) / (len * len);
  if (t <= 0.02 || t >= 0.98) return null;
  const px = wall.start.x + t * dx;
  const py = wall.start.y + t * dy;
  if (Math.hypot(px - point.x, py - point.y) > tol) return null;
  return t;
}

export function lockDimsSatisfied(walls: Wall[], constraints: Constraint[], tol = 0.5): boolean {
  for (const c of constraints) {
    if (c.kind !== 'lockDim' || !c.refs[0] || c.value == null) continue;
    const wall = walls.find((w) => w.id === c.refs[0]);
    if (!wall || Math.abs(length(wall) - c.value) > tol) return false;
  }
  return true;
}

function angle(w: Wall): number {
  return Math.atan2(w.end.y - w.start.y, w.end.x - w.start.x);
}

function rotateToAngle(w: Wall, target: number): void {
  const len = length(w);
  if (len === 0) return;
  w.end = {
    x: w.start.x + Math.cos(target) * len,
    y: w.start.y + Math.sin(target) * len,
  };
}

/**
 * Given a set of walls, infer the obvious constraints (axis-aligned pairs
 * become parallel, equal-length pairs become equal). Useful for migrating
 * legacy designs that pre-date the constraint store.
 */
export function inferConstraints(walls: Wall[], tol = 1): Constraint[] {
  const out: Constraint[] = [];
  for (let i = 0; i < walls.length; i++) {
    for (let j = i + 1; j < walls.length; j++) {
      const wi = walls[i];
      const wj = walls[j];
      if (!wi || !wj) continue;
      const ai = angle(wi);
      const aj = angle(wj);
      const da = Math.abs(normalizeAngle(ai - aj));
      if (da < (1 * Math.PI) / 180) {
        out.push({ id: `inf-par-${wi.id}-${wj.id}`, kind: 'parallel', refs: [wi.id, wj.id] });
      } else if (Math.abs(da - Math.PI / 2) < (1 * Math.PI) / 180) {
        out.push({ id: `inf-perp-${wi.id}-${wj.id}`, kind: 'perpendicular', refs: [wi.id, wj.id] });
      }
      if (Math.abs(length(wi) - length(wj)) <= tol) {
        out.push({ id: `inf-eq-${wi.id}-${wj.id}`, kind: 'equal', refs: [wi.id, wj.id] });
      }
    }
  }
  return out;
}

function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return Math.abs(a);
}
