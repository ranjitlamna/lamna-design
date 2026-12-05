import type { Module, SweepSolid, Wall } from '@lamna/types';
import { isArcWall, wallLength, wallPointAtDistance } from './arcs.js';
import { panelsOf, type PanelSolid, type PanelsOfOptions } from './panelsOf.js';
import { moduleCarcassCenterYMm } from './cabinetStack.js';
import { modulePlanCenter } from './worktop.js';

export type BoundSweepContext = {
  modules: Module[];
  walls: Wall[];
  moduleStyles?: NonNullable<PanelsOfOptions['style']>[];
};

type FaceKey = 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom';

function hypot3(dx: number, dy: number, dz: number): number {
  return Math.hypot(dx, dy, dz);
}

/** Running length of a resolved sweep path (plan + per-vertex elevation). */
export function pathLengthMm(sweep: Pick<SweepSolid, 'path' | 'pathElevations' | 'elevation' | 'closedPath'>): number {
  const pts = sweep.path ?? [];
  if (pts.length < 2) return 0;
  const elevs = sweep.pathElevations;
  const elev0 = sweep.elevation ?? 0;
  const n = sweep.closedPath ? pts.length : pts.length - 1;
  let len = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    const ea = elevs?.[i] ?? elev0;
    const eb = elevs?.[(i + 1) % pts.length] ?? elev0;
    len += hypot3(b.x - a.x, b.y - a.y, eb - ea);
  }
  return len;
}

function faceCorners(solid: PanelSolid, face: FaceKey): [number, number, number][] {
  const [ox, oy, oz] = solid.origin;
  const [sx, sy, sz] = solid.boxSize;
  const hx = sx / 2;
  const hy = sy / 2;
  const hz = sz / 2;
  switch (face) {
    case 'front':
      return [
        [ox - hx, oy - hy, oz + hz],
        [ox + hx, oy - hy, oz + hz],
        [ox + hx, oy + hy, oz + hz],
        [ox - hx, oy + hy, oz + hz],
      ];
    case 'back':
      return [
        [ox + hx, oy - hy, oz - hz],
        [ox - hx, oy - hy, oz - hz],
        [ox - hx, oy + hy, oz - hz],
        [ox + hx, oy + hy, oz - hz],
      ];
    case 'left':
      return [
        [ox - hx, oy - hy, oz + hz],
        [ox - hx, oy - hy, oz - hz],
        [ox - hx, oy + hy, oz - hz],
        [ox - hx, oy + hy, oz + hz],
      ];
    case 'right':
      return [
        [ox + hx, oy - hy, oz - hz],
        [ox + hx, oy - hy, oz + hz],
        [ox + hx, oy + hy, oz + hz],
        [ox + hx, oy + hy, oz - hz],
      ];
    case 'top':
      return [
        [ox - hx, oy + hy, oz + hz],
        [ox + hx, oy + hy, oz + hz],
        [ox + hx, oy + hy, oz - hz],
        [ox - hx, oy + hy, oz - hz],
      ];
    case 'bottom':
      return [
        [ox - hx, oy - hy, oz - hz],
        [ox + hx, oy - hy, oz - hz],
        [ox + hx, oy - hy, oz + hz],
        [ox - hx, oy - hy, oz + hz],
      ];
  }
}

function uvOnFace(
  corners: [number, number, number][],
  u: number,
  v: number
): [number, number, number] {
  const bl = corners[0]!;
  const br = corners[1]!;
  const tl = corners[3]!;
  return [
    bl[0] + (br[0] - bl[0]) * u + (tl[0] - bl[0]) * v,
    bl[1] + (br[1] - bl[1]) * u + (tl[1] - bl[1]) * v,
    bl[2] + (br[2] - bl[2]) * u + (tl[2] - bl[2]) * v,
  ];
}

function resolvePanelBind(sweep: SweepSolid, ctx: BoundSweepContext): SweepSolid | null {
  const bind = sweep.bindTo;
  if (bind?.kind !== 'panel') return null;
  const mod = ctx.modules.find((m) => m.id === bind.moduleId);
  if (!mod) return null;
  const style = ctx.moduleStyles?.find(s => s.moduleId === mod.id);
  const solid = panelsOf(mod, undefined, { style }).find((s) => s.id === bind.panelId);
  if (!solid) return null;
  const corners = faceCorners(solid, bind.face);
  const uvPath =
    sweep.path.length >= 2
      ? sweep.path.map((p) => ({ u: p.x, v: p.y }))
      : [
          { u: 0, v: 0 },
          { u: 1, v: 0 },
          { u: 1, v: 1 },
          { u: 0, v: 1 },
        ];
  const center = modulePlanCenter(mod);
  const elevation = moduleCarcassCenterYMm(mod, style);
  const yaw = (mod.orientation ?? 0) * Math.PI / 180;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const world = uvPath.map((p) => {
    const [lx, ly, lz] = uvOnFace(corners, p.u, p.v);
    return { x: center.x + lx * c - lz * s, y: center.y + lx * s + lz * c, elev: elevation + ly };
  });
  return {
    ...sweep,
    path: world.map((p) => ({ x: p.x, y: p.y })),
    pathElevations: world.map((p) => p.elev),
    closedPath: sweep.closedPath ?? uvPath.length >= 3,
  };
}

function resolveWallBind(sweep: SweepSolid, walls: Wall[]): SweepSolid | null {
  const bind = sweep.bindTo;
  if (bind?.kind !== 'wall') return null;
  const wall = walls.find((w) => w.id === bind.wallId);
  if (!wall) return null;
  const t0 = sweep.path[0]?.x ?? 0;
  const t1 = sweep.path[sweep.path.length - 1]?.x ?? 1;
  const lerp = (t: number) => ({
    x: wall.start.x + (wall.end.x - wall.start.x) * t,
    y: wall.start.y + (wall.end.y - wall.start.y) * t,
  });
  if (bind.edge === 'top' || bind.edge === 'bottom') {
    const elev = bind.edge === 'top' ? wall.height : 0;
    if (isArcWall(wall)) {
      const L = wallLength(wall);
      const steps = 64;
      const path = Array.from({ length: steps + 1 }, (_, i) => {
        const t = t0 + ((t1 - t0) * i) / steps;
        const p = wallPointAtDistance(wall, t * L);
        return { x: p.x, y: p.y };
      });
      return { ...sweep, path, elevation: elev, pathElevations: undefined, closedPath: false };
    }
    return {
      ...sweep,
      path: [lerp(t0), lerp(t1)],
      elevation: elev,
      pathElevations: undefined,
      closedPath: false,
    };
  }
  const p = bind.edge === 'start' ? wall.start : wall.end;
  return {
    ...sweep,
    path: [p, p],
    pathElevations: [0, wall.height],
    elevation: 0,
    closedPath: false,
  };
}

/** Evaluate bindTo into a world plan path. Unbound sweeps returned as-is. */
export function resolveBoundSweep(sweep: SweepSolid, ctx: BoundSweepContext): SweepSolid {
  if (!sweep.bindTo) return sweep;
  return resolvePanelBind(sweep, ctx) ?? resolveWallBind(sweep, ctx.walls) ?? sweep;
}
