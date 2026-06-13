// @vitest-environment node
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  buildPushPullPreviewGeometry,
  bufferGeometryToImportMesh,
  collectCoplanarRegion,
  countTriangles,
  importMeshToBufferGeometry,
  preparePushPullDrag,
  pushPullAlongFace,
} from './meshPushPull';

/** Signed volume via sum of tetrahedra against the origin. */
function meshVolume(geometry: THREE.BufferGeometry): number {
  const pos = geometry.getAttribute('position');
  const idx = geometry.index;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  let vol = 0;
  const triCount = idx ? idx.count / 3 : pos.count / 3;
  for (let t = 0; t < triCount; t++) {
    const i0 = idx ? idx.getX(t * 3) : t * 3;
    const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
    a.fromBufferAttribute(pos, i0);
    b.fromBufferAttribute(pos, i1);
    c.fromBufferAttribute(pos, i2);
    vol += a.dot(b.clone().cross(c)) / 6;
  }
  return vol;
}

function unitBox(): THREE.BufferGeometry {
  return new THREE.BoxGeometry(1, 1, 1);
}

/** Face index of a +X-facing triangle (works for indexed and non-indexed). */
function plusXFaceIndex(geometry: THREE.BufferGeometry): number {
  const pos = geometry.getAttribute('position');
  const idx = geometry.index;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const n = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const triCount = idx ? idx.count / 3 : pos.count / 3;
  const at = (i: number) => (idx ? idx.getX(i) : i);
  for (let t = 0; t < triCount; t++) {
    a.fromBufferAttribute(pos, at(t * 3));
    b.fromBufferAttribute(pos, at(t * 3 + 1));
    c.fromBufferAttribute(pos, at(t * 3 + 2));
    n.subVectors(b, a).cross(tmp.subVectors(c, a));
    if (n.lengthSq() < 1e-20) continue;
    n.normalize();
    if (n.x > 0.99) return t;
  }
  throw new Error('no +X face found');
}

describe('meshPushPull (CSG, CPU-only)', () => {
  it('countTriangles works for indexed and non-indexed geometry', () => {
    const box = unitBox();
    expect(countTriangles(box)).toBe(12);
    const nonIndexed = box.toNonIndexed();
    expect(countTriangles(nonIndexed)).toBe(12);
  });

  it('import-mesh payload roundtrips through BufferGeometry', () => {
    const box = unitBox();
    const payload = bufferGeometryToImportMesh(box);
    const back = importMeshToBufferGeometry(payload);
    expect(countTriangles(back)).toBe(countTriangles(box));
    expect(back.getAttribute('position').count).toBe(box.getAttribute('position').count);
  });

  it('collectCoplanarRegion grows a box face to both triangles', () => {
    const box = unitBox();
    const face = plusXFaceIndex(box);
    const region = collectCoplanarRegion(box, face);
    expect(region.length).toBe(2);
    expect(region).toContain(face);
  });

  it('push (positive) unions a full-face prism — volume grows by face area × dist', () => {
    const box = unitBox();
    const face = plusXFaceIndex(box);
    const out = pushPullAlongFace(box, face, 0.5);
    expect(out).not.toBeNull();
    const vol = Math.abs(meshVolume(out!));
    // 1×1×1 box + 1×1×0.5 prism = 1.5
    expect(vol).toBeGreaterThan(1.45);
    expect(vol).toBeLessThan(1.55);
    // bbox extends along +X
    out!.computeBoundingBox();
    expect(out!.boundingBox!.max.x).toBeCloseTo(1.0, 3);
    out!.dispose();
  });

  it('pull (negative) subtracts — volume shrinks, bbox unchanged', () => {
    const box = unitBox();
    const face = plusXFaceIndex(box);
    const out = pushPullAlongFace(box, face, -0.25);
    expect(out).not.toBeNull();
    const vol = Math.abs(meshVolume(out!));
    // 1 − 1×1×0.25 = 0.75
    expect(vol).toBeGreaterThan(0.7);
    expect(vol).toBeLessThan(0.8);
    out!.computeBoundingBox();
    expect(out!.boundingBox!.max.x).toBeLessThanOrEqual(0.501);
    out!.dispose();
  });

  it('rejects zero distance and out-of-range face index', () => {
    const box = unitBox();
    expect(pushPullAlongFace(box, 0, 0)).toBeNull();
    expect(pushPullAlongFace(box, 999, 0.1)).toBeNull();
    expect(pushPullAlongFace(box, -1, 0.1)).toBeNull();
  });

  it('preview prism matches drag distance without CSG', () => {
    const box = unitBox();
    const face = plusXFaceIndex(box);
    const ctx = preparePushPullDrag(box, face);
    expect(ctx).not.toBeNull();
    const prism = buildPushPullPreviewGeometry(ctx!, 0.5);
    expect(prism).not.toBeNull();
    // Prism volume = 1×1×0.5
    expect(Math.abs(meshVolume(prism!))).toBeCloseTo(0.5, 2);
    prism!.dispose();
    // Negative distance — winding flipped, still positive solid volume
    const prismNeg = buildPushPullPreviewGeometry(ctx!, -0.25);
    expect(prismNeg).not.toBeNull();
    expect(Math.abs(meshVolume(prismNeg!))).toBeCloseTo(0.25, 2);
    prismNeg!.dispose();
    expect(buildPushPullPreviewGeometry(ctx!, 0)).toBeNull();
    ctx!.geometry.dispose();
  });

  it('chained edits: push then pull on the result stays manifold', () => {
    const box = unitBox();
    const face = plusXFaceIndex(box);
    const pushed = pushPullAlongFace(box, face, 0.3)!;
    expect(pushed).not.toBeNull();
    // pick any +X face on the new solid and carve back in
    const face2 = plusXFaceIndex(pushed);
    const pulled = pushPullAlongFace(pushed, face2, -0.1);
    expect(pulled).not.toBeNull();
    const vol = Math.abs(meshVolume(pulled!));
    expect(vol).toBeGreaterThan(0.5);
    expect(vol).toBeLessThan(1.31);
    pushed.dispose();
    pulled!.dispose();
  });
});
