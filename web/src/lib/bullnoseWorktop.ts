import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Brush, Evaluator, SUBTRACTION } from 'three-bvh-csg';

/** Plan-space metres; z=0 at the finished top, positive into the slab. */
export function bullnoseWorktop(shape: THREE.Shape, thickness: number): THREE.BufferGeometry {
  const points = shape.getPoints();
  if (points.length > 1 && points[0]!.equals(points[points.length - 1]!)) points.pop();
  const outer = new THREE.Shape(points);
  // A roll cannot consume more than half the local web of material.
  let clearance = thickness;
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!;
    for (let j = 0; j < points.length; j++) {
      const k = (j + 1) % points.length;
      if (j === i || k === i) continue;
      const a = points[j]!, b = points[k]!;
      const edge = b.clone().sub(a), lengthSq = edge.lengthSq();
      if (!lengthSq) continue;
      const t = THREE.MathUtils.clamp(p.clone().sub(a).dot(edge) / lengthSq, 0, 1);
      clearance = Math.min(clearance, p.distanceTo(edge.multiplyScalar(t).add(a)));
    }
  }
  const radius = clearance * .499995;
  const rolled = new THREE.ExtrudeGeometry(outer, {
    depth: thickness - 2*radius, bevelEnabled: true, bevelSize: radius, bevelThickness: radius,
    bevelOffset: -radius, bevelSegments: 12,
  });
  rolled.translate(0, 0, radius);
  // The creased-normal helper hashes positions at 0.01 model units.
  // Work in millimetres here so adjacent bands on a small roll stay distinct.
  rolled.scale(1000, 1000, 1000);
  const smooth = toCreasedNormals(rolled, THREE.MathUtils.degToRad(25));
  smooth.scale(.001, .001, .001);
  if (smooth !== rolled) rolled.dispose();
  if (!shape.holes.length) return smooth;

  // Cut the openings after rolling the outside; sink dimensions are independent of the finish.
  const evaluator = new Evaluator();
  evaluator.useGroups = false;
  evaluator.attributes = ['position', 'normal', 'uv'];
  let stock = new Brush(smooth);
  for (const hole of shape.holes) {
    const cutter = new THREE.ExtrudeGeometry(new THREE.Shape(hole.getPoints()), {
      depth: thickness + .002, bevelEnabled: false,
    }).translate(0, 0, -.001);
    const cut = evaluator.evaluate(stock, new Brush(cutter), SUBTRACTION);
    stock.geometry.dispose();
    cutter.dispose();
    stock = cut;
  }
  return stock.geometry;
}
