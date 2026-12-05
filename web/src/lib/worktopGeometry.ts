import * as THREE from 'three';
import { ogeeWorktopMesh } from '@lamna/parametric';
import type { Worktop } from '@lamna/types';
import { bullnoseWorktop } from './bullnoseWorktop';

/** Plan-space metres. Depth runs from the finished top at zero into the slab. */
export function worktopGeometry(shape: THREE.Shape, thickness: number, profile: Worktop['edgeProfile']) {
  if (profile === 'bullnose') return bullnoseWorktop(shape, thickness);
  if (profile === 'ogee') {
    const ring = (path: THREE.Path) => path.getPoints().map(p => ({ x: 1000*p.x, y: 1000*p.y }));
    const mesh = ogeeWorktopMesh(ring(shape), shape.holes.map(ring), thickness*1000);
    if (mesh) {
      const geometry = new THREE.BufferGeometry();
      const positions = mesh.faces.flatMap(face => face.flatMap(i => mesh.vertices[i]!.map(v => v*.001)));
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(mesh.loopNormals.flat(), 3));
      geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(mesh.faces.length*6), 2));
      geometry.setAttribute('slabPlanUV', new THREE.Float32BufferAttribute(mesh.loopPlanUV.flatMap(p => p.map(v => v*.001)), 2));
      return geometry;
    }
  }
  const ease = profile === 'eased' && thickness >= .006 ? .0015 : 0;
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: thickness - 2 * ease, bevelEnabled: ease > 0,
    bevelThickness: ease, bevelSize: ease, bevelOffset: -ease, bevelSegments: 3,
  });
  if (ease) geometry.translate(0, 0, ease);
  return geometry;
}
