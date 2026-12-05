/** Blender camera in metres. Plan depth is Y, up is Z. */

import { blockedByWall, furnishedView, interiorRoomOverview, roomCameraEyeClear, type BlenderCamera, type BlenderSubjectRoom } from '@lamna/parametric';
export type { BlenderCamera, BlenderSubjectRoom } from '@lamna/parametric';

interface BoundsM {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

function grow(bounds: BoundsM, x: number, y: number, z: number) {
  bounds.minX = Math.min(bounds.minX, x);
  bounds.maxX = Math.max(bounds.maxX, x);
  bounds.minY = Math.min(bounds.minY, y);
  bounds.maxY = Math.max(bounds.maxY, y);
  bounds.minZ = Math.min(bounds.minZ, z);
  bounds.maxZ = Math.max(bounds.maxZ, z);
}

/** Millimetre scene boxes → metres. Modules win; walls are the fallback. */
export function subjectBoundsMetres(rooms: BlenderSubjectRoom[]): BoundsM | null {
  const bounds: BoundsM = {
    minX: Infinity,
    maxX: -Infinity,
    minY: Infinity,
    maxY: -Infinity,
    minZ: Infinity,
    maxZ: -Infinity,
  };
  let n = 0;
  for (const room of rooms) {
    for (const mod of room.modules ?? []) {
      const x = mod.x / 1000;
      const y = mod.z / 1000;
      const z = (mod.y ?? mod.height / 2) / 1000;
      grow(bounds, x, y, 0);
      grow(bounds, x + mod.width / 1000, y + mod.depth / 1000, z + mod.height / 2000);
      n += 1;
    }
  }
  if (n === 0) {
    for (const room of rooms) {
      for (const wall of room.walls ?? []) {
        const x = wall.x / 1000;
        const y = wall.z / 1000;
        const rad = (wall.angleDeg * Math.PI) / 180;
        const len = wall.length / 1000;
        grow(bounds, x, y, 0);
        grow(bounds, x + Math.cos(rad) * len, y + Math.sin(rad) * len, (room.height || 2700) / 1000);
        n += 1;
      }
    }
  }
  if (n === 0) return null;
  return bounds;
}

export function interiorCameraForBounds(bounds: BoundsM): BlenderCamera {
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cy = (bounds.minY + bounds.maxY) / 2;
  const span = Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY, 0.8);
  const half = (42 / 2) * (Math.PI / 180);
  const pull = Math.max(2.2, (span * 1.15) / (2 * Math.tan(half)));
  const eyeZ = 1.55;
  return {
    pos: [cx, cy - pull, eyeZ],
    target: [cx, cy, Math.min(1.1, Math.max(0.7, bounds.maxZ * 0.45))],
    fovDeg: 42,
  };
}

/** A saved camera is kept when its target sits on the subject and the camera is not kilometres away. */
export function cameraTargetsSubject(camera: BlenderCamera, bounds: BoundsM): boolean {
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cy = (bounds.minY + bounds.maxY) / 2;
  const cz = Math.max(0.7, Math.min(1.2, (bounds.minZ + bounds.maxZ) / 2));
  const span = Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY, 1);
  const [tx, ty, tz] = camera.target;
  if (Math.hypot(tx - cx, ty - cy, tz - cz) > Math.max(0.6, span * 0.35)) return false;
  const [px, py, pz] = camera.pos;
  const inside =
    px > bounds.minX &&
    px < bounds.maxX &&
    py > bounds.minY &&
    py < bounds.maxY &&
    pz > 0.05 &&
    pz < bounds.maxZ;
  if (inside) return false;
  const dist = Math.hypot(px - cx, py - cy, pz - cz);
  return dist > Math.max(1.6, span * 0.45) && dist < Math.max(12, span * 6);
}

export function cameraForScene(scene: {
  rooms: BlenderSubjectRoom[];
  camera?: BlenderCamera;
}, aspect = 16 / 9): BlenderCamera | undefined {
  const bounds = subjectBoundsMetres(scene.rooms);
  if (!bounds) return scene.camera;
  const room = scene.rooms[0];
  const interior = room && furnishedView(room, aspect);
  const eye = scene.camera?.pos;
  const inRoom = !(interior || room?.floorOutline) || (eye && room && roomCameraEyeClear(eye, room) &&
    eye[0] > (room.minX ?? 0)/1000 && eye[0] < ((room.minX ?? 0)+room.width)/1000 &&
    eye[1] > (room.minZ ?? 0)/1000 && eye[1] < ((room.minZ ?? 0)+room.depth)/1000);
  // A designer may aim at a loose sofa or bed far from the cabinetry bounds.
  const camera = scene.camera;
  const targetsFurniture = camera && room?.subjects?.some(subject => {
    const yaw = subject.yaw * Math.PI / 180;
    const w = subject.width, d = subject.depth ?? 0;
    const dx = (Math.abs(Math.cos(yaw)) * w + Math.abs(Math.sin(yaw)) * d) / 2;
    const dy = (Math.abs(Math.sin(yaw)) * w + Math.abs(Math.cos(yaw)) * d) / 2;
    return cameraTargetsSubject(camera, {
      minX: (subject.x - dx) / 1000, maxX: (subject.x + dx) / 1000,
      minY: (subject.z - dy) / 1000, maxY: (subject.z + dy) / 1000,
      minZ: (subject.bottom ?? 0) / 1000, maxZ: subject.top / 1000,
    });
  });
  if (scene.camera && inRoom && (targetsFurniture || cameraTargetsSubject(scene.camera, bounds)) && !blockedByWall(scene.camera.pos, scene.camera.target, scene.rooms)) return scene.camera;
  const automatic = interior ?? (room && interiorRoomOverview(room));
  if (automatic) return automatic;
  const framed = interiorCameraForBounds(bounds);
  const usable = (pos: BlenderCamera['pos']) =>
    (!room?.floorOutline || roomCameraEyeClear(pos, room)) && !blockedByWall(pos, framed.target, scene.rooms);
  if (usable(framed.pos)) return framed;
  const [cx, cy] = framed.target;
  const reach = Math.hypot(framed.pos[0] - cx, framed.pos[1] - cy);
  for (const factor of [1, 0.8, 0.6, 0.4]) {
    for (const angle of [90, 45, 135, 0, 180, -45, -135, -90]) {
      const rad = angle * Math.PI / 180;
      const pos: BlenderCamera['pos'] = [cx + Math.cos(rad) * reach * factor, cy + Math.sin(rad) * reach * factor, framed.pos[2]];
      if (usable(pos)) return { ...framed, pos };
    }
  }
  return framed;
}
