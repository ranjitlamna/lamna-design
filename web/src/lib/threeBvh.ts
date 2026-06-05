import * as THREE from 'three';
import {
  computeBoundsTree,
  disposeBoundsTree,
  acceleratedRaycast,
} from 'three-mesh-bvh';

let installed = false;

/**
 * Patches `BufferGeometry` / `Mesh` with three-mesh-bvh raycasting. Call once
 * per app (e.g. from `<Canvas onCreated>`) before using BVH raycasts or CSG.
 */
export function ensureThreeMeshBVH(): void {
  if (installed) return;
  installed = true;
  const G = THREE.BufferGeometry.prototype as unknown as Record<string, unknown>;
  G.computeBoundsTree = computeBoundsTree as unknown;
  G.disposeBoundsTree = disposeBoundsTree as unknown;
  THREE.Mesh.prototype.raycast = acceleratedRaycast;
}
