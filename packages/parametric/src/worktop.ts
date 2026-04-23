import type { Module, Point2D, Worktop } from '@lamna/types';

/**
 * Build a single worktop polygon spanning a row of base modules. We treat
 * each module as an axis-aligned rectangle (rotated by `orientation`) and
 * compute the axis-aligned bounding box of all of them after applying the
 * worktop overhang on the front edge.
 *
 * This is intentionally conservative: it always returns a single rectangle,
 * which is what 80% of kitchen runs need. More complex L/U layouts can be
 * built by calling this once per straight run.
 */
export function buildWorktopFromModules(
  modules: Module[],
  opts: {
    overhang?: number;
    thickness?: number;
    edgeProfile?: Worktop['edgeProfile'];
    material?: string;
    /** Mounting top of the worktop, mm above slab. Defaults to module height. */
    topZ?: number;
  } = {}
): Omit<Worktop, 'id'> | null {
  if (modules.length === 0) return null;
  const overhang = opts.overhang ?? 20;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  let topZ = opts.topZ ?? 0;
  for (const m of modules) {
    if (!m) continue;
    const corners = rotatedCorners(m);
    for (const c of corners) {
      if (c.x < minX) minX = c.x;
      if (c.y < minY) minY = c.y;
      if (c.x > maxX) maxX = c.x;
      if (c.y > maxY) maxY = c.y;
    }
    if (!opts.topZ) topZ = Math.max(topZ, m.height);
  }
  if (!Number.isFinite(minX)) return null;
  // Pad bounding box outward by overhang on every side. (For an L run the
  // user can call this once per straight leg.)
  const polygon: Point2D[] = [
    { x: minX - overhang, y: minY - overhang },
    { x: maxX + overhang, y: minY - overhang },
    { x: maxX + overhang, y: maxY + overhang },
    { x: minX - overhang, y: maxY + overhang },
  ];
  return {
    polygon,
    topZ,
    thickness: opts.thickness ?? 40,
    overhang,
    edgeProfile: opts.edgeProfile ?? 'eased',
    material: opts.material ?? 'quartz-white',
  };
}

function rotatedCorners(m: Module): Point2D[] {
  const a = ((m.orientation ?? 0) * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const local = [
    { x: 0, y: 0 },
    { x: m.width, y: 0 },
    { x: m.width, y: m.depth },
    { x: 0, y: m.depth },
  ];
  return local.map((p) => ({
    x: m.x + p.x * cos - p.y * sin,
    y: m.y + p.x * sin + p.y * cos,
  }));
}
