import type { Module, Space, Wall } from '@lamna/types';
import {
  autoDimensionElevation,
  closestPointOnWall,
  defaultHardwareCentres,
  deriveModuleCutHoles,
  panelsOf,
  pathLengthMm,
  resolveBoundSweep,
  wallLength,
  type ElevationDimension,
  type PanelSolid,
} from '@lamna/parametric';

export function wallLen(w: Wall | { start: { x: number; y: number }; end: { x: number; y: number } }): number {
  return wallLength(w as Wall);
}

/** RGB fill for elevation cabinet boxes from material / module type (rev 12 P1). */
export function elevationModuleFill(m: Pick<Module, 'material' | 'type'>): string {
  const mat = (m.material ?? '').toLowerCase();
  if (mat.includes('walnut')) return 'rgba(120,72,40,0.85)';
  if (mat.includes('white') || mat.includes('w1100')) return 'rgba(248,248,248,0.95)';
  if (mat.includes('grey') || mat.includes('gray')) return 'rgba(180,180,185,0.9)';
  if (m.type === 'wall') return 'rgba(255,247,237,0.9)';
  if (m.type === 'base') return 'rgba(254,243,199,0.9)';
  return 'rgba(226,232,240,0.9)';
}

/**
 * Project a module (plan coords) onto a wall axis for elevation drawing.
 * Returns null when module centre is >1.5 m from the wall.
 */
export function projectModuleToWall(
  m: { x: number; y: number; width: number; depth: number; height?: number; type?: string },
  wall: Wall
): { x: number; w: number; z: number; h: number } | null {
  const hit = closestPointOnWall(wall, { x: m.x + m.width / 2, y: m.y + m.depth / 2 });
  const len = wallLength(wall);
  if (len === 0) return null;
  if (hit.distance > 1500) return null;
  if (hit.offsetAlong < -m.width || hit.offsetAlong > len + m.width) return null;
  const facingWidth = Math.max(m.width, m.depth);
  const z = m.type === 'wall' ? 1400 : m.type === 'base' ? 150 : 0;
  const h = m.height ?? (m.type === 'wall' ? 720 : m.type === 'base' ? 720 : 2100);
  return { x: hit.offsetAlong - facingWidth / 2, w: facingWidth, z, h };
}

export function pickElevationWall(room: { walls: Wall[] }, wallId?: string): Wall | undefined {
  if (room.walls.length === 0) return undefined;
  return (
    (wallId && room.walls.find((w) => w.id === wallId)) ||
    [...room.walls].sort((a, b) => wallLen(b) - wallLen(a))[0]
  );
}

export type ElevationFeatureKind = 'panel' | 'opening' | 'jaali' | 'profile' | 'groove';

export interface ElevationFeature {
  kind: ElevationFeatureKind;
  moduleId?: string;
  name: string;
  role?: string;
  x: number;
  w: number;
  z: number;
  h: number;
  fill?: string;
}

export function moduleBaseZ(type?: string): number {
  if (type === 'wall') return 1400;
  if (type === 'base') return 150;
  return 0;
}

function wallAxes(wall: Wall): { ux: number; uy: number; len: number } | null {
  const dx = wall.end.x - wall.start.x;
  const dy = wall.end.y - wall.start.y;
  const chord = Math.hypot(dx, dy);
  if (chord === 0) return null;
  return { ux: dx / chord, uy: dy / chord, len: wallLength(wall) };
}

function alongWall(wx: number, wy: number, wall: Wall): number {
  return closestPointOnWall(wall, { x: wx, y: wy }).offsetAlong;
}

