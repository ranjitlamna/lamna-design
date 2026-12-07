import { pointInPolygon } from './placementWarnings.js';
import type { CameraBookmark } from '@lamna/types';
import type { StructureRenderBox } from './roomStructure.js';

/** Shared furniture-facing camera, in metres with plan depth along Y and height along Z. */
export interface BlenderCamera {
  pos: [number, number, number];
  target: [number, number, number];
  fovDeg: number;
  keepVerticals?: boolean;
  nearClipM?: number;
}

/** Convert a saved editor camera from Y-up to the native still's plan/depth/height order. */
export function savedViewToBlenderCamera(pose: Pick<CameraBookmark, 'position' | 'target' | 'fov'>): BlenderCamera {
  const convert = ([x, height, depth]: CameraBookmark['position']): BlenderCamera['pos'] => [x, depth, height];
  return { pos: convert(pose.position), target: convert(pose.target), fovDeg: pose.fov };
}

export interface BlenderSubjectRoom {
  width: number;
  depth: number;
  height: number;
  minX?: number;
  minZ?: number;
  subjects?: Array<{ x: number; z: number; width: number; depth?: number; yaw: number; top: number; bottom?: number; furnitureFrontDeg?: number; sanitaryFrontDeg?: number; vanityMirror?: boolean; bed?: boolean; cabinet?: boolean; hangingLight?: boolean }>;
  walls?: Array<{ x: number; z: number; length: number; angleDeg: number; thickness?: number; bottom?: number; height?: number }>;
  floorOutline?: Array<{ x: number; y: number }>;
  structures?: StructureRenderBox[];
  modules?: Array<{ x: number; z: number; width: number; depth: number; height: number; y?: number }>;
}

/** Keep an automatic eye clear of solid walls and furniture at lens height. */
export function roomCameraEyeClear(eye: BlenderCamera['pos'], room: BlenderSubjectRoom): boolean {
  const x = eye[0] * 1000, y = eye[1] * 1000, height = eye[2] * 1000;
  const clearance = 65;
  if (height <= clearance || height >= room.height - clearance) return false;
  if (room.floorOutline && !pointInPolygon({ x, y }, room.floorOutline)) return false;
  for (const wall of room.walls ?? []) {
    const bottom = wall.bottom ?? 0;
    if (height < bottom - clearance || height > bottom + (wall.height ?? room.height) + clearance) continue;
    const angle = wall.angleDeg * Math.PI / 180;
    const dx = x - wall.x, dy = y - wall.z;
    const along = dx * Math.cos(angle) + dy * Math.sin(angle);
    const across = -dx * Math.sin(angle) + dy * Math.cos(angle);
    if (along > -clearance && along < wall.length + clearance &&
        Math.abs(across) < (wall.thickness ?? 0) / 2 + clearance) return false;
  }
  for (const subject of room.subjects ?? []) {
    if (height < (subject.bottom ?? 0) - clearance || height > subject.top + clearance) continue;
    const angle = subject.yaw * Math.PI / 180;
    const dx = x - subject.x, dy = y - subject.z;
    if (Math.abs(dx * Math.cos(angle) + dy * Math.sin(angle)) < subject.width / 2 + clearance &&
        Math.abs(-dx * Math.sin(angle) + dy * Math.cos(angle)) < (subject.depth ?? 0) / 2 + clearance) return false;
  }
  for (const box of room.structures ?? []) {
    if (Math.abs(height - box.y) > box.height / 2 + clearance) continue;
    const angle = box.rotation * Math.PI / 180;
    const dx = x - box.x, dy = y - box.z;
    if (Math.abs(dx * Math.cos(angle) + dy * Math.sin(angle)) < box.width / 2 + clearance &&
        Math.abs(-dx * Math.sin(angle) + dy * Math.cos(angle)) < box.depth / 2 + clearance) return false;
  }
  return true;
}

