/**
 * Profile sweep / lathe solids — Follow Me equivalent for mouldings, skirting,
 * edge profiles, and turned legs. Pure geometry (mm); no Three.js dependency.
 */

export interface Vec2 {
  /** Local horizontal offset in the profile plane (mm). */
  u: number;
  /** Local vertical offset in the profile plane (mm). */
  v: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface SweepOptions {
  /** Profile ring is closed (default true — typical moulding section). */
  closedProfile?: boolean;
  /** Add flat end caps when the path is open (default true). */
  capEnds?: boolean;
  /** Extra samples along each path edge (default 0 = use path vertices only). */
  segmentsPerEdge?: number;
  /** Treat first and last path points as connected (loop skirting). */
  closedPath?: boolean;
}

export interface SweepMeshData {
  positions: number[];
  normals: number[];
  uvs: number[];
  indices: number[];
}

export type BuiltinSweepProfileId =
  | 'rectangle'
  | 'quarter-round'
  | 'chamfer'
  | 'bullnose'
  | 'ogee';

function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function scale(v: Vec3, s: number): Vec3 {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function len(v: Vec3): number {
  return Math.hypot(v.x, v.y, v.z);
}

function normalize(v: Vec3): Vec3 {
  const l = len(v);
  if (l < 1e-9) return { x: 0, y: 1, z: 0 };
  return scale(v, 1 / l);
}

/** Resample a polyline path with optional subdivision per edge. */
export function resamplePath(path: Vec3[], segmentsPerEdge = 0, closedPath = false): Vec3[] {
  if (path.length < 2) return path.slice();
  const segs = Math.max(0, segmentsPerEdge | 0);
  const out: Vec3[] = [];
  const edgeCount = closedPath ? path.length : path.length - 1;
  for (let i = 0; i < edgeCount; i++) {
    const a = path[i]!;
    const b = path[(i + 1) % path.length]!;
    if (i === 0) out.push({ ...a });
    if (segs === 0) {
      out.push({ ...b });
    } else {
      for (let s = 1; s <= segs; s++) {
        const t = s / segs;
        out.push({
          x: a.x + (b.x - a.x) * t,
          y: a.y + (b.y - a.y) * t,
          z: a.z + (b.z - a.z) * t,
        });
      }
    }
  }
  if (closedPath && out.length > 1) {
    const first = out[0]!;
    const last = out[out.length - 1]!;
    if (Math.hypot(first.x - last.x, first.y - last.y, first.z - last.z) < 1e-6) out.pop();
  }
  return out;
}

/** Circular path in the XZ plane at fixed elevation Y (lathe / closed moulding loop). */
export function buildLathePath(
  center: Vec3,
  radius: number,
  segments = 32,
  startAngle = 0,
  endAngle = Math.PI * 2
): Vec3[] {
  const n = Math.max(8, segments | 0);
  const out: Vec3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const a = startAngle + (endAngle - startAngle) * t;
    out.push({
      x: center.x + radius * Math.cos(a),
      y: center.y,
      z: center.z + radius * Math.sin(a),
    });
  }
  return out;
}

/** Lathe: revolve a meridian profile (u=radius from axis, v=height) around vertical Y at center. */
export function latheSolid(
  profile: Vec2[],
  center: Vec3,
  segments = 32
): SweepMeshData {
  return revolveProfile(profile, center, segments);
}

/** Revolve a meridian profile (u=radius, v=height) around vertical Y at center. */
export function revolveProfile(
  profile: Vec2[],
  center: Vec3,
  segments = 32
): SweepMeshData {
  if (profile.length < 2) return emptyMesh();
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const nProf = profile.length;
  const nSeg = Math.max(8, segments | 0);

  for (let j = 0; j < nProf; j++) {
    const pr = profile[j]!;
    for (let i = 0; i <= nSeg; i++) {
      const a = (i / nSeg) * Math.PI * 2;
      const cx = Math.cos(a);
      const cz = Math.sin(a);
      const x = center.x + pr.u * cx;
      const y = center.y + pr.v;
      const z = center.z + pr.u * cz;
      positions.push(x, y, z);
      // Approximate outward normal for lathe surface
      const nx = cx;
      const nz = cz;
      normals.push(nx, 0, nz);
      uvs.push(i / nSeg, j / Math.max(1, nProf - 1));
    }
  }

  const ring = nSeg + 1;
  for (let j = 0; j < nProf - 1; j++) {
    for (let i = 0; i < nSeg; i++) {
      const a = j * ring + i;
      const b = a + 1;
      const c = a + ring;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  // Bottom / top caps if profile is open on axis (u=0 at endpoints)
  recomputeNormals(positions, indices, normals);
  return { positions, normals, uvs, indices };
}

function computeFrames(path: Vec3[]): { normal: Vec3; binormal: Vec3 }[] {
  const n = path.length;
  const frames: { normal: Vec3; binormal: Vec3 }[] = [];
  for (let i = 0; i < n; i++) {
    let tangent: Vec3;
    if (n === 1) tangent = { x: 0, y: 0, z: 1 };
    else if (i === 0) tangent = normalize(sub(path[1]!, path[0]!));
    else if (i === n - 1) tangent = normalize(sub(path[n - 1]!, path[n - 2]!));
    else tangent = normalize(sub(path[i + 1]!, path[i - 1]!));

    const upRef = Math.abs(dot(tangent, { x: 0, y: 1, z: 0 })) > 0.95
      ? { x: 0, y: 0, z: 1 }
      : { x: 0, y: 1, z: 0 };
    const normal = normalize(cross(upRef, tangent));
    const binormal = normalize(cross(tangent, normal));
    frames.push({ normal, binormal });
  }
  return frames;
}

function emptyMesh(): SweepMeshData {
  return { positions: [], normals: [], uvs: [], indices: [] };
}

function pushTriangle(
  indices: number[],
  a: number,
  b: number,
  c: number,
  flip = false
) {
  if (flip) indices.push(a, c, b);
  else indices.push(a, b, c);
}

/** Fan triangulation for a convex cap polygon (profile projected at one station). */
function capFan(baseIndex: number, count: number, indices: number[], flip: boolean) {
  for (let i = 1; i < count - 1; i++) {
    pushTriangle(indices, baseIndex, baseIndex + i, baseIndex + i + 1, flip);
  }
}

/**
 * Sweep a 2D profile along a 3D path.
 * Profile (u,v) lies in the plane perpendicular to the path tangent at each station.
 */
export function sweepProfile(
  profile: Vec2[],
  pathIn: Vec3[],
  opts: SweepOptions = {}
): SweepMeshData {
  const closedProfile = opts.closedProfile !== false;
  const capEnds = opts.capEnds !== false;
  const closedPath = opts.closedPath === true;
  const path = resamplePath(pathIn, opts.segmentsPerEdge ?? 0, closedPath);

  if (profile.length < 2 || path.length < 2) return emptyMesh();

  // The profile basis is right-handed around the path tangent.
  const counterclockwise = closedProfile && profile.reduce((area, current, index) => {
    const next = profile[(index + 1) % profile.length]!;
    return area + current.u * next.v - next.u * current.v;
  }, 0) > 0;
  const profCount = profile.length;
  const stationCount = path.length;
  const frames = computeFrames(path);

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Build rings
  for (let si = 0; si < stationCount; si++) {
    const p = path[si]!;
    const { normal, binormal } = frames[si]!;
    for (let pi = 0; pi < profCount; pi++) {
      const pr = profile[pi]!;
      const wx = p.x + normal.x * pr.u + binormal.x * pr.v;
      const wy = p.y + normal.y * pr.u + binormal.y * pr.v;
      const wz = p.z + normal.z * pr.u + binormal.z * pr.v;
      positions.push(wx, wy, wz);
      // Side normal approximated per-quad later; placeholder vertex normal
      normals.push(normal.x, normal.y, normal.z);
      uvs.push(pi / Math.max(1, profCount - 1), si / Math.max(1, stationCount - 1));
    }
  }

  const edgeCount = closedPath ? stationCount : stationCount - 1;
  const sidesPerRing = profCount;

  for (let si = 0; si < edgeCount; si++) {
    const next = (si + 1) % stationCount;
    for (let pi = 0; pi < sidesPerRing; pi++) {
      const pi2 = closedProfile ? (pi + 1) % profCount : pi + 1;
      if (!closedProfile && pi2 >= profCount) continue;
      const a = si * sidesPerRing + pi;
      const b = next * sidesPerRing + pi;
      const c = next * sidesPerRing + pi2;
      const d = si * sidesPerRing + pi2;
      pushTriangle(indices, a, b, c, counterclockwise);
      pushTriangle(indices, a, c, d, counterclockwise);
    }
  }

  if (capEnds && !closedPath) {
    capFan(0, profCount, indices, !closedProfile || counterclockwise);
    const lastBase = (stationCount - 1) * sidesPerRing;
    capFan(lastBase, profCount, indices, closedProfile && !counterclockwise);
  }

  recomputeNormals(positions, indices, normals);
  return { positions, normals, uvs, indices };
}

function recomputeNormals(positions: number[], indices: number[], normals: number[]) {
  normals.fill(0);
  for (let i = 0; i < indices.length; i += 3) {
    const ia = indices[i]! * 3;
    const ib = indices[i + 1]! * 3;
    const ic = indices[i + 2]! * 3;
    const ax = positions[ia]!;
    const ay = positions[ia + 1]!;
    const az = positions[ia + 2]!;
    const bx = positions[ib]! - ax;
    const by = positions[ib + 1]! - ay;
    const bz = positions[ib + 2]! - az;
    const cx = positions[ic]! - ax;
    const cy = positions[ic + 1]! - ay;
    const cz = positions[ic + 2]! - az;
    const nx = by * cz - bz * cy;
    const ny = bz * cx - bx * cz;
    const nz = bx * cy - by * cx;
    for (const vi of [indices[i]!, indices[i + 1]!, indices[i + 2]!]) {
      normals[vi * 3]! += nx;
      normals[vi * 3 + 1]! += ny;
      normals[vi * 3 + 2]! += nz;
    }
  }
  for (let i = 0; i < normals.length; i += 3) {
    const n = normalize({ x: normals[i]!, y: normals[i + 1]!, z: normals[i + 2]! });
    normals[i] = n.x;
    normals[i + 1] = n.y;
    normals[i + 2] = n.z;
  }
}

/** Count undirected edges; returns max usage (2 = watertight manifold sides). */
export function maxEdgeUsage(positions: number[], indices: number[]): number {
  const key = (a: number, b: number) => (a < b ? `${a}:${b}` : `${b}:${a}`);
  const usage = new Map<string, number>();
  for (let i = 0; i < indices.length; i += 3) {
    const v = [indices[i]!, indices[i + 1]!, indices[i + 2]!];
    for (let e = 0; e < 3; e++) {
      const k = key(v[e]!, v[(e + 1) % 3]!);
      usage.set(k, (usage.get(k) ?? 0) + 1);
    }
  }
  let max = 0;
  for (const c of usage.values()) max = Math.max(max, c);
  return max;
}

/** Built-in profile cross-sections (mm). Origin at inner-bottom corner unless noted. */
export function builtinSweepProfile(id: BuiltinSweepProfileId, size = 40): Vec2[] {
  const s = size;
  switch (id) {
    case 'rectangle':
      return [
        { u: 0, v: 0 },
        { u: s, v: 0 },
        { u: s, v: s },
        { u: 0, v: s },
      ];
    case 'quarter-round': {
      const pts: Vec2[] = [{ u: 0, v: 0 }, { u: s, v: 0 }];
      const steps = 8;
      for (let i = 0; i <= steps; i++) {
        const a = (Math.PI / 2) * (i / steps);
        pts.push({ u: s - s * Math.cos(a), v: s * Math.sin(a) });
      }
      return pts;
    }
    case 'chamfer':
      return [
        { u: 0, v: 0 },
        { u: s, v: 0 },
        { u: s, v: s * 0.3 },
        { u: s * 0.7, v: s },
        { u: 0, v: s },
      ];
    case 'bullnose': {
      const pts: Vec2[] = [{ u: 0, v: 0 }, { u: s, v: 0 }];
      const steps = 6;
      for (let i = 0; i <= steps; i++) {
        const a = Math.PI + (Math.PI / 2) * (i / steps);
        pts.push({ u: s / 2 + (s / 2) * Math.cos(a), v: s / 2 + (s / 2) * Math.sin(a) });
      }
      pts.push({ u: 0, v: s });
      return pts;
    }
    case 'ogee':
      return [
        { u: 0, v: 0 },
        { u: s * 0.2, v: 0 },
        { u: s * 0.35, v: s * 0.15 },
        { u: s * 0.5, v: s * 0.55 },
        { u: s * 0.65, v: s * 0.85 },
        { u: s * 0.85, v: s },
        { u: 0, v: s },
      ];
    default:
      return builtinSweepProfile('rectangle', size);
  }
}

export const BUILTIN_SWEEP_PROFILE_IDS: BuiltinSweepProfileId[] = [
  'rectangle',
  'quarter-round',
  'chamfer',
  'bullnose',
  'ogee',
];

/** Resolve profile points from id + optional custom override. */
export function resolveSweepProfile(
  profileId: string,
  customProfile?: Vec2[] | null,
  sizeMm = 40
): Vec2[] {
  if (profileId === 'custom' && customProfile && customProfile.length >= 2) {
    return customProfile.map((p) => ({ u: p.u, v: p.v }));
  }
  if ((BUILTIN_SWEEP_PROFILE_IDS as string[]).includes(profileId)) {
    return builtinSweepProfile(profileId as BuiltinSweepProfileId, sizeMm);
  }
  return builtinSweepProfile('rectangle', sizeMm);
}
