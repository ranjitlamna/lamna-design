import type { Module, Space, Wall } from '@lamna/types';
import type { Infer3dInputs, Vec3Mm } from '@lamna/parametric';

/** Wall cabinets hang at +1400 mm (matches Preview3D baseY). */
function moduleBaseYMm(mod: Module): number {
  return mod.type === 'wall' ? 1400 : 0;
}

/** Module local corner (mm) → world mm (Three.js Y-up, plan X/Z from module x/y). */
function moduleCornerWorld(
  mod: Module,
  lx: number,
  ly: number,
  lz: number
): Vec3Mm {
  const w = mod.width;
  const d = mod.depth;
  const cx = mod.x + w / 2;
  const cz = mod.y + d / 2;
  const rot = ((mod.orientation ?? 0) * Math.PI) / 180;
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const lxC = lx - w / 2;
  const lzC = lz - d / 2;
  return {
    x: cx + lxC * cos - lzC * sin,
    y: moduleBaseYMm(mod) + ly,
    z: cz + lxC * sin + lzC * cos,
  };
}

function moduleEdges(mod: Module): Infer3dInputs['segments'] {
  const w = mod.width;
  const h = mod.height;
  const d = mod.depth;
  const ref = mod.id;
  const seg = (a: Vec3Mm, b: Vec3Mm) => ({ a, b, ref });
  const c = (lx: number, ly: number, lz: number) => moduleCornerWorld(mod, lx, ly, lz);
  // 8 corners: b=back (z=0), f=front (z=d); l/r; t=top
  const bl = c(0, 0, 0);
  const br = c(w, 0, 0);
  const fr = c(w, 0, d);
  const fl = c(0, 0, d);
  const tl = c(0, h, 0);
  const tr = c(w, h, 0);
  const tfr = c(w, h, d);
  const tfl = c(0, h, d);
  return [
    // bottom rectangle
    seg(bl, br),
    seg(br, fr),
    seg(fr, fl),
    seg(fl, bl),
    // top rectangle
    seg(tl, tr),
    seg(tr, tfr),
    seg(tfr, tfl),
    seg(tfl, tl),
    // 4 vertical edges
    seg(bl, tl),
    seg(br, tr),
    seg(fr, tfr),
    seg(fl, tfl),
  ];
}

function modulePoints(mod: Module): Infer3dInputs['points'] {
  const w = mod.width;
  const h = mod.height;
  const d = mod.depth;
  const ref = mod.id;
  const corners: Array<[number, number, number]> = [
    [0, 0, 0],
    [w, 0, 0],
    [w, 0, d],
    [0, 0, d],
    [0, h, 0],
    [w, h, 0],
    [w, h, d],
    [0, h, d],
  ];
  const pts: Infer3dInputs['points'] = corners.map(([lx, ly, lz]) => ({
    p: moduleCornerWorld(mod, lx, ly, lz),
    ref,
    role: 'vertex' as const,
  }));
  pts.push({
    p: moduleCornerWorld(mod, w / 2, h / 2, d / 2),
    ref,
    role: 'face-center' as const,
  });
  return pts;
}

function wallSegments(wall: Wall): Infer3dInputs['segments'] {
  const y0 = wall.partialHeight?.bottom ?? 0;
  const y1 = wall.partialHeight?.top ?? wall.height;
  const a: Vec3Mm = { x: wall.start.x, y: y0, z: wall.start.y };
  const b: Vec3Mm = { x: wall.end.x, y: y0, z: wall.end.y };
  const aTop: Vec3Mm = { ...a, y: y1 };
  const bTop: Vec3Mm = { ...b, y: y1 };
  const ref = wall.id;
  return [
    { a, b, ref },
    { a: aTop, b: bTop, ref },
    { a, b: aTop, ref },
    { a: b, b: bTop, ref },
  ];
}

function wallPoints(wall: Wall): Infer3dInputs['points'] {
  const y0 = wall.partialHeight?.bottom ?? 0;
  const y1 = wall.partialHeight?.top ?? wall.height;
  const ref = wall.id;
  const a: Vec3Mm = { x: wall.start.x, y: y0, z: wall.start.y };
  const b: Vec3Mm = { x: wall.end.x, y: y0, z: wall.end.y };
  const mid: Vec3Mm = { x: (a.x + b.x) / 2, y: (y0 + y1) / 2, z: (a.z + b.z) / 2 };
  return [
    { p: a, ref, role: 'vertex' },
    { p: b, ref, role: 'vertex' },
    { p: mid, ref, role: 'face-center' },
  ];
}

/**
 * Harvest inference primitives from a room's modules and walls for the 3D
 * viewport. Excludes `excludeModuleId` when dragging the active module.
 */
export function buildSceneCandidates(
  room: Space,
  opts?: { excludeModuleId?: string }
): Infer3dInputs {
  const points: Infer3dInputs['points'] = [];
  const segments: Infer3dInputs['segments'] = [];

  for (const wall of room.walls) {
    points.push(...wallPoints(wall));
    segments.push(...wallSegments(wall));
  }
  for (const mod of room.modules) {
    if (opts?.excludeModuleId && mod.id === opts.excludeModuleId) continue;
    points.push(...modulePoints(mod));
    segments.push(...moduleEdges(mod));
  }

  // World axis reference segments through origin (for axis locks on tilted views).
  const axisLen = 5000;
  segments.push(
    { a: { x: -axisLen, y: 0, z: 0 }, b: { x: axisLen, y: 0, z: 0 }, ref: 'world-x' },
    { a: { x: 0, y: -axisLen, z: 0 }, b: { x: 0, y: axisLen, z: 0 }, ref: 'world-y' },
    { a: { x: 0, y: 0, z: -axisLen }, b: { x: 0, y: 0, z: axisLen }, ref: 'world-z' }
  );

  return { points, segments };
}

/** Plan mm (module x/y) from world mm — inverse of module placement frame. */
export function worldMmToPlanMm(p: Vec3Mm): { x: number; y: number } {
  return { x: p.x, y: p.z };
}