/** Look down the open length of an enclosed room when there is no usable furniture composition. */
export function interiorRoomOverview(room: BlenderSubjectRoom): BlenderCamera | undefined {
  if (!room.floorOutline) return undefined;
  const eyeHeight = Math.min(1.55, room.height / 1000 * .62);
  const targetHeight = Math.min(1.35, eyeHeight);
  const point = (x: number, y: number, height: number): BlenderCamera['pos'] => [
    ((room.minX ?? 0) + x * room.width) / 1000,
    ((room.minZ ?? 0) + y * room.depth) / 1000,
    height,
  ];
  for (const alongX of [room.width >= room.depth, room.width < room.depth]) {
    const span = alongX ? room.width : room.depth;
    if (span < 600) continue;
    const inset = Math.max(.035, Math.min(.25, 350 / span));
    const views: ReadonlyArray<readonly [number, number]> = [[inset, 1 - inset], [1 - inset, inset], [.25, .75], [.75, .25]];
    for (const lane of [.5, .25, .75]) {
      for (const [start, end] of views) {
        const pos = alongX ? point(start, lane, eyeHeight) : point(lane, start, eyeHeight);
        const target = alongX ? point(end, lane, targetHeight) : point(lane, end, targetHeight);
        if (!roomCameraEyeClear(pos, room) || !roomCameraEyeClear(target, room) || blockedByRoomGeometry(pos, target, [room])) continue;
        return { pos, target, fovDeg: 52 };
      }
    }
  }
  return undefined;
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

/** Check the full eye-to-subject segment against the visible room shell and structural solids. */
export function blockedByRoomGeometry(eye: number[], target: number[], rooms: BlenderSubjectRoom[]): boolean {
  if (blockedByWall(eye, target, rooms)) return true;
  for (const room of rooms) for (const box of room.structures ?? []) {
    const angle = box.rotation * Math.PI / 180;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const local = (point: number[]) => {
      const x = point[0]! * 1000 - box.x, y = point[1]! * 1000 - box.z;
      return [x * cos + y * sin, -x * sin + y * cos, point[2]! * 1000 - box.y];
    };
    const from = local(eye), to = local(target);
    const halves = [box.width / 2, box.depth / 2, box.height / 2];
    let enter = 0, exit = 1;
    for (const [axis, half] of halves.entries()) {
      const start = from[axis]!, delta = to[axis]! - start;
      if (Math.abs(delta) < 1e-8) {
        if (Math.abs(start) > half) { exit = -1; break; }
        continue;
      }
      const first = (-half - start) / delta, last = (half - start) / delta;
      enter = Math.max(enter, Math.min(first, last));
      exit = Math.min(exit, Math.max(first, last));
      if (enter > exit) break;
    }
    if (enter <= exit && enter < 1) return true;
  }
  return false;
}

function subjectVisible(eye: BlenderCamera['pos'], subject: NonNullable<BlenderSubjectRoom['subjects']>[number], room: BlenderSubjectRoom): boolean {
  const yaw = subject.yaw * Math.PI / 180;
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const height = (subject.top + (subject.bottom ?? 0)) / 2000;
  const halfDepth = (subject.depth ?? 0) / 2;
  for (const u of [-subject.width / 2, subject.width / 2]) {
    for (const v of [-halfDepth, halfDepth]) {
      const corner = [(subject.x + u * cos - v * sin) / 1000, (subject.z + u * sin + v * cos) / 1000, height];
      if (blockedByRoomGeometry(eye, corner, [room])) return false;
    }
  }
  return true;
}

function frameStructureObstructions(camera: BlenderCamera, aspect: number, room: BlenderSubjectRoom): number {
  const { pos, target, fovDeg } = camera;
  const dx = target[0] - pos[0], dy = target[1] - pos[1];
  const horizontal = Math.hypot(dx, dy);
  const reach = Math.hypot(horizontal, target[2] - pos[2]);
  const rightX = dy / horizontal, rightY = -dx / horizontal;
  const tilt = (target[2] - pos[2]) / reach;
  const verticalSpan = Math.tan(Math.min(fovDeg, 72) * Math.PI / 360) * reach;
  const structureRoom = { ...room, walls: [] };
  let blocked = 0;
  for (const row of [-.6, 0, .6]) for (const col of [-.8, -.4, 0, .4, .8]) {
    const side = col * aspect * verticalSpan, rise = row * verticalSpan;
    const point = [
      target[0] + side * rightX + rise * tilt * rightY,
      target[1] + side * rightY - rise * tilt * rightX,
      target[2] + rise * horizontal / reach,
    ];
    if (blockedByRoomGeometry(pos, point, [structureRoom])) blocked++;
  }
  return blocked;
}

/** Fit the eight corners of every cabinet in this elevation, including the nearest front corners. */
function elevationFov(group: NonNullable<BlenderSubjectRoom['subjects']>, eye: BlenderCamera['pos'],
  target: BlenderCamera['target'], aspect: number, minimumFov = 54, allowLevelLens = false): number {
  const dx = target[0] - eye[0], dy = target[1] - eye[1], dz = target[2] - eye[2];
  const distance = Math.hypot(dx, dy, dz), horizontal = Math.hypot(dx, dy);
  const fx = dx / distance, fy = dy / distance, fz = dz / distance;
  const rx = dy / horizontal, ry = -dx / horizontal;
  let tangent = Math.tan(minimumFov * Math.PI / 360);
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
        if (allowLevelLens) {
          const forward = -(x * ry - y * rx);
          if (forward <= .05) return Infinity;
          // Straight verticals use a level camera and a shifted lens. Fit
          // both projections so enabling the correction cannot crop a unit.
          tangent = Math.max(tangent, Math.abs(right) / (.9 * forward * aspect),
            Math.abs(z / forward - dz / horizontal) / .9);
        }
      }
    }
  }
  return 2 * Math.atan(tangent) * 180 / Math.PI;
}

