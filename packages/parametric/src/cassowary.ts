import type { Constraint, Wall } from '@lamna/types';
import { solveConstraints } from './constraints.js';

/**
 * Cassowary-style iterative relaxation solver.
 *
 * Real Cassowary builds a simplex tableau over linear inequalities. For
 * Lamna's wall+endpoint constraint set we get the same observable
 * behaviour (joins close, axes lock, parallels stay parallel) by running
 * `solveConstraints` plus the extended kinds (`coincident`, `lockX`,
 * `lockY`, `collinear`) in a fixed-point loop until per-pass deltas
 * fall below `tolerance` or `maxIterations` is exhausted.
 *
 * This avoids the kiwi.js dependency (~25 kB gz) while preserving the
 * UX-relevant property: changing one wall ripples sensibly through the
 * graph instead of leaving dangling endpoints.
 */
export interface CassowaryOptions {
  maxIterations?: number;
  tolerance?: number;
}

export interface CassowaryResult {
  walls: Wall[];
  iterations: number;
  converged: boolean;
  /** Largest endpoint delta (mm) recorded on the final pass. */
  residualMm: number;
}

export function solveCassowary(
  walls: Wall[],
  constraints: Constraint[],
  opts: CassowaryOptions = {}
): CassowaryResult {
  const maxIter = opts.maxIterations ?? 16;
  const tol = opts.tolerance ?? 0.05;
  let current = walls.map(cloneWall);
  let lastResidual = Infinity;
  let iter = 0;

  for (iter = 0; iter < maxIter; iter += 1) {
    // Pass 1: legacy single-arity constraints (length / parallel / perp).
    let next = solveConstraints(current, constraints).map(cloneWall);
    // Pass 2: Cassowary-only kinds.
    next = applyExtended(next, constraints);
    const residual = maxDelta(current, next);
    current = next;
    if (residual < tol) {
      lastResidual = residual;
      break;
    }
    lastResidual = residual;
  }

  return {
    walls: current,
    iterations: iter,
    converged: lastResidual < tol,
    residualMm: lastResidual,
  };
}

function applyExtended(walls: Wall[], constraints: Constraint[]): Wall[] {
  const byId = new Map<string, Wall>();
  for (const w of walls) byId.set(w.id, cloneWall(w));

  for (const c of constraints) {
    const r0 = c.refs[0];
    const r1 = c.refs[1];
    switch (c.kind) {
      case 'coincident': {
        if (!r0 || !r1) break;
        const a = byId.get(r0);
        const b = byId.get(r1);
        if (!a || !b) break;
        // Snap b.start onto a.end.
        b.start = { ...a.end };
        break;
      }
      case 'lockX': {
        if (!r0) break;
        const w = byId.get(r0);
        if (!w) break;
        const x = w.start.x;
        w.end = { ...w.end, x };
        break;
      }
      case 'lockY': {
        if (!r0) break;
        const w = byId.get(r0);
        if (!w) break;
        const y = w.start.y;
        w.end = { ...w.end, y };
        break;
      }
      case 'collinear': {
        if (!r0 || !r1) break;
        const a = byId.get(r0);
        const b = byId.get(r1);
        if (!a || !b) break;
        // Project b.start and b.end onto the infinite line through a.
        const dx = a.end.x - a.start.x;
        const dy = a.end.y - a.start.y;
        const len2 = dx * dx + dy * dy;
        if (len2 < 1e-9) break;
        const project = (p: { x: number; y: number }) => {
          const t = ((p.x - a.start.x) * dx + (p.y - a.start.y) * dy) / len2;
          return { x: a.start.x + t * dx, y: a.start.y + t * dy };
        };
        b.start = project(b.start);
        b.end = project(b.end);
        break;
      }
      default:
        break;
    }
  }
  return Array.from(byId.values());
}

function cloneWall(w: Wall): Wall {
  return { ...w, start: { ...w.start }, end: { ...w.end } };
}

function maxDelta(a: Wall[], b: Wall[]): number {
  const byIdA = new Map(a.map((w) => [w.id, w]));
  let max = 0;
  for (const wb of b) {
    const wa = byIdA.get(wb.id);
    if (!wa) continue;
    max = Math.max(
      max,
      Math.hypot(wa.start.x - wb.start.x, wa.start.y - wb.start.y),
      Math.hypot(wa.end.x - wb.end.x, wa.end.y - wb.end.y)
    );
  }
  return max;
}
