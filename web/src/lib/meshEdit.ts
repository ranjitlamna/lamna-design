import * as THREE from 'three';
import { meshCornerNormals } from '@lamna/parametric';
import { collectCoplanarRegion, countTriangles } from './meshPushPull';

/** Delete triangles whose seed faces belong to `faceIndices`. */
export function deleteFaces(
  geometry: THREE.BufferGeometry,
  faceIndices: number[]
): THREE.BufferGeometry {
  const remove = new Set<number>();
  for (const f of faceIndices) {
    for (const t of collectCoplanarRegion(geometry, f)) remove.add(t);
  }
  const triCount = countTriangles(geometry);
  const keep: number[] = [];
  const idx = geometry.index;
  const pos = geometry.getAttribute('position');
  const remap = new Map<number, number>();
  const outPos: number[] = [];
  const pushVert = (vi: number) => {
    let ni = remap.get(vi);
    if (ni === undefined) {
      ni = outPos.length / 3;
      remap.set(vi, ni);
      outPos.push(pos.getX(vi), pos.getY(vi), pos.getZ(vi));
    }
    return ni;
  };
  for (let t = 0; t < triCount; t++) {
    if (remove.has(t)) continue;
    const at = (i: number) => (idx ? idx.getX(t * 3 + i) : t * 3 + i);
    keep.push(pushVert(at(0)), pushVert(at(1)), pushVert(at(2)));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  if (keep.length) g.setIndex(keep);
  g.computeVertexNormals();
  return g;
}

export function flipNormals(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geometry.clone();
  const idx = g.index;
  if (idx) {
    for (let i = 0; i < idx.count; i += 3) {
      const a = idx.getX(i);
      const c = idx.getX(i + 2);
      idx.setX(i, c);
      idx.setX(i + 2, a);
    }
  } else {
    const pos = g.getAttribute('position');
    const arr = pos.array as Float32Array;
    for (let i = 0; i < arr.length; i += 9) {
      const ax = arr[i]!;
      const ay = arr[i + 1]!;
      const az = arr[i + 2]!;
      arr[i] = arr[i + 3]!;
      arr[i + 1] = arr[i + 4]!;
      arr[i + 2] = arr[i + 5]!;
      arr[i + 3] = ax;
      arr[i + 4] = ay;
      arr[i + 5] = az;
    }
    pos.needsUpdate = true;
  }
  g.computeVertexNormals();
  return g;
}

/** Preserve sharp corners using the same face-corner normals as native renders. */
export function recomputeSmoothNormals(
  geometry: THREE.BufferGeometry,
  angleDeg = 40
): THREE.BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  const normals = meshCornerNormals({ positions: Array.from(g.getAttribute('position').array) }, angleDeg);
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return g;
}

export function boundingBoxSize(geometry: THREE.BufferGeometry): { x: number; y: number; z: number } {
  geometry.computeBoundingBox();
  const b = geometry.boundingBox!;
  return { x: b.max.x - b.min.x, y: b.max.y - b.min.y, z: b.max.z - b.min.z };
}

/** Scale geometry so its AABB matches target dimensions (metres). */
export function scaleGeometryToDimensions(
  geometry: THREE.BufferGeometry,
  widthM: number,
  heightM: number,
  depthM: number
): THREE.BufferGeometry {
  const g = geometry.clone();
  g.computeBoundingBox();
  const b = g.boundingBox!;
  const sx = widthM / Math.max(1e-9, b.max.x - b.min.x);
  const sy = heightM / Math.max(1e-9, b.max.y - b.min.y);
  const sz = depthM / Math.max(1e-9, b.max.z - b.min.z);
  const cx = (b.min.x + b.max.x) / 2;
  const cy = (b.min.y + b.max.y) / 2;
  const cz = (b.min.z + b.max.z) / 2;
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    pos.setX(i, (pos.getX(i) - cx) * sx);
    pos.setY(i, (pos.getY(i) - cy) * sy);
    pos.setZ(i, (pos.getZ(i) - cz) * sz);
  }
  pos.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}

export function mergeCoplanarFaces(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geometry.clone();
  const pos = g.getAttribute('position');
  const key = (x: number, y: number, z: number) =>
    `${Math.round(x * 1e6)}:${Math.round(y * 1e6)}:${Math.round(z * 1e6)}`;
  const map = new Map<string, number>();
  const out: number[] = [];
  const idx = g.index;
  const triCount = idx ? idx.count / 3 : pos.count / 3;
  for (let t = 0; t < triCount; t++) {
    for (let v = 0; v < 3; v++) {
      const vi = idx ? idx.getX(t * 3 + v) : t * 3 + v;
      const k = key(pos.getX(vi), pos.getY(vi), pos.getZ(vi));
      if (!map.has(k)) {
        map.set(k, out.length / 3);
        out.push(pos.getX(vi), pos.getY(vi), pos.getZ(vi));
      }
    }
  }
  const welded = new THREE.BufferGeometry();
  welded.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  const indices: number[] = [];
  for (let t = 0; t < triCount; t++) {
    for (let v = 0; v < 3; v++) {
      const vi = idx ? idx.getX(t * 3 + v) : t * 3 + v;
      const k = key(pos.getX(vi), pos.getY(vi), pos.getZ(vi));
      indices.push(map.get(k)!);
    }
  }
  welded.setIndex(indices);
  welded.computeVertexNormals();
  return welded;
}
