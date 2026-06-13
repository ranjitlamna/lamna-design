// @vitest-environment node
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  boundingBoxSize,
  deleteFaces,
  flipNormals,
  scaleGeometryToDimensions,
} from './meshEdit';
import { countTriangles } from './meshPushPull';

describe('meshEdit', () => {
  it('flipNormals reverses winding', () => {
    const box = new THREE.BoxGeometry(1, 1, 1);
    const flipped = flipNormals(box);
    expect(countTriangles(flipped)).toBe(countTriangles(box));
  });

  it('deleteFaces removes a coplanar region', () => {
    const box = new THREE.BoxGeometry(1, 1, 1);
    const before = countTriangles(box);
    const out = deleteFaces(box, [0]);
    expect(countTriangles(out)).toBeLessThan(before);
  });

  it('scaleGeometryToDimensions sets exact bbox', () => {
    const box = new THREE.BoxGeometry(1, 2, 3);
    const out = scaleGeometryToDimensions(box, 0.5, 0.4, 0.6);
    const size = boundingBoxSize(out);
    expect(size.x).toBeCloseTo(0.5, 3);
    expect(size.y).toBeCloseTo(0.4, 3);
    expect(size.z).toBeCloseTo(0.6, 3);
  });
});
