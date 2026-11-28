/** Shared furniture-facing camera, in metres with plan depth along Y and height along Z. */
export interface BlenderCamera {
  pos: [number, number, number];
  target: [number, number, number];
  fovDeg: number;
}

export interface BlenderSubjectRoom {
  width: number;
  depth: number;
  height: number;
  minX?: number;
  minZ?: number;
  subjects?: Array<{ x: number; z: number; width: number; depth?: number; yaw: number; top: number; bottom?: number }>;
  walls?: Array<{ x: number; z: number; length: number; angleDeg: number; bottom?: number; height?: number }>;
  modules?: Array<{ x: number; z: number; width: number; depth: number; height: number; y?: number }>;
}


/** A full-height wall between the eye and subject would fill the still. */
export function blockedByWall(eye: number[], target: number[], rooms: BlenderSubjectRoom[]): boolean {
  const rx = target[0]! - eye[0]!, ry = target[1]! - eye[1]!;
  for (const room of rooms) for (const wall of room.walls ?? []) {
    const radians = wall.angleDeg * Math.PI / 180;
    const sx = Math.cos(radians) * wall.length / 1000, sy = Math.sin(radians) * wall.length / 1000;
    const qx = wall.x / 1000 - eye[0]!, qy = wall.z / 1000 - eye[1]!;
    const cross = rx * sy - ry * sx;
    if (Math.abs(cross) < 1e-8) continue;
    const t = (qx * sy - qy * sx) / cross, u = (qx * ry - qy * rx) / cross;
    const zMm = 1000 * (eye[2]! + t * (target[2]! - eye[2]!));
    const bottom = wall.bottom ?? 0;
    if (t > 0 && t < 0.99 && u >= 0 && u <= 1 && zMm >= bottom && zMm < bottom + (wall.height ?? room.height)) return true;
  }
  return false;
}

/** Fit the eight corners of every cabinet in this elevation, including the nearest front corners. */
function elevationFov(group: NonNullable<BlenderSubjectRoom['subjects']>, eye: BlenderCamera['pos'],
  target: BlenderCamera['target'], aspect: number): number {
  const dx = target[0] - eye[0], dy = target[1] - eye[1], dz = target[2] - eye[2];
  const distance = Math.hypot(dx, dy, dz), horizontal = Math.hypot(dx, dy);
  const fx = dx / distance, fy = dy / distance, fz = dz / distance;
  const rx = dy / horizontal, ry = -dx / horizontal;
  let tangent = Math.tan(54 * Math.PI / 360);
  for (const cabinet of group) {
    const yaw = cabinet.yaw * Math.PI / 180;
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    const halfWidth = cabinet.width / 2, halfDepth = (cabinet.depth ?? 0) / 2;
    for (const u of [-halfWidth, halfWidth]) for (const v of [-halfDepth, halfDepth]) {
      const x = (cabinet.x + u * cos - v * sin) / 1000 - eye[0];
      const y = (cabinet.z + u * sin + v * cos) / 1000 - eye[1];
      for (const height of [cabinet.bottom ?? 0, cabinet.top]) {
        const z = height / 1000 - eye[2];
        const depth = x * fx + y * fy + z * fz;
        if (depth <= 0.05) return Infinity;
        const right = x * rx + y * ry;
        const up = (x * ry - y * rx) * fz + z * horizontal / distance;
        // Leave a 5% margin on each edge for pulls, toe kicks and worktop projections.
        tangent = Math.max(tangent, Math.abs(right) / (0.9 * depth * aspect), Math.abs(up) / (0.9 * depth));
      }
    }
  }
  return 2 * Math.atan(tangent) * 180 / Math.PI;
}

/** Choose a furnished elevation to face from the available room interior. */
export function furnishedView(room: BlenderSubjectRoom, aspect = 16 / 9): BlenderCamera | undefined {
  if (!room.subjects?.length || !room.walls?.length) return undefined;
  const groups = new Map<string, NonNullable<BlenderSubjectRoom['subjects']>>();
  for (const subject of room.subjects) {
    const angle = subject.yaw * Math.PI / 180;
    const plane = -Math.sin(angle) * subject.x + Math.cos(angle) * subject.z;
    const key = Math.round(subject.yaw / 5) + '/' + Math.round(plane / 500);
    const group = groups.get(key) ?? [];
    group.push(subject);
    groups.set(key, group);
  }
  const ranked = [...groups.values()].sort((a, b) => b.reduce((n,m)=>n+m.width,0) - a.reduce((n,m)=>n+m.width,0));
  const x0 = (room.minX ?? 0) / 1000, y0 = (room.minZ ?? 0) / 1000;
  for (const group of ranked) {
    const angle = group[0]!.yaw * Math.PI / 180;
    const weight = group.reduce((n,m) => n + m.width, 0);
    const cx = group.reduce((n,m)=>n+m.x*m.width,0) / weight / 1000;
    const cy = group.reduce((n,m)=>n+m.z*m.width,0) / weight / 1000;
    const target: BlenderCamera['target'] = [cx, cy, Math.min(1.35, Math.max(0.65, Math.max(...group.map(m=>m.top)) / 2000))];
    const reach = Math.min(5, Math.max(room.width, room.depth) / 1000);
    // A long, narrow room can have less than a metre in front of an island.
    // Try closer interior positions while enforcing the same corner-fit limit.
    for (let d = reach; d >= 0.25; d *= 0.85) {
      for (const side of [0.22, -0.22, 0]) {
        const pos: BlenderCamera['pos'] = [cx - Math.sin(angle)*d + Math.cos(angle)*d*side,
          cy + Math.cos(angle)*d + Math.sin(angle)*d*side, Math.min(1.6, room.height / 1000 * 0.75)];
        if (pos[0] < x0 + 0.25 || pos[0] > x0 + room.width/1000 - 0.25 ||
            pos[1] < y0 + 0.25 || pos[1] > y0 + room.depth/1000 - 0.25) continue;
        if (blockedByWall(pos, target, [room])) continue;
        const fovDeg = elevationFov(group, pos, target, aspect);
        if (fovDeg <= 120) return { pos, target, fovDeg };
      }
    }
  }
  return undefined;
}
