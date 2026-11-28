import * as THREE from 'three';
import { StaticGeometryGenerator } from 'three-mesh-bvh';
import { booleanOp } from './csg';
import type { Module } from '@lamna/types';

export const MAX_IMPORT_MESH_TRIANGLES = 200_000;

export function countTriangles(geometry: THREE.BufferGeometry): number {
  const idx = geometry.index;
  if (idx) return idx.count / 3;
  const pos = geometry.getAttribute('position');
  return pos ? pos.count / 3 : 0;
}

/** Merge all visible meshes under `root` into one indexed `BufferGeometry` (world space of `root`). */
export function mergeSceneMeshes(root: THREE.Object3D): THREE.BufferGeometry {
  const gen = new StaticGeometryGenerator(root);
  gen.useGroups = false;
  return gen.generate();
}

export function bufferGeometryToImportMesh(
  geometry: THREE.BufferGeometry
): NonNullable<Module['importMeshGeometry']> {
  const pos = geometry.getAttribute('position');
  if (!pos) throw new Error('bufferGeometryToImportMesh: missing position');
  const positions = Array.from(pos.array as Float32Array);
  const indexAttr = geometry.index;
  if (indexAttr) {
    const index = Array.from(indexAttr.array as Uint32Array | Uint16Array);
    return { positions, index };
  }
  return { positions };
}

export function importMeshToBufferGeometry(
  data: NonNullable<Module['importMeshGeometry']>
): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(data.positions);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  if (data.index?.length) {
    const max = data.index.reduce((largest, vertex) => Math.max(largest, vertex), 0);
    const IndexArray = max < 65536 ? Uint16Array : Uint32Array;
    g.setIndex(new THREE.BufferAttribute(new IndexArray(data.index), 1));
  }
  g.computeVertexNormals();
  return g;
}

function getTriangle(
  geometry: THREE.BufferGeometry,
  faceIndex: number,
  target: { a: THREE.Vector3; b: THREE.Vector3; c: THREE.Vector3 }
): void {
  const pos = geometry.getAttribute('position');
  const idx = geometry.index;
  let i0: number;
  let i1: number;
  let i2: number;
  if (idx) {
    i0 = idx.getX(faceIndex * 3);
    i1 = idx.getX(faceIndex * 3 + 1);
    i2 = idx.getX(faceIndex * 3 + 2);
  } else {
    i0 = faceIndex * 3;
    i1 = faceIndex * 3 + 1;
    i2 = faceIndex * 3 + 2;
  }
  target.a.fromBufferAttribute(pos, i0);
  target.b.fromBufferAttribute(pos, i1);
  target.c.fromBufferAttribute(pos, i2);
}

function geometryCentroid(geometry: THREE.BufferGeometry, target: THREE.Vector3): void {
  const pos = geometry.getAttribute('position');
  target.set(0, 0, 0);
  const n = pos.count;
  for (let i = 0; i < n; i++) {
    target.x += pos.getX(i);
    target.y += pos.getY(i);
    target.z += pos.getZ(i);
  }
  if (n > 0) target.multiplyScalar(1 / n);
}

export function outwardNormalWorldAtFace(
  geometry: THREE.BufferGeometry,
  mesh: THREE.Mesh,
  faceIndex: number,
  out: THREE.Vector3
): void {
  const centroid = new THREE.Vector3();
  geometryCentroid(geometry, centroid);
  const scratch = {
    a: new THREE.Vector3(),
    b: new THREE.Vector3(),
    c: new THREE.Vector3(),
    m: new THREE.Vector3(),
  };
  outwardFaceNormal(geometry, faceIndex, centroid, out, scratch);
  out.transformDirection(mesh.matrixWorld).normalize();
}

