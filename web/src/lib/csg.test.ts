// @vitest-environment node
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { booleanOp } from './csg';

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
  return Math.abs(vol);
}

describe('booleanOp', () => {
  it('subtracts a cylinder from a box (genus-1 volume drop)', () => {
    const box = new THREE.BoxGeometry(1, 1, 1);
    const cyl = new THREE.CylinderGeometry(0.2, 0.2, 1.2, 24);
    cyl.rotateX(Math.PI / 2);
    const before = meshVolume(box);
    const out = booleanOp(box, cyl, 'subtract');
    expect(out).not.toBeNull();
    const after = meshVolume(out!);
    expect(after).toBeLessThan(before);
    expect(after / before).toBeGreaterThan(0.85);
    box.dispose();
    cyl.dispose();
    out!.dispose();
  });
});
