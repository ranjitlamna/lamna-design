import { BoxGeometry, Matrix3, Matrix4, Vector3, Vector4 } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { describe, expect, it } from 'vitest';
import { addFurnitureBrushTangents, addHorizontalFurnitureBrushTangents, furnitureBrush } from './furnitureBrush';

describe('brushed furniture surface', () => {
  const up = new Vector3(0, 1, 0);

  it.each([0, Math.PI / 2])('follows local up on front, flank and bevel at yaw %f', yaw => {
    const fixtures = [
      { geometry: new BoxGeometry(), scale: new Matrix4().makeScale(.6, .7, .03) },
      { geometry: new RoundedBoxGeometry(.6, .7, .03, 3, .005), scale: new Matrix4() },
    ];

    for (const { geometry, scale } of fixtures) {
      addFurnitureBrushTangents(geometry);
      const transform = new Matrix4().makeRotationY(yaw).multiply(scale);
      const normalTransform = new Matrix3().getNormalMatrix(transform);
      const normals = geometry.getAttribute('normal');
      const tangents = geometry.getAttribute('tangent');
      expect(tangents.count).toBe(normals.count);
      const faces = new Set<string>();
      for (let i = 0; i < normals.count; i++) {
        const local = new Vector3().fromBufferAttribute(normals, i);
        const normal = local.clone().applyNormalMatrix(normalTransform);
        const tangent = new Vector4(tangents.getX(i), tangents.getY(i), tangents.getZ(i), tangents.getW(i));
        const direction = new Vector3(tangent.x, tangent.y, tangent.z).transformDirection(transform);
        expect(direction.length()).toBeCloseTo(1);
        expect(direction.dot(normal)).toBeCloseTo(0);
        if (Math.abs(local.y) > .99999) continue;
        const projectedUp = up.clone().addScaledVector(normal, -normal.y).normalize();
        const bitangent = normal.clone().cross(direction).multiplyScalar(tangent.w);
        const brushAngle = furnitureBrush.anisotropyRotation;
        const brush = direction.multiplyScalar(Math.cos(brushAngle)).addScaledVector(bitangent, Math.sin(brushAngle));
        expect(brush.dot(projectedUp)).toBeCloseTo(1);
        faces.add(Math.abs(local.z) > .99999 ? 'front' : Math.abs(local.x) > .99999 ? 'flank' : 'bevel');
      }
      expect(faces.has('front')).toBe(true);
      expect(faces.has('flank')).toBe(true);
      if (geometry instanceof RoundedBoxGeometry) expect(faces.has('bevel')).toBe(true);
      geometry.dispose();
    }
  });

  it.each([0, Math.PI / 2])('follows a drawer bar along local width at yaw %f', yaw => {
    const geometry = new RoundedBoxGeometry(.128, .012, .012, 2, .0027);
    addHorizontalFurnitureBrushTangents(geometry);
    const transform = new Matrix4().makeRotationY(yaw);
    const width = new Vector3(1, 0, 0).transformDirection(transform);
    const normals = geometry.getAttribute('normal');
    const tangents = geometry.getAttribute('tangent');
    for (let i = 0; i < normals.count; i++) {
      const normal = new Vector3().fromBufferAttribute(normals, i).transformDirection(transform);
      const tangent = new Vector3().fromBufferAttribute(tangents, i).transformDirection(transform);
      expect(tangent.dot(normal)).toBeCloseTo(0);
      if (Math.abs(normal.dot(width)) > .99999) continue;
      const projected = width.clone().addScaledVector(normal, -normal.dot(width)).normalize();
      expect(normal.cross(tangent).dot(projected)).toBeCloseTo(1);
    }
    geometry.dispose();
  });
});
