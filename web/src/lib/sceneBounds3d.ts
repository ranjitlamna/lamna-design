import { catalogFurnitureParts, furnitureSubject, furnishedView, modulePlanCorners, modulePlanCenter, moduleCarcassCenterYMm, planExtents, wallSolids } from '@lamna/parametric';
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
    for (const p of modulePlanCorners(m)) grow(p.x, p.y, (m.mountBottomMm ?? 0) + m.height);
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
    for (const p of modulePlanCorners(m)) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minZ = Math.min(minZ, p.y); maxZ = Math.max(maxZ, p.y);
    }
    maxY = Math.max(maxY, (m.mountBottomMm ?? 0) + m.height);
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

/** Compose the furnished elevation for the aspect ratio of the target image. */
export function furnishedRoomView(room: Space, aspect: number) {
  const walls = room.walls.filter(w => !w.hidden);
  const bounds = planExtents({ walls });
  const subjects = room.modules.filter(m => !m.hidden && m.type !== 'massing').map(m => {
    const {x, y} = modulePlanCenter(m);
    const top = moduleCarcassCenterYMm(m, room.moduleStyles?.find(s=>s.moduleId===m.id)) + m.height / 2;
    return { x, z: y, width: m.width, depth: m.depth, yaw: ((m.orientation ?? 0) % 360 + 360) % 360,
      top, bottom: Math.min(m.mountBottomMm ?? 0, top - m.height) };
  });
  for (const decor of room.decor ?? []) {
    if (!decor.position || !decor.catalogItemId) continue;
    const subject = furnitureSubject(catalogFurnitureParts(decor));
    if (subject) subjects.push(subject);
  }
  return furnishedView({ width: bounds.width, depth: bounds.height, minX: bounds.minX, minZ: bounds.minY,
    height: Math.max(1, ...walls.map(w => w.height)), subjects,
    walls: walls.flatMap(w => wallSolids(w, room.doors ?? [], room.windows ?? [])) }, aspect);
}

/** Frame a furnished wall from its accessible side in split and full 3D views. */
export function applyFurnishedRoomCamera(room: Space, camera: THREE.PerspectiveCamera,
  controls: { target: THREE.Vector3; update: () => void }): boolean {
  const pose = furnishedRoomView(room, camera.aspect);
  if (!pose) return false;
  const [x, z, y] = pose.pos, [tx, tz, ty] = pose.target;
  camera.position.set(x, y, z);
  camera.near = 0.05;
  camera.fov = pose.fovDeg;
  camera.lookAt(tx, ty, tz);
  camera.updateProjectionMatrix();
  controls.target.set(tx, ty, tz);
  controls.update();
  return true;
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

/**
 * OrbitControls can attach after the first frames. Failed fits must not spend
 * the budget, or a slow wardrobe mount keeps the default sky camera.
 */
export function nextCameraFitFrames(framesLeft: number, fitted: boolean): number {
  if (framesLeft <= 0) return 0;
  if (!fitted) return framesLeft;
  const held = framesLeft > 20 ? 20 : framesLeft;
  return held - 1;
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
  const heightM = Math.max(bounds.maxY * MM, 0.8);
  // Stand back from a tall face, but stay in front of a 3 m room wall.
  const dist = Math.max(span * distFactor, Math.min(heightM * 0.75, 2.2));
  const tallFace = heightM > 1.8 && heightM > span * 0.65;
  const neededFov = (Math.atan((heightM * 0.62) / Math.max(dist, 0.5)) * 2 * 180) / Math.PI;
  camera.fov = tallFace && neededFov > 42 ? Math.min(70, neededFov) : 42;
  camera.near = 0.05;
  camera.position.set(cx, eyeY, cz + dist);
  camera.lookAt(cx, lookY, cz);
  camera.updateProjectionMatrix();
  if (controls?.target) {
    controls.target.set(cx, lookY, cz);
    controls.update();
  }
}
