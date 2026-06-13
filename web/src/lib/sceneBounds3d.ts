import type { Space } from '@lamna/types';
import type * as THREE from 'three';

export interface SceneBounds3d {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxY: number;
}

/** Plan mm → Three.js XZ footprint bounds for the active room. */
export function bounds3dForRoom(room: Space): SceneBounds3d | null {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let maxY = 2800;
  let n = 0;

  const grow = (x: number, z: number, y = 0) => {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
    maxY = Math.max(maxY, y);
    n += 1;
  };

  for (const w of room.walls) {
    if (w.hidden) continue;
    grow(w.start.x, w.start.y, w.height ?? 2750);
    grow(w.end.x, w.end.y, w.height ?? 2750);
  }
  for (const m of room.modules) {
    if (m.hidden) continue;
    grow(m.x, m.y, m.height ?? 720);
    grow(m.x + m.width, m.y + m.depth, m.height ?? 720);
  }

  if (n === 0) return null;
  const pad = 800;
  return {
    minX: minX - pad,
    maxX: maxX + pad,
    minZ: minZ - pad,
    maxZ: maxZ + pad,
    maxY: maxY + 500,
  };
}

export function applyFitPerspectiveCamera(
  bounds: SceneBounds3d,
  camera: THREE.PerspectiveCamera,
  controls: { target: THREE.Vector3; update: () => void } | null
): void {
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cz = (bounds.minZ + bounds.maxZ) / 2;
  const span = Math.max(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ, 2000);
  const eyeY = Math.max(bounds.maxY * 0.55, span * 0.35);
  const dist = span * 0.85;
  camera.position.set(cx + dist * 0.65, eyeY, cz + dist * 0.65);
  camera.lookAt(cx, eyeY * 0.35, cz);
  camera.updateProjectionMatrix();
  if (controls?.target) {
    controls.target.set(cx, eyeY * 0.35, cz);
    controls.update();
  }
}
