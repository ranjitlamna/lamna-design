import * as THREE from 'three';
import { StaticGeometryGenerator } from 'three-mesh-bvh';
import { Brush, Evaluator, ADDITION } from 'three-bvh-csg';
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
    const max = Math.max(...data.index);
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

function buildTriangularPrismGeometry(
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
  extrude: THREE.Vector3
): THREE.BufferGeometry {
  const p0 = a.clone();
  const p1 = b.clone();
  const p2 = c.clone();
  const p3 = a.clone().add(extrude);
  const p4 = b.clone().add(extrude);
  const p5 = c.clone().add(extrude);

  const verts = new Float32Array([
    ...p0.toArray(),
    ...p1.toArray(),
    ...p2.toArray(),
    ...p3.toArray(),
    ...p4.toArray(),
    ...p5.toArray(),
  ]);
  const indices = [
    // caps (outward for +extrude side on top)
    0, 1, 2,
    3, 5, 4,
    // sides
    0, 1, 4,
    0, 4, 3,
    1, 2, 5,
    1, 5, 4,
    2, 0, 3,
    2, 3, 5,
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/**
 * Union a triangular prism extruded from `faceIndex` along the outward face
 * normal by `distanceM` (metres). Returns a new geometry or `null` on failure.
 */
export function pushPullUnionAlongFace(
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

  const prismGeom = buildTriangularPrismGeometry(scratch.a, scratch.b, scratch.c, extrude);

  const brushA = new Brush(work);
  const brushB = new Brush(prismGeom);
  brushA.updateMatrixWorld();
  brushB.updateMatrixWorld();

  const evaluator = new Evaluator();
  let result: Brush;
  try {
    result = evaluator.evaluate(brushA, brushB, ADDITION);
  } catch {
    work.dispose();
    prismGeom.dispose();
    return null;
  }

  const out = result.geometry.clone();
  out.computeVertexNormals();
  work.dispose();
  prismGeom.dispose();
  return out;
}
