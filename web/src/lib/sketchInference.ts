import type { Infer3dInputs, Infer3dKind, Vec3Mm } from '@lamna/parametric';
import { worldToPlaneUv } from '@lamna/parametric';
import type { Sketch3dPlane } from '../stores/workspace.store';

/** Plane UV (mm) → world point (mm, Three.js world frame). */
export function planeUvToWorldMm(plane: Sketch3dPlane, u: number, v: number): Vec3Mm {
  return {
    x: plane.o[0] + plane.u[0] * u + plane.v[0] * v,
    y: plane.o[1] + plane.u[1] * u + plane.v[1] * v,
    z: plane.o[2] + plane.u[2] * u + plane.v[2] * v,
  };
}

/** World point (mm) → plane UV (mm). Inverse of `planeUvToWorldMm`. */
export function worldMmToPlaneUv(plane: Sketch3dPlane, p: Vec3Mm): { u: number; v: number } {
  return worldToPlaneUv(
    { x: plane.o[0], y: plane.o[1], z: plane.o[2] },
    { x: plane.u[0], y: plane.u[1], z: plane.u[2] },
    { x: plane.v[0], y: plane.v[1], z: plane.v[2] },
    p
  );
}

/**
 * Inference candidates for the in-progress sketch: already-placed points become
 * endpoints, consecutive points become edges (midpoint / on-edge / parallel),
 * and the plane's own U/V axes are added as parallel references so axis locks
 * work even on tilted (wall) planes where world X/Y/Z leave the plane.
 */
export function buildSketchCandidates(
  plane: Sketch3dPlane,
  pts: { u: number; v: number }[]
): Infer3dInputs {
  const points: Infer3dInputs['points'] = pts.map((p, i) => ({
    p: planeUvToWorldMm(plane, p.u, p.v),
    ref: `pt${i}`,
    role: 'vertex',
  }));

  const segments: Infer3dInputs['segments'] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    segments.push({
      a: planeUvToWorldMm(plane, pts[i]!.u, pts[i]!.v),
      b: planeUvToWorldMm(plane, pts[i + 1]!.u, pts[i + 1]!.v),
      ref: `edge${i}`,
    });
  }

  // Plane axis references through the origin so "parallel to U / parallel to V"
  // locks are available immediately, before any edge exists.
  const axisLen = 1000;
  segments.push({
    a: planeUvToWorldMm(plane, -axisLen, 0),
    b: planeUvToWorldMm(plane, axisLen, 0),
    ref: 'plane-u',
  });
  segments.push({
    a: planeUvToWorldMm(plane, 0, -axisLen),
    b: planeUvToWorldMm(plane, 0, axisLen),
    ref: 'plane-v',
  });

  return { points, segments };
}

const KIND_COLOR: Record<Infer3dKind, string> = {
  free: '#94a3b8',
  endpoint: '#16a34a',
  midpoint: '#06b6d4',
  'on-edge': '#ef4444',
  'face-center': '#a855f7',
  'axis-x': '#ef4444',
  'axis-y': '#22c55e',
  'axis-z': '#3b82f6',
  parallel: '#ec4899',
  perpendicular: '#f97316',
  intersection: '#eab308',
};

const KIND_LABEL: Record<Infer3dKind, string> = {
  free: '',
  endpoint: 'Endpoint',
  midpoint: 'Midpoint',
  'on-edge': 'On Edge',
  'face-center': 'Face center',
  'axis-x': 'On X axis',
  'axis-y': 'On Y axis',
  'axis-z': 'On Z axis',
  parallel: 'Parallel',
  perpendicular: 'Perpendicular',
  intersection: 'Intersection',
};

export function inferKindColor(kind: Infer3dKind): string {
  return KIND_COLOR[kind];
}

export function inferKindLabel(kind: Infer3dKind): string {
  return KIND_LABEL[kind];
}
