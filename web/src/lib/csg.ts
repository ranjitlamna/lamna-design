import * as THREE from 'three';
import { Brush, Evaluator, ADDITION, SUBTRACTION, INTERSECTION } from 'three-bvh-csg';

export type CsgOp = 'union' | 'subtract' | 'intersect';

const CSG_OP = {
  union: ADDITION,
  subtract: SUBTRACTION,
  intersect: INTERSECTION,
} as const;

/**
 * Run a boolean CSG op on two buffer geometries (world-aligned; no transforms applied).
 * Returns merged geometry or null on failure. Clones and disposes input clones.
 */
export function booleanOp(
  a: THREE.BufferGeometry,
  b: THREE.BufferGeometry,
  op: CsgOp
): THREE.BufferGeometry | null {
  const geomA = a.clone();
  const geomB = b.clone();
  geomA.clearGroups();
  geomB.clearGroups();
  if (!geomA.getAttribute('normal')) geomA.computeVertexNormals();
  if (!geomB.getAttribute('normal')) geomB.computeVertexNormals();

  const brushA = new Brush(geomA);
  const brushB = new Brush(geomB);
  brushA.updateMatrixWorld();
  brushB.updateMatrixWorld();

  const evaluator = new Evaluator();
  evaluator.attributes = ['position', 'normal'];
  try {
    const result = evaluator.evaluate(brushA, brushB, CSG_OP[op]);
    const out = result.geometry.clone();
    out.computeVertexNormals();
    return out;
  } catch {
    return null;
  } finally {
    geomA.dispose();
    geomB.dispose();
  }
}