function outwardFaceNormal(
  geometry: THREE.BufferGeometry,
  faceIndex: number,
  centroid: THREE.Vector3,
  nOut: THREE.Vector3,
  scratch: { a: THREE.Vector3; b: THREE.Vector3; c: THREE.Vector3; m: THREE.Vector3 }
): void {
  getTriangle(geometry, faceIndex, scratch);
  const { a, b, c, m } = scratch;
  nOut.subVectors(b, a).cross(m.subVectors(c, a)).normalize();
  m.copy(a).add(b).add(c).multiplyScalar(1 / 3);
  if (nOut.dot(m.clone().sub(centroid)) < 0) nOut.negate();
}

const QUANT = 1e6; // 1e-6 m vertex quantisation for edge keys
const COPLANAR_EPS = 1e-5; // 0.01 mm point-to-plane tolerance
const NORMAL_DOT_MIN = 0.9995;

function quantKey(v: THREE.Vector3): string {
  return `${Math.round(v.x * QUANT)},${Math.round(v.y * QUANT)},${Math.round(v.z * QUANT)}`;
}

function edgeKey(a: THREE.Vector3, b: THREE.Vector3): string {
  const ka = quantKey(a);
  const kb = quantKey(b);
  return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
}

/**
 * Grow the picked triangle into its connected coplanar region (same plane,
 * same facing, edge-connected) so a drag extrudes the whole visible face —
 * e.g. both triangles of a box side — not a single triangular wedge.
 */
export function collectCoplanarRegion(
  geometry: THREE.BufferGeometry,
  seedFaceIndex: number
): number[] {
  const triCount = countTriangles(geometry);
  if (seedFaceIndex < 0 || seedFaceIndex >= triCount) return [];

  const tri = { a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3() };
  const tmp = new THREE.Vector3();

  getTriangle(geometry, seedFaceIndex, tri);
  const n0 = new THREE.Vector3().subVectors(tri.b, tri.a).cross(tmp.subVectors(tri.c, tri.a));
  if (n0.lengthSq() < 1e-20) return [seedFaceIndex];
  n0.normalize();
  const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(n0, tri.a);

  // Edge → adjacent face indices (position-quantised so duplicated vertices
  // from CSG output / unwelded meshes still register as shared edges).
  const edgeToFaces = new Map<string, number[]>();
  for (let f = 0; f < triCount; f++) {
    getTriangle(geometry, f, tri);
    for (const [p, q] of [
      [tri.a, tri.b],
      [tri.b, tri.c],
      [tri.c, tri.a],
    ] as const) {
      const k = edgeKey(p, q);
      const list = edgeToFaces.get(k);
      if (list) list.push(f);
      else edgeToFaces.set(k, [f]);
    }
  }

  // Dedicated scratch — must NOT share `tri` with the BFS loop below, or the
  // coplanarity check would corrupt the edge vertices mid-iteration.
  const triCheck = { a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3() };
  const tmpCheck = new THREE.Vector3();
  const isCoplanar = (f: number): boolean => {
    getTriangle(geometry, f, triCheck);
    const n = new THREE.Vector3()
      .subVectors(triCheck.b, triCheck.a)
      .cross(tmpCheck.subVectors(triCheck.c, triCheck.a));
    if (n.lengthSq() < 1e-20) return false;
    n.normalize();
    if (Math.abs(n.dot(n0)) < NORMAL_DOT_MIN) return false;
    return (
      Math.abs(plane.distanceToPoint(triCheck.a)) < COPLANAR_EPS &&
      Math.abs(plane.distanceToPoint(triCheck.b)) < COPLANAR_EPS &&
      Math.abs(plane.distanceToPoint(triCheck.c)) < COPLANAR_EPS
    );
  };

  const region: number[] = [];
  const visited = new Set<number>([seedFaceIndex]);
  const queue = [seedFaceIndex];
  while (queue.length) {
    const f = queue.pop()!;
    region.push(f);
    getTriangle(geometry, f, tri);
    // Snapshot edge keys before neighbor checks mutate any scratch vectors.
    const keys = [edgeKey(tri.a, tri.b), edgeKey(tri.b, tri.c), edgeKey(tri.c, tri.a)];
    for (const k of keys) {
      const neighbors = edgeToFaces.get(k);
      if (!neighbors) continue;
      for (const nf of neighbors) {
        if (visited.has(nf)) continue;
        visited.add(nf);
        if (isCoplanar(nf)) queue.push(nf);
      }
    }
  }
  return region;
}