/** Frame sanitary fixtures and their mirror together from an unobstructed position. */
export function sanitaryRoomView(room: BlenderSubjectRoom, aspect: number): BlenderCamera | undefined {
  const fixtures = room.subjects?.filter(s => s.sanitaryFrontDeg !== undefined);
  if (!fixtures?.length || !room.walls?.length) return;
  const fixtureArea = fixtures.reduce((area, s) => area + s.width * (s.depth ?? 0), 0);
  if (room.subjects?.some(s => s.bed || (s.furnitureFrontDeg !== undefined && s.width * (s.depth ?? 0) > fixtureArea))) return;
  const x = fixtures.reduce((sum, s) => sum + s.x, 0) / (1000 * fixtures.length);
  const y = fixtures.reduce((sum, s) => sum + s.z, 0) / (1000 * fixtures.length);
  const mirrors = (room.subjects ?? []).filter(s => s.vanityMirror && Math.hypot(s.x / 1000 - x, s.z / 1000 - y) < 1.5);
  const framed = [...fixtures, ...mirrors];
  const minX = (room.minX ?? 0) / 1000, minY = (room.minZ ?? 0) / 1000;
  let best: BlenderCamera | undefined;
  for (const angle of new Set(fixtures.map(s => s.sanitaryFrontDeg! * Math.PI / 180))) {
    for (const distance of [2.25, 2.1, 1.95, 1.8, 1.65, 1.5, 1.35, 1.2]) for (const side of [.32, -.32, 0]) {
      const eye: BlenderCamera['pos'] = [x + distance * (Math.sin(angle) + side * Math.cos(angle)),
        y + distance * (Math.cos(angle) - side * Math.sin(angle)), 1.19];
      if (eye[0] < minX + .2 || eye[0] > minX + room.width / 1000 - .2 ||
          eye[1] < minY + .2 || eye[1] > minY + room.depth / 1000 - .2 || !roomCameraEyeClear(eye, room)) continue;
      if (framed.some(s => blockedByRoomGeometry(eye, [s.x / 1000, s.z / 1000, ((s.bottom ?? 0) + s.top) / 2000], [room]))) continue;
      // Centre the projected vertical extent. A nearby WC foot appears lower in the
      // image than a basin foot at the same height farther from the camera.
      const run = Math.hypot(x - eye[0], y - eye[1]);
      const fx = (x - eye[0]) / run, fy = (y - eye[1]) / run;
      const slopes = framed.flatMap(s => {
        const centre = (s.x / 1000 - eye[0]) * fx + (s.z / 1000 - eye[1]) * fy;
        const half = (Math.abs(fx) * s.width + Math.abs(fy) * (s.depth ?? 0)) / 2000;
        return [centre - half, centre + half].flatMap(depth =>
          [((s.bottom ?? 0) / 1000 - eye[2]) / depth, (s.top / 1000 - eye[2]) / depth]);
      });
      const pitch = (Math.min(...slopes) + Math.max(...slopes)) / 2;
      const target: BlenderCamera['target'] = [x, y, eye[2] + run * pitch];
      const fovDeg = elevationFov(framed, eye, target, aspect, 48, true);
      if (fovDeg <= 110 && (!best || fovDeg < best.fovDeg)) best = { pos: eye, target, fovDeg };
    }
  }
  return best;
}

