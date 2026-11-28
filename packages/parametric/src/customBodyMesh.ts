import earcut from 'earcut';
import type { Module } from '@lamna/types';

export type CustomBodyMesh = NonNullable<Module['importMeshGeometry']>;

/** Module-local metres in the editor's Y-up frame. The profile is drawn in plan X/Z. */
export function customBodyMesh(mod: Module): CustomBodyMesh | undefined {
  if (mod.importMeshGeometry) return mod.importMeshGeometry;
  if (mod.type !== 'massing') return undefined;
  const halfW = mod.width / 2;
  const halfD = mod.depth / 2;
  const profile = mod.massingProfile?.uvPoints;
  const outline = profile && profile.length >= 3 ? profile : [
    { u: -halfW, v: -halfD }, { u: halfW, v: -halfD },
    { u: halfW, v: halfD }, { u: -halfW, v: halfD },
  ];
  // CAD rings may repeat the first point at the end or contain adjacent duplicates.
  const ring = outline.filter((p, i) => {
    const prev = outline[(i + outline.length - 1) % outline.length]!;
    return p.u !== prev.u || p.v !== prev.v;
  });
  const n = ring.length;
  const signedArea2 = ring.reduce((sum, p, i) => {
    const q = ring[(i + 1) % n]!;
    return sum + p.u * q.v - q.u * p.v;
  }, 0);
  if (n < 3 || !signedArea2) throw new Error('The massing profile needs a closed outline with a nonzero area.');
  if (signedArea2 < 0) ring.reverse();
  const cap = earcut(ring.flatMap(p => [p.u, p.v]));
  const mid = mod.height / 2000;
  const positions = [-mid, mid].flatMap(y => ring.flatMap(p => [p.u / 1000, y, p.v / 1000]));
  const index: number[] = [];
  for (let i = 0; i < cap.length; i += 3) {
    const a = cap[i]!, b = cap[i + 1]!, c = cap[i + 2]!;
    index.push(a, b, c, a + n, c + n, b + n);
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    // Side faces use their own normals so triangulation cannot soften a machined top edge.
    const start = positions.length / 3;
    for (const vertex of [i, i + n, j + n, j]) {
      positions.push(positions[3 * vertex]!, positions[3 * vertex + 1]!, positions[3 * vertex + 2]!);
    }
    index.push(start, start + 1, start + 2, start, start + 2, start + 3);
  }
  return { positions, index };
}

/** Bake the editor's XYZ Euler angles around the local origin for downstream renderers. */
export function orientedCustomBodyMesh(mod: Module): CustomBodyMesh | undefined {
  const body = customBodyMesh(mod);
  if (!body) return undefined;
  const deg = Math.PI / 180;
  const ax = mod.type === 'massing' ? (mod.massingPitchDeg ?? 0) * deg : 0;
  const ay = -(mod.orientation ?? 0) * deg;
  const az = mod.type === 'massing' ? (mod.massingRollDeg ?? 0) * deg : 0;
  if (!ax && !ay && !az) return body;
  const cx = Math.cos(ax), sx = Math.sin(ax), cy = Math.cos(ay), sy = Math.sin(ay);
  const cz = Math.cos(az), sz = Math.sin(az);
  const positions = new Array<number>(body.positions.length);
  for (let i = 0; i < positions.length; i += 3) {
    const x = body.positions[i]!, y = body.positions[i + 1]!, z = body.positions[i + 2]!;
    const rx = cz * x - sz * y;
    const ry = sz * x + cz * y;
    const rz = -sy * rx + cy * z;
    positions[i] = cy * rx + sy * z;
    positions[i + 1] = cx * ry - sx * rz;
    positions[i + 2] = sx * ry + cx * rz;
  }
  return { ...body, positions };
}
