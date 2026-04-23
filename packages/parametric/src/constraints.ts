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
        const k = c.value / cur;
        w.end = {
          x: w.start.x + (w.end.x - w.start.x) * k,
          y: w.start.y + (w.end.y - w.start.y) * k,
        };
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