/**
 * Closed prism swept from a coplanar triangle region along `extrude`:
 * top cap = region translated (faces +extrude), bottom cap = region flipped,
 * side walls along the region's boundary edges.
 */
function buildRegionPrismGeometry(
  geometry: THREE.BufferGeometry,
  region: number[],
  outwardN: THREE.Vector3,
  extrude: THREE.Vector3
): THREE.BufferGeometry {
  const tri = { a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3() };
  const tmp = new THREE.Vector3();

  // Orient every region triangle CCW w.r.t. the outward normal so caps and
  // boundary winding stay consistent.
  const oriented: Array<[THREE.Vector3, THREE.Vector3, THREE.Vector3]> = [];
  for (const f of region) {
    getTriangle(geometry, f, tri);
    const n = tmp.copy(tri.b).sub(tri.a).cross(new THREE.Vector3().subVectors(tri.c, tri.a));
    if (n.dot(outwardN) >= 0) {
      oriented.push([tri.a.clone(), tri.b.clone(), tri.c.clone()]);
    } else {
      oriented.push([tri.a.clone(), tri.c.clone(), tri.b.clone()]);
    }
  }

  // Boundary edges = directed edges whose reverse never appears in the region.
  const edgeCount = new Map<string, { p: THREE.Vector3; q: THREE.Vector3; count: number }>();
  for (const [a, b, c] of oriented) {
    for (const [p, q] of [
      [a, b],
      [b, c],
      [c, a],
    ] as const) {
      const k = edgeKey(p, q);
      const e = edgeCount.get(k);
      if (e) e.count += 1;
      else edgeCount.set(k, { p, q, count: 1 });
    }
  }

  const positions: number[] = [];
  const pushTri = (p0: THREE.Vector3, p1: THREE.Vector3, p2: THREE.Vector3) => {
    positions.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
  };

  for (const [a, b, c] of oriented) {
    const a2 = a.clone().add(extrude);
    const b2 = b.clone().add(extrude);
    const c2 = c.clone().add(extrude);
    // top cap (faces +outwardN), bottom cap flipped
    pushTri(a2, b2, c2);
    pushTri(a, c, b);
  }
  for (const { p, q, count } of edgeCount.values()) {
    if (count !== 1) continue; // interior edge
    const p2 = p.clone().add(extrude);
    const q2 = q.clone().add(extrude);
    pushTri(p, q, q2);
    pushTri(p, q2, p2);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
  g.computeVertexNormals();
  return g;
}

/**
 * Reverse triangle winding in-place (non-indexed geometry). Needed when the
 * prism is swept inward (negative extrude): the swept solid would otherwise
 * be inside-out, which breaks CSG SUBTRACTION.
 */
function flipWinding(geometry: THREE.BufferGeometry): void {
  const pos = geometry.getAttribute('position');
  const arr = pos.array as Float32Array;
  for (let t = 0; t < pos.count; t += 3) {
    const i1 = (t + 1) * 3;
    const i2 = (t + 2) * 3;
    for (let k = 0; k < 3; k++) {
      const tmp = arr[i1 + k]!;
      arr[i1 + k] = arr[i2 + k]!;
      arr[i2 + k] = tmp;
    }
  }
  pos.needsUpdate = true;
  geometry.computeVertexNormals();
}

/**
 * Pre-computed drag context so the live preview doesn't redo region BFS on
 * every pointer-move. Build once on drag start with `preparePushPullDrag`.
 */
export interface PushPullDragContext {
  /** Cloned working geometry in module-local space (caller disposes). */
  geometry: THREE.BufferGeometry;
  faceIndex: number;
  region: number[];
  /** Outward unit normal of the picked face (local space). */
  normal: THREE.Vector3;
}

/** Build the reusable drag context for live preview + final CSG. */
export function preparePushPullDrag(
  geometry: THREE.BufferGeometry,
  faceIndex: number
): PushPullDragContext | null {
  const tri = countTriangles(geometry);
  if (faceIndex < 0 || faceIndex >= tri) return null;
  const work = geometry.clone();
  work.clearGroups();
  const centroid = new THREE.Vector3();
  geometryCentroid(work, centroid);
  const scratch = {
    a: new THREE.Vector3(),
    b: new THREE.Vector3(),
    c: new THREE.Vector3(),
    m: new THREE.Vector3(),
  };
  const normal = new THREE.Vector3();
  outwardFaceNormal(work, faceIndex, centroid, normal, scratch);
  const region = collectCoplanarRegion(work, faceIndex);
  if (region.length === 0) {
    work.dispose();
    return null;
  }
  return { geometry: work, faceIndex, region, normal };
}

/**
 * Ghost prism for the in-drag preview (no CSG — just the swept region).
 * Caller disposes the returned geometry. Returns null for ~zero distance.
 */
export function buildPushPullPreviewGeometry(
  ctx: PushPullDragContext,
  distanceM: number
): THREE.BufferGeometry | null {
  if (!Number.isFinite(distanceM) || Math.abs(distanceM) < 1e-6) return null;
  const extrude = ctx.normal.clone().multiplyScalar(distanceM);
  const prism = buildRegionPrismGeometry(ctx.geometry, ctx.region, ctx.normal, extrude);
  if (distanceM < 0) flipWinding(prism);
  return prism;
}

/**
 * Push or pull along the outward face normal by `distanceM` (metres).
 * Positive distance → ADDITION (extrude outward). Negative → SUBTRACTION
 * (carve inward). Returns a new geometry or `null` on failure.
 */
export function pushPullAlongFace(
  geometry: THREE.BufferGeometry,
  faceIndex: number,
  distanceM: number
): THREE.BufferGeometry | null {
  if (!Number.isFinite(distanceM) || Math.abs(distanceM) < 1e-9) return null;
  const tri = countTriangles(geometry);
  if (faceIndex < 0 || faceIndex >= tri) return null;

  const work = geometry.clone();
  work.clearGroups();

  const centroid = new THREE.Vector3();
  geometryCentroid(work, centroid);
  const scratch = {
    a: new THREE.Vector3(),
    b: new THREE.Vector3(),
    c: new THREE.Vector3(),
    m: new THREE.Vector3(),
  };
  const n = new THREE.Vector3();
  outwardFaceNormal(work, faceIndex, centroid, n, scratch);
  const extrude = n.clone().multiplyScalar(distanceM);

  const region = collectCoplanarRegion(work, faceIndex);
  if (region.length === 0) {
    work.dispose();
    return null;
  }
  const prismGeom = buildRegionPrismGeometry(work, region, n, extrude);
  // Inward sweep produces an inside-out solid — restore outward winding so
  // the subtraction brush is a valid manifold.
  if (distanceM < 0) flipWinding(prismGeom);

  const csgOp = distanceM >= 0 ? 'union' : 'subtract';
  return booleanOp(work, prismGeom, csgOp);
}

/** @deprecated Use `pushPullAlongFace` — kept for call-site compatibility. */
export function pushPullUnionAlongFace(
  geometry: THREE.BufferGeometry,
  faceIndex: number,
  distanceM: number
): THREE.BufferGeometry | null {
  return pushPullAlongFace(geometry, faceIndex, distanceM);
}

/** Push/pull axis snap — see `@lamna/parametric` `inferPushPullDistance`. */
export { inferPushPullDistance } from '@lamna/parametric';