function rotatePlan(lx: number, lz: number, yawDeg: number): { x: number; y: number } {
  const rad = (yawDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return { x: lx * c - lz * s, y: lx * s + lz * c };
}

function csgToolIds(room: Pick<Space, 'modules'>): Set<string> {
  const ids = new Set<string>();
  for (const m of room.modules) {
    for (const op of m.csgOps ?? []) {
      if (op.toolRef.kind === 'module') ids.add(op.toolRef.entityId);
    }
  }
  return ids;
}

function projectSolidToWall(solid: PanelSolid, mod: Module, wall: Wall): ElevationFeature | null {
  const axes = wallAxes(wall);
  if (!axes) return null;
  const yaw = mod.orientation ?? 0;
  const cx = mod.x + mod.width / 2;
  const cy = mod.y + mod.depth / 2;
  const [ox, oy, oz] = solid.origin;
  const [sx, sy, sz] = solid.boxSize;
  const corners = [
    [-sx / 2, -sz / 2],
    [sx / 2, -sz / 2],
    [-sx / 2, sz / 2],
    [sx / 2, sz / 2],
  ].map(([dx, dz]) => {
    const p = rotatePlan(ox + dx, oz + dz, yaw);
    return alongWall(cx + p.x, cy + p.y, wall);
  });
  let x = Math.min(...corners);
  let w = Math.max(...corners) - x;
  if (w < 1) {
    const mid = (Math.min(...corners) + Math.max(...corners)) / 2;
    w = Math.max(solid.thick, 6);
    x = mid - w / 2;
  }
  const h = Math.max(sy, 1);
  const z = moduleBaseZ(mod.type) + (oy - sy / 2);
  return {
    kind: 'panel',
    moduleId: mod.id,
    name: solid.name,
    role: solid.role,
    x,
    w,
    z,
    h,
    fill: elevationModuleFill(mod),
  };
}

/**
 * Project panel solids + openings + jaali holes onto a wall (A1 list, no second compiler).
 */
export function projectElevationFeatures(room: Space, wall: Wall): ElevationFeature[] {
  const features: ElevationFeature[] = [];
  const tools = csgToolIds(room);

  for (const d of room.doors ?? []) {
    if (d.wallId !== wall.id) continue;
    features.push({
      kind: 'opening',
      name: 'door',
      x: d.position,
      w: d.width,
      z: 0,
      h: d.height,
      fill: '#f5deb3',
    });
  }
  for (const wi of room.windows ?? []) {
    if (wi.wallId !== wall.id) continue;
    const sill = wi.sillHeight ?? 900;
    features.push({
      kind: 'opening',
      name: 'window',
      x: wi.position,
      w: wi.width,
      z: sill,
      h: wi.height,
      fill: '#bae6fd',
    });
  }

  for (const mod of room.modules) {
    if (tools.has(mod.id) && !(mod.csgOps?.length)) continue;
    if (!projectModuleToWall(mod, wall)) continue;
    for (const solid of panelsOf(mod)) {
      const box = projectSolidToWall(solid, mod, wall);
      if (box) features.push(box);
      if (box && solid.shutterFace?.grooves.length) {
        for (const g of solid.shutterFace.grooves) {
          const xs = g.centerlineMm.map((p) => p[0]);
          const ys = g.centerlineMm.map((p) => p[1]);
          const u0 = Math.min(...xs);
          const u1 = Math.max(...xs);
          const v0 = Math.min(...ys);
          const v1 = Math.max(...ys);
          const spanW = Math.max(solid.width, 1);
          const spanH = Math.max(solid.length, 1);
          features.push({
            kind: 'groove',
            moduleId: mod.id,
            name: 'groove',
            x: box.x + (u0 / spanW) * box.w,
            w: Math.max(((u1 - u0) / spanW) * box.w, g.widthMm),
            z: box.z + (v0 / spanH) * box.h,
            h: Math.max(((v1 - v0) / spanH) * box.h, g.widthMm),
            fill: 'rgba(15,23,42,0.35)',
          });
        }
      }
    }
    const aabb = projectModuleToWall(mod, wall);
    const holes = deriveModuleCutHoles(mod, room.modules, room.sweepSolids ?? []);
    if (aabb && holes.length) {
      for (const hole of holes) {
        const us = hole.map((p) => p[0]);
        const vs = hole.map((p) => p[1]);
        const u0 = Math.min(...us);
        const u1 = Math.max(...us);
        const v0 = Math.min(...vs);
        const v1 = Math.max(...vs);
        const span = Math.max(mod.width, 1);
        features.push({
          kind: 'jaali',
          moduleId: mod.id,
          name: 'jaali',
          x: aabb.x + (u0 / span) * aabb.w,
          w: ((u1 - u0) / span) * aabb.w,
          z: moduleBaseZ(mod.type) + v0,
          h: v1 - v0,
          fill: 'rgba(15,23,42,0.2)',
        });
      }
    }
  }

  for (const sweep of room.sweepSolids ?? []) {
    if (sweep.hidden) continue;
    const resolved = resolveBoundSweep(sweep, { modules: room.modules, walls: room.walls });
    if (pathLengthMm(resolved) < 1) continue;
    const axes = wallAxes(wall);
    if (!axes) continue;
    const alongs = resolved.path.map((p) => alongWall(p.x + (resolved.offsetX ?? 0), p.y + (resolved.offsetY ?? 0), wall));
    const elevs = resolved.pathElevations ?? resolved.path.map(() => resolved.elevation ?? 0);
    const x = Math.min(...alongs);
    const w = Math.max(...alongs) - x;
    const z = Math.min(...elevs);
    const h = Math.max(Math.max(...elevs) - z, resolved.profileSizeMm ?? 20);
    if (!Number.isFinite(x) || (w < 1 && h < 1)) continue;
    features.push({
      kind: 'profile',
      moduleId: resolved.bindTo?.kind === 'panel' ? resolved.bindTo.moduleId : undefined,
      name: resolved.bindTo?.kind === 'wall' ? 'cornice' : 'moulding',
      x,
      w: Math.max(w, 6),
      z,
      h,
      fill: 'rgba(120,80,40,0.55)',
    });
  }
  return features;
}

export function elevationDimInputFromFeatures(
  wall: Wall,
  features: ElevationFeature[]
): Parameters<typeof autoDimensionElevation>[0] {
  const byMod = new Map<string, ElevationFeature[]>();
  for (const f of features) {
    if (f.kind !== 'panel' || !f.moduleId) continue;
    const list = byMod.get(f.moduleId) ?? [];
    list.push(f);
    byMod.set(f.moduleId, list);
  }
  const modules = [...byMod.values()].map((fs) => {
    const x = Math.min(...fs.map((f) => f.x));
    const z = Math.min(...fs.map((f) => f.z));
    return {
      x,
      z,
      w: Math.max(...fs.map((f) => f.x + f.w)) - x,
      h: Math.max(...fs.map((f) => f.z + f.h)) - z,
      shelfZs: fs.filter((f) => f.role === 'shelf').map((f) => f.z + f.h / 2),
    };
  });
  const hardware = modules.flatMap((m) => defaultHardwareCentres(m));
  return {
    wallLength: wallLen(wall),
    wallHeight: wall.height || 2700,
    modules,
    openings: features
      .filter((f) => f.kind === 'opening')
      .map((f) => ({ x: f.x, w: f.w, z: f.z, h: f.h })),
    hardware,
  };
}

export function projectElevationScene(
  room: Space,
  wall: Wall
): { features: ElevationFeature[]; dims: ElevationDimension[] } {
  const features = projectElevationFeatures(room, wall);
  return { features, dims: autoDimensionElevation(elevationDimInputFromFeatures(wall, features)) };
}
