import type { Space } from '@lamna/types';
import type * as THREE from 'three';

/** Plan millimetres → Three.js world metres (matches Preview3D `M`). */
const MM = 0.001;

/** Pull camera back ~12% for client-review framing (rev 10 P0). */
export const PRESENTATION_CAMERA_PADDING = 1.12;

export interface SceneBounds3d {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxY: number;
}

/** Plan mm bounds for the active room (values in millimetres). */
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

/** Tight bounds on visible modules — avoids framing empty floor at room centroid (rev 18). */
export function bounds3dForModules(room: Space): SceneBounds3d | null {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let maxY = 720;
  let n = 0;

  for (const m of room.modules) {
    if (m.hidden) continue;
    minX = Math.min(minX, m.x);
    maxX = Math.max(maxX, m.x + m.width);
    minZ = Math.min(minZ, m.y);
    maxZ = Math.max(maxZ, m.y + m.depth);
    maxY = Math.max(maxY, m.height ?? 720);
    n += 1;
  }

  if (n === 0) return null;
  const pad = 350;
  return {
    minX: minX - pad,
    maxX: maxX + pad,
    minZ: minZ - pad,
    maxZ: maxZ + pad,
    maxY: maxY + 250,
  };
}

/** Prefer module run for AI/presentation framing; fall back to full room shell. */
export function bounds3dForPresentation(room: Space): SceneBounds3d | null {
  return bounds3dForModules(room) ?? bounds3dForRoom(room);
}

export function applyFitPerspectiveCamera(
  bounds: SceneBounds3d,
  camera: THREE.PerspectiveCamera,
  controls: { target: THREE.Vector3; update: () => void } | null,
  opts?: { presentationPadding?: number }
): void {
  const pad = opts?.presentationPadding ?? PRESENTATION_CAMERA_PADDING;
  const cx = ((bounds.minX + bounds.maxX) / 2) * MM;
  const cz = ((bounds.minZ + bounds.maxZ) / 2) * MM;
  const span = Math.max(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ, 2000) * MM * pad;
  const eyeY = Math.max(bounds.maxY * MM * 0.55, span * 0.35);
  const dist = span * 0.85 * pad;
  camera.position.set(cx + dist * 0.65, eyeY, cz + dist * 0.65);
  camera.lookAt(cx, eyeY * 0.35, cz);
  camera.updateProjectionMatrix();
  if (controls?.target) {
    controls.target.set(cx, eyeY * 0.35, cz);
    controls.update();
  }
}

/** Eye-level interior shot — frames cabinet run, not empty floor (SketchUp AI Render, rev 18). */
export function applyInteriorPresentationCamera(
  bounds: SceneBounds3d,
  camera: THREE.PerspectiveCamera,
  controls: { target: THREE.Vector3; update: () => void } | null
): void {
  const cx = ((bounds.minX + bounds.maxX) / 2) * MM;
  const cz = ((bounds.minZ + bounds.maxZ) / 2) * MM;
  const spanX = Math.max(bounds.maxX - bounds.minX, 800) * MM;
  const spanZ = Math.max(bounds.maxZ - bounds.minZ, 800) * MM;
  const span = Math.max(spanX, spanZ) * PRESENTATION_CAMERA_PADDING;
  const cabinetMidY = Math.min((bounds.maxY * MM) * 0.45, 1.05);
  const eyeY = Math.min(1.65, Math.max(1.38, cabinetMidY + 0.55));
  const lookY = Math.max(0.85, cabinetMidY);
  const distFactor = span < 3.5 ? 0.5 : span < 5.5 ? 0.58 : 0.65;
  const dist = span * distFactor;
  camera.fov = 42;
  camera.near = 0.05;
  camera.position.set(cx, eyeY, cz + dist);
  camera.lookAt(cx, lookY, cz);
  camera.updateProjectionMatrix();
  if (controls?.target) {
    controls.target.set(cx, lookY, cz);
    controls.update();
  }
}
