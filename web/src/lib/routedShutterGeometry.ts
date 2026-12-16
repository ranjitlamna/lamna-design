import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Brush, Evaluator, SUBTRACTION } from 'three-bvh-csg';
import { laminateSampleUv, panelInnerFace, shutterRouteCutters, type PanelSolid, type ShutterRouterBit } from '@lamna/parametric';
import type { PanelSample } from '@lamna/types';

const blankMaterial = new THREE.MeshBasicMaterial();
const cutMaterial = new THREE.MeshBasicMaterial();

/** Return a panel-local mesh in metres. All boolean operations use normalised
 * stock coordinates, so tiny cutters on a large installed cabinet stay stable. */
export function routedShutterGeometry(solid: PanelSolid, sample?: PanelSample, taped: number[] = [],
  preset?: ShutterRouterBit, edgeRadius?: number) {
  const bits = preset ? [preset] : shutterRouteCutters(solid);
  if (!bits.length) return undefined;
  const evaluator = new Evaluator();
  evaluator.useGroups = edgeRadius !== undefined;
  evaluator.attributes = ['position'];
  const [w,h,d] = solid.boxSize;
  const blank = edgeRadius === undefined ? new THREE.BoxGeometry(1, 1, 1)
    : new RoundedBoxGeometry(w, h, d, 3, edgeRadius).scale(1/w,1/h,1/d);
  blank.clearGroups();
  let stock = new Brush(blank, blankMaterial);
  for (const bit of bits) {
    const toolGeometry = new THREE.BufferGeometry();
    toolGeometry.setAttribute('position', new THREE.Float32BufferAttribute(bit.vertices.flat(), 3));
    toolGeometry.setIndex(bit.faces.flatMap(f => f.length === 4 ? [f[0]!,f[1]!,f[2]!,f[0]!,f[2]!,f[3]!] : f));
    const tool = new Brush(toolGeometry, cutMaterial);
    const next = evaluator.evaluate(stock, tool, SUBTRACTION);
    stock.geometry.dispose();
    toolGeometry.dispose();
    stock = next;
  }
  const out = stock.geometry.index ? stock.geometry.toNonIndexed() : stock.geometry;
  if (out !== stock.geometry) stock.geometry.dispose();
  const points = out.getAttribute('position');
  const uv = new Float32Array(points.count * 2);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const inner = panelInnerFace(solid.role, solid.boxSize);
  const material = Array.isArray(stock.material) ? stock.material : [stock.material];
  const cutGroups = edgeRadius === undefined ? [] : out.groups.filter(group => material[group.materialIndex ?? 0] === cutMaterial);
  out.clearGroups();
  for (let i = 0; i < points.count; i += 3) {
    a.fromBufferAttribute(points,i);
    b.fromBufferAttribute(points,i+1).sub(a);
    c.fromBufferAttribute(points,i+2).sub(a);
    const n = b.cross(c).normalize();
    const axis = Math.abs(n.x) > Math.abs(n.y) && Math.abs(n.x) > Math.abs(n.z) ? 'x' :
      Math.abs(n.y) > Math.abs(n.z) ? 'y' : 'z';
    const sign = n[axis] >= 0 ? 1 : -1;
    const face = (axis === 'x' ? 0 : axis === 'y' ? 2 : 4) + (sign < 0 ? 1 : 0);
    const cut = edgeRadius === undefined
      ? !(Math.abs(n[axis]) > .99999 && Math.abs(a[axis]*sign-.5) < .00001)
      : cutGroups.some(group => i >= group.start && i < group.start + group.count);
    const slot = cut ? 6 : face;
    const last = out.groups[out.groups.length-1];
    if (last && last.materialIndex === slot) last.count += 3;
    else out.addGroup(i, 3, slot);
    const mapping = slot === inner ? sample?.inner : sample?.outer;
    for (let j = i; j < i+3; j++) {
      const x = points.getX(j), y = points.getY(j), z = points.getZ(j);
      const u = axis === 'x' ? -sign*z : axis === 'z' ? sign*x : x;
      const v = axis === 'y' ? -sign*z : y;
      const coords = mapping && !taped.includes(slot)
        ? laminateSampleUv(u*(axis === 'x' ? d : w), v*(axis === 'y' ? d : h), mapping)
        : [u+.5, v+.5];
      uv[j*2] = coords[0]!;
      uv[j*2+1] = coords[1]!;
    }
  }
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.scale(w/1000,h/1000,d/1000);
  out.computeVertexNormals();
  out.setIndex(Array.from({ length: points.count }, (_, i) => i));
  return out;
}
