import * as THREE from 'three';
import type { Module } from '@lamna/types';
import { polygonBounds, type Point2D } from '@lamna/parametric';
import type { Sketch3dPlane } from '../stores/workspace.store';

function v3(t: [number, number, number]): THREE.Vector3 {
  return new THREE.Vector3(t[0], t[1], t[2]);
}

/** Resize the authored outline about its local origin, including designs with stale nominal dimensions. */
export function resizedSketchProfile(mod: Module, patch: Partial<Module>): Module['massingProfile'] {
  const profile = mod.massingProfile;
  if (mod.type !== 'massing' || !profile?.uvPoints.length || mod.importMeshGeometry ||
      'massingProfile' in patch || 'importMeshGeometry' in patch ||
      (patch.width == null && patch.depth == null)) return undefined;
  const bounds = polygonBounds(profile.uvPoints.map(p => ({ x: p.u, y: p.v })));
  const width = bounds.maxX - bounds.minX;
  const depth = bounds.maxY - bounds.minY;
  const sx = patch.width != null && patch.width > 0 && width > 0 && Math.abs(width - patch.width) > 0.001 ? patch.width / width : 1;
  const sz = patch.depth != null && patch.depth > 0 && depth > 0 && Math.abs(depth - patch.depth) > 0.001 ? patch.depth / depth : 1;
  if (sx === 1 && sz === 1) return undefined;
  return { ...profile, uvPoints: profile.uvPoints.map(p => ({ u: p.u * sx, v: p.v * sz })) };
}

function toDeg(r: number): number {
  return (r * 180) / Math.PI;
}

/**
 * Builds a `massing` module whose local box aligns with sketch plane
 * (local X = u span, Y = extrusion along normal, Z = v span).
 * Positions use the same plan anchor convention as {@link ModuleMesh} massing.
 */
export function buildMassingModuleFromSketchFootprint(
  id: string,
  plane: Sketch3dPlane,
  minU: number,
  maxU: number,
  minV: number,
  maxV: number,
  extrudeMm: number
): Module {
  const O = v3(plane.o);
  const U = v3(plane.u).normalize();
  const V = v3(plane.v).normalize();
  const N = v3(plane.n).normalize();
  const cu = (minU + maxU) / 2;
  const cv = (minV + maxV) / 2;
  const w = Math.max(50, maxU - minU);
  const d = Math.max(50, maxV - minV);
  const h = Math.max(50, extrudeMm);
  const C = O.clone()
    .addScaledVector(U, cu)
    .addScaledVector(V, cv)
    .addScaledVector(N, h / 2);

  const basis = new THREE.Matrix4().makeBasis(U, N, V);
  const q = new THREE.Quaternion().setFromRotationMatrix(basis);
  const euler = new THREE.Euler().setFromQuaternion(q, 'XYZ');

  return {
    id,
    type: 'massing',
    x: C.x - w / 2,
    y: C.z - d / 2,
    width: w,
    height: h,
    depth: d,
    thick: 18,
    shelves: 0,
    drawers: 0,
    material: 'mdf-18',
    orientation: toDeg(euler.y),
    massingPitchDeg: toDeg(euler.x),
    massingRollDeg: toDeg(euler.z),
  };
}

/**
 * Same as {@link buildMassingModuleFromSketchFootprint} but stores a
 * polygonal profile (in plane-UV mm, **centred on the AABB**) on the
 * resulting module. The renderer + IFC exporter use that polygon to draw
 * a real curved/extruded shape instead of a box. Use this for circle &
 * arc sketches; rectangle sketches don't need the extra payload.
 */
export function buildMassingModuleFromSketchProfile(
  id: string,
  plane: Sketch3dPlane,
  uvPolygon: Point2D[],
  extrudeMm: number
): Module {
  const bb = polygonBounds(uvPolygon);
  const cu = (bb.minX + bb.maxX) / 2;
  const cv = (bb.minY + bb.maxY) / 2;
  const base = buildMassingModuleFromSketchFootprint(
    id,
    plane,
    bb.minX,
    bb.maxX,
    bb.minY,
    bb.maxY,
    extrudeMm
  );
  return {
    ...base,
    massingProfile: {
      kind: 'polygon',
      uvPoints: uvPolygon.map((p) => ({ u: p.x - cu, v: p.y - cv })),
    },
  };
}