/** Choose a furnished elevation to face from the available room interior. */
export function furnishedView(room: BlenderSubjectRoom, aspect = 16 / 9, cabinetPhotograph = false): BlenderCamera | undefined {
  if (!room.subjects?.length) return undefined;
  const sanitary = !cabinetPhotograph && sanitaryRoomView(room, aspect);
  if (sanitary) return sanitary;
  if (!room.walls?.length) {
    if (!room.subjects.some(subject => !subject.cabinet)) return undefined;
    // A stand-alone imported building or furniture study has no room interior.
    // Frame its occupied volume from outside, using the real viewport aspect.
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    let floor = Infinity, top = -Infinity;
    for (const subject of room.subjects) {
      const yaw = subject.yaw*Math.PI/180;
      const cos = Math.abs(Math.cos(yaw)), sin = Math.abs(Math.sin(yaw));
      const halfX = (cos*subject.width + sin*(subject.depth ?? 0))/2;
      const halfY = (sin*subject.width + cos*(subject.depth ?? 0))/2;
      minX = Math.min(minX, subject.x-halfX); maxX = Math.max(maxX, subject.x+halfX);
      minY = Math.min(minY, subject.z-halfY); maxY = Math.max(maxY, subject.z+halfY);
      floor = Math.min(floor, subject.bottom ?? 0); top = Math.max(top, subject.top);
    }
    const target: BlenderCamera['target'] = [(minX+maxX)/2000, (minY+maxY)/2000, (floor+top)/2000];
    const distance = Math.max(.25, Math.hypot(maxX-minX,maxY-minY,top-floor)/1000);
    const pos: BlenderCamera['pos'] = [target[0]+distance*.58, target[1]+distance*.76, target[2]+distance*.42];
    return { target, pos, fovDeg:elevationFov(room.subjects, pos, target, aspect, 18) };
  }
  const groups = new Map<string, NonNullable<BlenderSubjectRoom['subjects']>>();
  for (const subject of room.subjects) {
    const angle = subject.yaw * Math.PI / 180;
    const plane = -Math.sin(angle) * subject.x + Math.cos(angle) * subject.z;
    const key = Math.round(subject.yaw / 5) + '/' + Math.round(plane / 500);
    const group = groups.get(key) ?? [];
    group.push(subject);
    groups.set(key, group);
  }
  const ranked = [...groups.values()]
    .filter(group => !cabinetPhotograph || group.some(subject => subject.cabinet))
    .sort((a, b) => b.reduce((n,m)=>n+m.width,0) - a.reduce((n,m)=>n+m.width,0));
  const x0 = (room.minX ?? 0) / 1000, y0 = (room.minZ ?? 0) / 1000;
  // A bed or sofa in the middle of a room often needs a diagonal view to fit its foot or arms.
  const centrepiece = room.subjects.filter(s => s.furnitureFrontDeg !== undefined)
    .sort((a, b) => b.width * (b.depth ?? 0) - a.width * (a.depth ?? 0))[0];
  if (!cabinetPhotograph && centrepiece && room.width > 600 && room.depth > 600) {
    const yaw = centrepiece.yaw * Math.PI / 180;
    const hanging = room.subjects.filter(s => {
      if (!s.hangingLight) return false;
      const dx = s.x - centrepiece.x, dz = s.z - centrepiece.z;
      return Math.abs(dx * Math.cos(yaw) + dz * Math.sin(yaw)) <= centrepiece.width / 2
        && Math.abs(dz * Math.cos(yaw) - dx * Math.sin(yaw)) <= (centrepiece.depth ?? 0) / 2;
    });
    const top = Math.max(centrepiece.top, ...hanging.map(s => s.top));
    const bottom = centrepiece.bottom ?? 0;
    const targets: BlenderCamera['target'][] = (hanging.length ? [.35, .425, .5] : [.5]).map(fraction =>
      [centrepiece.x / 1000, centrepiece.z / 1000, (bottom + (top - bottom) * fraction) / 1000]);
    const framed = [centrepiece, ...hanging];
    const angle = centrepiece.furnitureFrontDeg! * Math.PI / 180;
    let best: BlenderCamera | undefined;
    let bestFacesFront = false;
    let bestScore = Infinity;
    const corners = [[0, 0], [0, 1], [1, 0], [1, 1]] as const;
    const fractions = [.2, .4, .6, .8, 0, 1];
    const extra = fractions.flatMap(u => fractions.filter(v => (u > 0 && u < 1) || (v > 0 && v < 1))
      .map(v => [u, v] as const));
    for (const positions of [corners, extra]) {
      for (const [u, v] of positions) {
        const x = x0 + .25 + u * (room.width / 1000 - .5);
        const y = y0 + .25 + v * (room.depth / 1000 - .5);
        const pos: BlenderCamera['pos'] = [x, y, Math.min(hanging.length ? 1.35 : 1.55, room.height / 1000 * .72)];
        if (!roomCameraEyeClear(pos, room) || !framed.every(subject => subjectVisible(pos, subject, room))) continue;
        // A nearby table foot and a distant ceiling canopy project to different distances from the lens.
        const candidates = targets.filter(t => !blockedByRoomGeometry(pos, t, [room]))
          .map(target => ({ target, fovDeg: elevationFov(framed, pos, target, aspect) }))
          .sort((a, b) => a.fovDeg - b.fovDeg);
        if (!candidates.length) continue;
        const { target, fovDeg } = candidates[0]!;
        const forward = (x - target[0]) * Math.sin(angle) + (y - target[1]) * Math.cos(angle);
        const vx = target[0] - x, vy = target[1] - y;
        const lengthSq = vx * vx + vy * vy;
        // Prefer an unobstructed foreground. A plant close to the lens can obscure an entire sofa.
        const obstructions = room.subjects.filter(s => {
          if (s === centrepiece) return false;
          const dx = s.x / 1000 - x, dy = s.z / 1000 - y;
          const t = (dx * vx + dy * vy) / lengthSq;
          if (t <= 0 || t >= .8) return false;
          const rayHeight = pos[2] + t * (target[2] - pos[2]);
          const radius = Math.hypot(s.width, s.depth ?? 0) / 2000;
          return rayHeight < s.top / 1000 + .2 && rayHeight > (s.bottom ?? 0) / 1000 &&
            Math.hypot(dx - t * vx, dy - t * vy) < radius + .45;
        }).length;
        // The back of a headboard hides both the bedding and anything placed on it.
        const reversePenalty = forward < 0 ? (centrepiece.bed ? 85 : 16) : 0;
        const score = fovDeg + obstructions * 45 + reversePenalty - forward / Math.sqrt(lengthSq);
        if (fovDeg <= 110 && score < bestScore) {
          best = { pos, target, fovDeg };
          bestScore = score;
          bestFacesFront = forward >= 0;
        }
      }
      if (bestFacesFront) break;
    }
    if (best) return best;
  }
  for (const group of ranked) {
    const angle = group[0]!.yaw * Math.PI / 180;
    const weight = group.reduce((n,m) => n + m.width, 0);
    const cx = group.reduce((n,m)=>n+m.x*m.width,0) / weight / 1000;
    const cy = group.reduce((n,m)=>n+m.z*m.width,0) / weight / 1000;
    const target: BlenderCamera['target'] = [cx, cy, Math.min(1.35, Math.max(0.65, Math.max(...group.map(m=>m.top)) / 2000))];
    const reach = Math.min(5, Math.max(room.width, room.depth) / 1000);
    const frontSamples: BlenderCamera['target'][] = room.structures?.length ? group.filter(s => s.cabinet).flatMap(s => {
      const angle = s.yaw * Math.PI / 180;
      const cos = Math.cos(angle), sin = Math.sin(angle);
      const depth = (s.depth ?? 0) / 2;
      const bottom = s.bottom ?? 0;
      return [-.4, 0, .4].flatMap(u => [.15, .5, .85].map(v => [
        (s.x + u * s.width * cos - depth * sin) / 1000,
        (s.z + u * s.width * sin + depth * cos) / 1000,
        (bottom + v * (s.top - bottom)) / 1000,
      ] as BlenderCamera['target']));
    }) : [];
    let best: BlenderCamera | undefined;
    let fewestOcclusions = Infinity;
    const sides = cabinetPhotograph ? [0, .15, -.15, .30, -.30] : [.22, -.22, 0];
    if (frontSamples.length) sides.push(.44, -.44, .66, -.66);
    // A long, narrow room can have less than a metre in front of an island.
    // Try closer interior positions while enforcing the same corner-fit limit.
    for (let d = reach; d >= 0.25; d *= 0.85) {
      for (const side of sides) {
        const pos: BlenderCamera['pos'] = [cx - Math.sin(angle)*d + Math.cos(angle)*d*side,
          cy + Math.cos(angle)*d + Math.sin(angle)*d*side, Math.min(cabinetPhotograph ? 1.38 : 1.6, room.height / 1000 * .75)];
        if (pos[0] < x0 + 0.25 || pos[0] > x0 + room.width/1000 - 0.25 ||
            pos[1] < y0 + 0.25 || pos[1] > y0 + room.depth/1000 - 0.25) continue;
        if (!roomCameraEyeClear(pos, room) || blockedByRoomGeometry(pos, target, [room])) continue;
        if (!group.every(s => (!cabinetPhotograph && s.cabinet) || subjectVisible(pos, s, room))) continue;
        // Use a narrower lens for a cabinet elevation seen across an open room.
        const fovDeg = elevationFov(group, pos, target, aspect, group.some(s => s.cabinet) ? 32 : 54, cabinetPhotograph);
        if (fovDeg > 120) continue;
        const camera = { pos, target, fovDeg };
        if (!frontSamples.length) return camera;
        // A clear centre can still hide most of a cabinet run behind a column.
        // Prefer views that fit the run with the usual lens before using a wide fallback.
        const occlusions = frontSamples.filter(point => blockedByRoomGeometry(pos, point, [room])).length;
        const obstruction = frameStructureObstructions(camera, aspect, room);
        if (occlusions === 0 && obstruction === 0 && fovDeg <= 72) return camera;
        const score = occlusions * 2 + obstruction + (fovDeg > 72 ? frontSamples.length * 2 + 16 : 0);
        if (score < fewestOcclusions) {
          best = camera;
          fewestOcclusions = score;
        }
      }
    }
    if (best) return best;
  }
  return undefined;
}
