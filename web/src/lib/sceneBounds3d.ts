import { bedLinenMesh, blockedByRoomGeometry, catalogFurnitureOutline, catalogFurnitureParts, closedRoomBoundary, furnitureModelFit, furnitureModelUrl, furnitureSubject, furnishedView, sanitaryRoomView, interiorRoomOverview, modulePlanCorners, modulePlanCenter, moduleCarcassCenterYMm, placedFurnitureModel, planExtents, pointInPolygon, roomCameraEyeClear, roomPolygon, wallSolids, type BlenderCamera } from '@lamna/parametric';
import { roomStructureBoxes } from '@lamna/parametric';
import type { Space } from '@lamna/types';
import { Box3, Ray, Vector3, PerspectiveCamera } from 'three';
import type * as THREE from 'three';
import { architecturalLightGeometry } from '@lamna/parametric';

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
  for (const item of room.decor ?? []) {
    const fit = furnitureModelFit(item);
    if (fit) for (const vertex of catalogFurnitureOutline(item)) grow(vertex.x, vertex.y, fit.bottom+fit.height);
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

/** Fit subject corners for both a tilted lens and Blender's vertical correction. */
function photographFov(corners: { forward: number; right: number; height: number }[],
  pitch: number, aspect: number, edge: number, minFov: number, minDepth: number): number {
  const tilt = Math.atan(pitch);
  const cos = Math.cos(tilt), sin = Math.sin(tilt);
  let lens = Math.tan(minFov * Math.PI / 360);
  for (const { forward, right, height } of corners) {
    const depth = forward * cos + height * sin;
    if (depth <= minDepth) return Infinity;
    lens = Math.max(lens, Math.abs(height / forward - pitch) / edge,
      Math.abs(height * cos - forward * sin) / (depth * edge),
      Math.abs(right) / (Math.min(depth, forward) * aspect * edge));
  }
  return 2 * Math.atan(lens) * 180 / Math.PI;
}

function bedPhotograph(room: Space, fit: BlenderCamera, shell: ReturnType<typeof furnishedShell>, aspect: number): BlenderCamera | undefined {
  const { subjects } = shell;
  const bed = subjects.find(s => s.bed && Math.hypot(s.x * MM - fit.target[0], s.z * MM - fit.target[1]) < .01);
  if (!bed) return;
  const bedItem = room.decor?.find(item => {
    if (placedFurnitureModel(item)?.decorKind !== 'bed') return false;
    const subject = furnitureSubject(catalogFurnitureParts(item), item);
    return subject?.x === bed.x && subject.z === bed.z;
  });
  const front = (bed.furnitureFrontDeg ?? bed.yaw) * Math.PI / 180;
  const sinFront = Math.sin(front), cosFront = Math.cos(front);
  const local = (x: number, z: number) => {
    const dx = x - bed.x, dz = z - bed.z;
    return { side: dx * cosFront - dz * sinFront, forward: dx * sinFront + dz * cosFront };
  };
  const size = bedItem && furnitureModelFit(bedItem);
  const halfWidth = (size?.width ?? bed.width) / 2;
  const halfDepth = (size?.depth ?? bed.depth ?? 0) / 2;
  const hanging = subjects.filter(s => {
    if (!s.hangingLight) return false;
    const { side, forward } = local(s.x, s.z);
    return Math.abs(side) <= halfWidth && Math.abs(forward) <= halfDepth;
  });
  const bedside = (room.decor ?? []).flatMap(item => {
    if (!/^built-in:decor:table-side-/.test(item.catalogItemId) && placedFurnitureModel(item)?.decorKind !== 'dining') return [];
    const table = furnitureSubject(catalogFurnitureParts(item), item);
    if (!table || table.bottom > 120 || table.top > 890 || Math.max(table.width, table.depth ?? 0) > 950) return [];
    const { side, forward } = local(table.x, table.z);
    const cross = Math.abs(side);
    if (cross < halfWidth || cross > halfWidth + 750 || Math.abs(forward) > halfDepth) return [];
    return [table];
  });
  const cornersFor = (item: typeof bed) => {
    const points: Array<[number, number, number]> = [];
    const yaw = item.yaw * Math.PI / 180;
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    for (const x of [-item.width / 2, item.width / 2]) {
      for (const y of [-(item.depth ?? 0) / 2, (item.depth ?? 0) / 2]) {
        const px = (item.x + x * cos - y * sin) * MM;
        const py = (item.z + x * sin + y * cos) * MM;
        for (const z of [item.bottom ?? 0, item.top]) {
          points.push([px, py, z * MM]);
        }
      }
    }
    return points;
  };
  // The top of a headboard does not extend to the foot of the bed.
  const bedCorners = bedItem && !furnitureModelUrl(bedItem) ? catalogFurnitureParts(bedItem).flatMap(part => {
    const [x, height, z] = part.center;
    const [width, h, depth] = part.size;
    const mesh = part.linen && bedLinenMesh(part.linen, part.curtainPanel, part.curtainGather, part.curtainFold);
    if (!mesh) return cornersFor({ x, z, width, depth, bottom: height - h / 2, top: height + h / 2,
      yaw: -part.yaw * 180 / Math.PI });
    const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < mesh.positions.length; i += 3) {
      for (let axis = 0; axis < 3; axis++) {
        low[axis] = Math.min(low[axis], mesh.positions[i + axis]);
        high[axis] = Math.max(high[axis], mesh.positions[i + axis]);
      }
    }
    const cos = Math.cos(part.yaw), sin = Math.sin(part.yaw);
    return [low[0], high[0]].flatMap(u => [low[2], high[2]].flatMap(v => [low[1], high[1]].map(
      (y): BlenderCamera['target'] => [(x + u * width * cos + v * depth * sin) * MM,
        (z + v * depth * cos - u * width * sin) * MM, (height + y * h) * MM])));
  }) : cornersFor(bed);
  const tableCorners = bedside.flatMap(cornersFor);
  const hangingCorners = hanging.flatMap(cornersFor);
  const eyes: BlenderCamera['pos'][] = [[fit.pos[0], fit.pos[1], Math.min(1.18, fit.pos[2])]];
  const fractions = [0, .15, .3, .5, .7, .85, 1];
  if (shell.width > 600 && shell.depth > 600) {
    for (const u of fractions) for (const v of fractions) {
      const x = (shell.minX + 300 + u * (shell.width - 600)) * MM;
      const y = (shell.minZ + 300 + v * (shell.depth - 600)) * MM;
      eyes.push([x, y, 1.10], [x, y, 1.25]);
    }
  }
  const tableSides = new Set(bedside.map(table => Math.sign(local(table.x, table.z).side)));
  const tableSide = tableSides.size === 1 ? [...tableSides][0] : 0;
  const visibleEyes = eyes.filter(pos =>
    local(pos[0] / MM, pos[1] / MM).forward >= 0 &&
    roomCameraEyeClear(pos, shell) && !bedCorners.some(point => blockedByRoomGeometry(pos, point, [shell])));
  const compose = (pos: BlenderCamera['pos'], corners: BlenderCamera['target'][]): BlenderCamera | undefined => {
    const dx = bed.x * MM - pos[0], dy = bed.z * MM - pos[1];
    const distance = Math.hypot(dx, dy);
    if (distance < .3) return;
    const bearings = corners.map(([x, y]) => Math.atan2((y - pos[1]) * dx - (x - pos[0]) * dy,
      (x - pos[0]) * dx + (y - pos[1]) * dy));
    if (bearings.some(bearing => Math.abs(bearing) >= Math.PI / 2)) return;
    const trim = (Math.min(...bearings) + Math.max(...bearings)) / 2;
    const yaw = Math.atan2(dy, dx) + trim;
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    const projected = corners.map(([x, y, z]) => ({
      forward: (x - pos[0]) * cos + (y - pos[1]) * sin,
      right: (x - pos[0]) * sin - (y - pos[1]) * cos,
      height: z - pos[2],
    }));
    if (projected.some(point => point.forward <= .05)) return;
    const slopes = projected.map(point => point.height / point.forward);
    const slope = Math.max((.52 - pos[2]) / distance, (Math.min(...slopes) + Math.max(...slopes)) / 2);
    const fovDeg = photographFov(projected, slope, aspect, .9, 48, .05);
    const target: BlenderCamera['target'] = [pos[0] + distance * cos, pos[1] + distance * sin, pos[2] + slope * distance];
    if (fovDeg <= 110 && !blockedByRoomGeometry(pos, target, [shell])) return { pos, target, fovDeg };
  };
  const best = (details: BlenderCamera['target'][], preferredSide = 0) => {
    const corners = [...bedCorners, ...details];
    let shot: BlenderCamera | undefined;
    for (const pos of visibleEyes) {
      if (preferredSide && local(pos[0] / MM, pos[1] / MM).side * preferredSide < 150) continue;
      if (details.some(point => blockedByRoomGeometry(pos, point, [shell]))) continue;
      const candidate = compose(pos, corners);
      if (candidate && (!shot || candidate.fovDeg < shot.fovDeg)) shot = candidate;
    }
    return shot;
  };
  const furniture = best(tableCorners, tableSide) ?? best(tableCorners) ?? best([]);
  if (!hangingCorners.length) return furniture;
  const withFixture = best([...tableCorners, ...hangingCorners], tableSide);
  // Keep the fixture when it fits without turning a furniture shot into an ultra-wide interior.
  return withFixture && (!furniture || withFixture.fovDeg <= furniture.fovDeg + 10) ? withFixture : furniture;
}

/** Frame the seating arrangement from a seated-height viewpoint. */
function seatingPhotograph(room: Space, fit: BlenderCamera, aspect: number): BlenderCamera | undefined {
  const furniture = room.decor ?? [];
  const sofa = furniture.find(item => placedFurnitureModel(item)?.decorKind === 'sofa' &&
    Math.hypot(item.position.x * MM - fit.target[0], item.position.y * MM - fit.target[1]) < .6);
  if (!sofa) return;
  const isLoungeChair = (item: typeof sofa) => {
    if (placedFurnitureModel(item)?.decorKind !== 'chair') return false;
    const size = furnitureModelFit(item);
    return !!size && Math.min(size.width, size.depth) >= 650;
  };
  const group = furniture.filter(item => {
    if (item === sofa) return true;
    if (Math.hypot(item.position.x - sofa.position.x, item.position.y - sofa.position.y) > 2500) return false;
    const kind = placedFurnitureModel(item)?.decorKind;
    const size = kind === 'dining' ? furnitureModelFit(item) : undefined;
    return kind === 'sofa' || isLoungeChair(item) || !!(size && size.bottom + size.height <= 600) ||
      /^built-in:decor:lt-floor/.test(item.catalogItemId) ||
      (kind === 'plant' && item.z <= 100);
  });
  const pos: BlenderCamera['pos'] = [fit.pos[0], fit.pos[1], Math.min(fit.pos[2], 1.17)];
  const compose = (items: typeof group): BlenderCamera | undefined => {
    const cornerPoints = items.flatMap(item => {
      const size = furnitureModelFit(item);
      if (!size) return [];
      return catalogFurnitureOutline(item).flatMap(point =>
        [size.bottom, size.bottom + size.height].map(height => new Vector3(
          point.x * MM - pos[0], height * MM - pos[2], point.y * MM - pos[1],
        )));
    });
    if (!cornerPoints.length) return;
    const heading = Math.atan2(fit.target[1] - pos[1], fit.target[0] - pos[0]);
    const headings = cornerPoints.map(point => Math.atan2(
      point.z * Math.cos(heading) - point.x * Math.sin(heading),
      point.x * Math.cos(heading) + point.z * Math.sin(heading),
    ));
    if (headings.some(angle => Math.abs(angle) > Math.PI / 2)) return;
    const direction = heading + (Math.min(...headings) + Math.max(...headings)) / 2;
    const x = Math.cos(direction), z = Math.sin(direction);
    const corners = cornerPoints.map(point => ({
      forward: point.x * x + point.z * z, right: point.z * x - point.x * z, height: point.y,
    }));
    if (corners.some(point => point.forward <= .15)) return;
    const slopes = corners.map(point => point.height / point.forward);
    const pitch = (Math.min(...slopes) + Math.max(...slopes)) / 2;
    const fovDeg = photographFov(corners, pitch, aspect, .88, 36, .15);
    // Keep the vertical lens wide enough for the same subject on a narrow canvas.
    if (fovDeg > (aspect <= 1 ? 108 : 65)) return;
    const distance = Math.hypot(fit.target[0] - pos[0], fit.target[1] - pos[1]);
    return { pos, target: [pos[0] + x * distance, pos[1] + z * distance, pos[2] + pitch * distance], fovDeg };
  };
  const preferred = compose(group);
  if (preferred) return preferred;
  const compact = aspect < 1
    ? group.filter(item => ['sofa', 'dining'].includes(placedFurnitureModel(item)?.decorKind ?? ''))
    : group.filter(item => !isLoungeChair(item));
  if (compact.length < group.length) return compose(compact);
}

/** Give the table, nearby chairs and its pendant a single shared frame. */
function diningPhotograph(room: Space, fit: BlenderCamera, shell: ReturnType<typeof furnishedShell>, aspect: number): BlenderCamera | undefined {
  const items = room.decor ?? [];
  const table = items.find(item => placedFurnitureModel(item)?.decorKind === 'dining' &&
    Math.hypot(item.position.x * MM - fit.target[0], item.position.y * MM - fit.target[1]) < .8 &&
    (furnitureModelFit(item)?.height ?? 0) >= 650);
  if (!table) return undefined;
  const center = table.position;
  const chairs = items.filter(item => placedFurnitureModel(item)?.decorKind === 'chair' &&
    Math.hypot(item.position.x - center.x, item.position.y - center.y) < 1800);
  if (!chairs.length) return undefined;
  const points = [table, ...chairs].flatMap(item => {
    const fit = furnitureModelFit(item);
    if (!fit) return [];
    return catalogFurnitureOutline(item).flatMap(point =>
      [fit.bottom, fit.bottom + fit.height].map(height => new Vector3(point.x * MM, point.y * MM, height * MM)));
  });
  for (const subject of shell.subjects) {
    if (subject.hangingLight && Math.hypot(subject.x - center.x, subject.z - center.y) < 1000) {
      points.push(new Vector3(subject.x * MM, subject.z * MM, Math.min(subject.top, shell.height) * MM));
    }
  }
  const eyeHeight = Math.min(1.2, fit.pos[2]);
  const eyes: BlenderCamera['pos'][] = [[fit.pos[0], fit.pos[1], eyeHeight]];
  for (const x of [shell.minX + 220, shell.minX + shell.width - 220]) {
    for (const y of [shell.minZ + 220, shell.minZ + shell.depth - 220]) eyes.push([x * MM, y * MM, eyeHeight]);
    eyes.push([x * MM, (shell.minZ + shell.depth / 2) * MM, eyeHeight]);
  }
  for (const y of [shell.minZ + 220, shell.minZ + shell.depth - 220]) {
    eyes.push([(shell.minX + shell.width / 2) * MM, y * MM, eyeHeight]);
  }
  let best: BlenderCamera | undefined;
  let bestVisible = 0;
  let bestFrameHalfHeight = Infinity;
  const foreground = shell.subjects.filter(subject =>
    subject.cabinet || (!subject.hangingLight && subject.furnitureFrontDeg === undefined && subject.top >= 1000 && subject.width >= 300))
    .map(subject => {
      const halfWidth = subject.width * MM / 2;
      const halfDepth = (subject.depth ?? 0) * MM / 2;
      return {
        origin: new Vector3(subject.x * MM, subject.z * MM, 0),
        yaw: -subject.yaw * Math.PI / 180,
        box: new Box3(new Vector3(-halfWidth, -halfDepth, (subject.bottom ?? 0) * MM),
          new Vector3(halfWidth, halfDepth, subject.top * MM)),
      };
    });
  const tableFit = furnitureModelFit(table)!;
  const tableAngle = table.orientation * Math.PI / 180;
  const tabletop = [-1, 0, 1].map(side => {
    const offset = side * tableFit.width / 3;
    return new Vector3((center.x + Math.cos(tableAngle) * offset) * MM, (center.y + Math.sin(tableAngle) * offset) * MM,
      (tableFit.bottom + tableFit.height) * MM);
  });
  const up = new Vector3(0, 0, 1);
  const hit = new Vector3();
  for (const pos of eyes) {
    const dx = center.x * MM - pos[0], dy = center.y * MM - pos[1];
    const run = Math.hypot(dx, dy);
    if (run < .3 || !roomCameraEyeClear(pos, shell)) continue;
    const eye = new Vector3(...pos);
    const visible = tabletop.filter(point => !blockedByRoomGeometry(pos, point.toArray(), [shell]) && !foreground.some(({ origin, yaw, box }) => {
      const localEye = eye.clone().sub(origin).applyAxisAngle(up, yaw);
      const path = point.clone().sub(origin).applyAxisAngle(up, yaw).sub(localEye);
      const distance = path.length();
      return new Ray(localEye, path.normalize()).intersectBox(box, hit) != null && localEye.distanceTo(hit) < distance - .05;
    })).length;
    if (visible < 2 || visible < bestVisible) continue;
    const corners = points.map(point => ({
      forward: ((point.x - pos[0]) * dx + (point.y - pos[1]) * dy) / run,
      right: ((point.x - pos[0]) * dy - (point.y - pos[1]) * dx) / run,
      height: point.z - pos[2],
    }));
    if (corners.some(point => point.forward < .2)) continue;
    const slopes = corners.map(point => point.height / point.forward);
    const pitch = (Math.min(...slopes) + Math.max(...slopes)) / 2;
    const fovDeg = photographFov(corners, pitch, aspect, .92, 45, .2);
    const target: BlenderCamera['target'] = [center.x * MM, center.y * MM, pos[2] + run * pitch];
    // A narrow lens across the room can leave the table small in the frame.
    // Prefer a closer fit with an aim point at or above the floor.
    const frameHalfHeight = target[2] >= 0 ? run * Math.tan(fovDeg * Math.PI / 360) : Infinity;
    const preferred = !best || visible > bestVisible || frameHalfHeight < bestFrameHalfHeight ||
      (frameHalfHeight === bestFrameHalfHeight && fovDeg < best.fovDeg);
    if (fovDeg <= 110 && preferred && !blockedByRoomGeometry(pos, target, [shell])) {
      best = { pos, target, fovDeg };
      bestVisible = visible;
      bestFrameHalfHeight = frameHalfHeight;
    }
  }
  return best;
}

function furnishedShell(room: Space, walls: Space['walls']) {
  const bounds = planExtents({ walls });
  const subjects: NonNullable<import('@lamna/parametric').BlenderSubjectRoom['subjects']> = room.modules.filter(m => !m.hidden && m.type !== 'massing').map(m => {
    const {x, y} = modulePlanCenter(m);
    const top = moduleCarcassCenterYMm(m, room.moduleStyles?.find(s=>s.moduleId===m.id)) + m.height / 2;
    return { cabinet: true, x, z: y, width: m.width, depth: m.depth, yaw: ((m.orientation ?? 0) % 360 + 360) % 360,
      top, bottom: top - m.height };
  });
  for (const decor of room.decor ?? []) {
    if (!decor.position || !decor.catalogItemId) continue;
    const subject = furnitureSubject(catalogFurnitureParts(decor), decor);
    if (subject) subjects.push(subject);
  }
  const solids = walls.flatMap(w => wallSolids(w, room.doors ?? [], room.windows ?? []));
  const ceilingMm = Math.max(0, ...solids.map(w => w.bottom + w.height)) || 2700;
  return { width: bounds.width, depth: bounds.height, minX: bounds.minX, minZ: bounds.minY,
    height: Math.max(1, ...walls.map(w => w.height)), subjects,
    floorOutline: closedRoomBoundary({ walls })?.map(([x, y]) => ({ x, y })),
    walls: solids, structures: roomStructureBoxes(room, ceilingMm) };
}

/** Compose a close view of one cabinet from its front with usable perspective. */
export function cabinetDetailView(room: Space, moduleId: string, aspect: number): BlenderCamera | undefined {
  const cabinet = room.modules.find(m => m.id === moduleId && !m.hidden && m.type !== 'massing');
  if (!cabinet) return;
  const shell = furnishedShell(room, room.walls.filter(w => !w.hidden));
  const center = modulePlanCenter(cabinet);
  const height = moduleCarcassCenterYMm(cabinet, room.moduleStyles?.find(style => style.moduleId === moduleId));
  const top = height + cabinet.height / 2;
  const bottom = height - cabinet.height / 2;
  const target: BlenderCamera['target'] = [center.x * MM, center.y * MM, height * MM];
  const yaw = (cabinet.orientation ?? 0) * Math.PI / 180;
  const normalX = -Math.sin(yaw), normalY = Math.cos(yaw);
  const eyeHeight = Math.min(1.55, (top + 300) * MM, shell.walls.length ? shell.height * MM - .15 : 1.55);
  const distance = Math.max(.85, (Math.max(cabinet.height, cabinet.width / aspect) * 1.05 + cabinet.depth / 2) * MM);
  const corners = modulePlanCorners(cabinet).flatMap(point => [bottom, top].map(z => ({
    x: point.x * MM, y: point.y * MM, z: z * MM,
  })));
  const cameraRoom = shell.walls.length ? shell : { ...shell, height: Math.max(top + 400, 2700) };
  for (const scale of [1, 1.24, .81, 1.53, .65]) {
    const run = distance * scale;
    for (const side of [.25, -.25, 0]) {
      const pos: BlenderCamera['pos'] = [target[0] + run * (normalX + side * normalY),
        target[1] + run * (normalY - side * normalX), eyeHeight];
      if (!roomCameraEyeClear(pos, cameraRoom) || blockedByRoomGeometry(pos, target, [shell])) continue;
      if (corners.some(p => blockedByRoomGeometry(pos, [p.x, p.y, p.z], [shell]))) continue;
      const dx = target[0] - pos[0], dy = target[1] - pos[1];
      const span = Math.hypot(dx, dy);
      const points = corners.map(({ x, y, z }) => ({
        forward: ((x - pos[0]) * dx + (y - pos[1]) * dy) / span,
        right: ((x - pos[0]) * dy - (y - pos[1]) * dx) / span,
        height: z - pos[2],
      }));
      if (points.some(p => p.forward <= .05)) continue;
      const fovDeg = photographFov(points, (target[2] - pos[2]) / span, aspect, .85, 30, .05);
      if (fovDeg <= 82) return { pos, target, fovDeg };
    }
  }
}

/** Compose the furnished elevation for the aspect ratio of the target image. */
export function furnishedRoomView(room: Space, aspect: number, photograph = false) {
  const walls = room.walls.filter(w => !w.hidden);
  const shell = furnishedShell(room, walls);
  const { subjects } = shell;
  const bathroom = photograph && sanitaryRoomView(shell, aspect);
  if (bathroom) return bathroom;
  const fit = furnishedView(shell, aspect);
  if (!photograph || walls.length === 0) return fit ?? interiorRoomOverview(shell);
  const cabinetPhoto = () => aspect <= 1 && subjects.some(subject => subject.cabinet)
    ? furnishedView(shell, aspect, true)
    : undefined;
  if (!fit) return cabinetPhoto() ?? interiorRoomOverview(shell);
  const bedroomPhoto = bedPhotograph(room, fit, shell, aspect);
  if (bedroomPhoto && roomCameraEyeClear(bedroomPhoto.pos, shell) && !blockedByRoomGeometry(bedroomPhoto.pos, bedroomPhoto.target, [shell])) return bedroomPhoto;
  const seatingPhoto = seatingPhotograph(room, fit, aspect);
  if (seatingPhoto && roomCameraEyeClear(seatingPhoto.pos, shell) && !blockedByRoomGeometry(seatingPhoto.pos, seatingPhoto.target, [shell])) return seatingPhoto;
  const diningPhoto = diningPhotograph(room, fit, shell, aspect);
  if (diningPhoto) return diningPhoto;
  const cabinet = cabinetPhoto();
  if (cabinet) return cabinet;
  // Furniture fit includes all bounding-box corners. For a client still use a
  // moderate lens and keep verticals near parallel instead of fitting empty corners.
  const pos: BlenderCamera['pos'] = [...fit.pos];
  const target: BlenderCamera['target'] = [...fit.target];
  const distance = Math.hypot(pos[0] - target[0], pos[1] - target[1]);
  pos[2] = Math.min(pos[2], 1.38);
  target[2] = Math.max(target[2], pos[2] - distance * .13);
  // Leave headroom for a fixture above the featured table or bed.
  const pendant = subjects.find(s => s.hangingLight && Math.hypot(s.x / 1000 - target[0], s.z / 1000 - target[1]) < .8);
  let lens = 55;
  if (pendant) {
    target[2] = Math.max(target[2], pos[2] - .02);
    const fixtureDistance = Math.hypot(pos[0] - pendant.x / 1000, pos[1] - pendant.z / 1000);
    const topAngle = Math.atan2(pendant.top / 1000 - pos[2], fixtureDistance);
    const tilt = Math.atan2(target[2] - pos[2], distance);
    lens = Math.max(lens, 2 * Math.atan(Math.tan(topAngle - tilt) / .89) * 180 / Math.PI);
  }
  if (!roomCameraEyeClear(pos, shell) || blockedByRoomGeometry(pos, target, [shell])) return fit;
  const photoFov = Math.min(fit.fovDeg, lens);
  if (distance < 0.01) return { pos, target, fovDeg: photoFov };
  const fx = (target[0] - pos[0]) / distance, fz = (target[1] - pos[1]) / distance;
  const radians = Math.PI / 180;
  const tilt = Math.atan2(target[2] - pos[2], distance);
  const feet = (room.decor ?? []).flatMap(item => {
    const model = furnitureModelFit(item);
    return model && model.height > 150 && model.bottom < 100
      ? catalogFurnitureOutline(item).map(point => ({
        forward: (point.x * MM - pos[0]) * fx + (point.y * MM - pos[1]) * fz,
        side: (point.x * MM - pos[0]) * fz - (point.y * MM - pos[1]) * fx,
        height: model.bottom * MM,
        appliance: item.catalogModel?.decorKind === 'appliance' || item.catalogItemId.startsWith('built-in:decor:app-'),
      })) : [];
  }).filter(point => point.forward > 0.55 && Math.abs(point.side) < point.forward * aspect * (point.appliance ? 1.12 : 0.75));
  const applianceFov = Math.max(photoFov, ...feet.filter(point => point.appliance).map(point =>
    2 * Math.atan(Math.abs(point.side) / (point.forward * aspect * .9)) / radians));
  const bottom = Math.min(tilt - applianceFov * radians / 2, ...feet.map(point =>
    Math.atan2(point.height - pos[2], point.forward) - 2 * radians));
  const cropCorrection = Math.max(0, tilt - applianceFov * radians / 2 - bottom);
  if (!cropCorrection) return { pos, target, fovDeg: Math.min(72, applianceFov) };
  const adjustedTilt = pendant ? tilt : tilt - Math.min(3 * radians, cropCorrection / 2);
  target[2] = pos[2] + distance * Math.tan(adjustedTilt);
  const fovDeg = Math.min(72, applianceFov + 2 * (cropCorrection - (tilt - adjustedTilt)) / radians);
  return { pos, target, fovDeg };
}

/** Frame a furnished wall from its accessible side in split and full 3D views. */
export function furnishedLightingView(room: Space, aspect: number) {
  const base = furnishedRoomView(room, aspect, true);
  const lights = room.lights?.filter(light => !light.hidden);
  if (!base || !lights?.length) return base;
  const [x, depth, y] = base.pos;
  const [tx, tDepth, ty] = base.target;
  const throwDistance = Math.hypot(tx - x, tDepth - depth);
  if (throwDistance < 0.01) return base;
  const forwardX = (tx - x) / throwDistance, forwardZ = (tDepth - depth) / throwDistance;
  const fixturePoints = lights.flatMap(light => {
    const housing = architecturalLightGeometry(light);
    const width = (housing?.width ?? 100) / 2;
    const breadth = (housing?.depth ?? 100) / 2;
    const angle = housing?.angle ?? 0;
    const height = (light.z - (housing?.height ?? 0) / 2) * MM;
    return [-1, 1].flatMap(a => [-1, 1].map(b => new Vector3(
      (light.x + a * width * Math.cos(angle) - b * breadth * Math.sin(angle)) * MM,
      height,
      (light.y + a * width * Math.sin(angle) + b * breadth * Math.cos(angle)) * MM)));
  });
  const furniturePoints = (room.decor ?? []).flatMap(item => {
    const fit = furnitureModelFit(item);
    // Floor coverings can run beneath the camera and wall décor can sit at
    // the room extremes. Fit the movable furniture and its floor contact.
    return fit && fit.height > 150 && fit.bottom < 250 ? catalogFurnitureOutline(item).flatMap(point =>
      [fit.bottom, fit.bottom + fit.height].map(height => new Vector3(point.x * MM, height * MM, point.y * MM))) : [];
  });
  const depthFromEye = (point: Vector3) => (point.x - x) * forwardX + (point.z - depth) * forwardZ;
  const points = [...fixturePoints, ...furniturePoints].filter(point => depthFromEye(point) > 0.3);
  if (!points.length) return base;
  const radians = Math.PI / 180;
  const pitch = Math.atan2(ty - y, throwDistance);
  const angles = points.map(point => Math.atan2(point.y - y, depthFromEye(point)));
  const bottom = Math.min(pitch - base.fovDeg * radians / 2, ...angles.map(angle => angle - 3 * radians));
  const top = Math.max(pitch + base.fovDeg * radians / 2, ...angles.map(angle => angle + 4 * radians));
  const targetHeight = y + throwDistance * Math.tan((bottom + top) / 2);
  const camera = new PerspectiveCamera(60, aspect);
  camera.position.set(x, y, depth);
  camera.lookAt(tx, targetHeight, tDepth);
  camera.updateMatrixWorld(true);
  const lens = Math.max(...points.map(point => {
    const local = point.clone().applyMatrix4(camera.matrixWorldInverse);
    return Math.atan2(Math.max(Math.abs(local.y), Math.abs(local.x) / aspect) * 1.12, -local.z) * 2 / radians;
  }));
  const target: BlenderCamera['target'] = [tx, tDepth, targetHeight];
  return { ...base, target, fovDeg: Math.min(95, Math.max(lens, (top - bottom) / radians)) };
}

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

/** Start a walk inside the room, clear of wall centrelines and floor furniture. */
export function applyWalkthroughCamera(room: Space, camera: PerspectiveCamera): boolean {
  const walls = room.walls.filter(wall => !wall.hidden);
  const ring = roomPolygon({ walls });
  if (ring.length < 3) return false;
  const bounds = planExtents({ walls });
  const occupied = [
    ...room.modules.filter(module => !module.hidden && (module.mountBottomMm ?? 0) < 1700).map(modulePlanCorners),
    ...(room.decor ?? []).flatMap(item => {
      const fit = furnitureModelFit(item);
      return fit && fit.bottom < 1700 && fit.bottom + fit.height > 120 ? [catalogFurnitureOutline(item)] : [];
    }),
  ];
  const fit = furnishedRoomView(room, camera.aspect);
  const x = bounds.minX + bounds.width / 2;
  const y = bounds.minY + bounds.height / 2;
  const clearAt = (point: { x: number; y: number }) =>
    pointInPolygon(point, ring) && !occupied.some(outline => pointInPolygon(point, outline)) &&
    walls.every(wall => {
      const dx = wall.end.x - wall.start.x, dy = wall.end.y - wall.start.y;
      const lengthSquared = dx * dx + dy * dy;
      if (lengthSquared < 1) return true;
      const progress = Math.max(0, Math.min(1, ((point.x - wall.start.x) * dx + (point.y - wall.start.y) * dy) / lengthSquared));
      return Math.hypot(point.x - wall.start.x - progress * dx, point.y - wall.start.y - progress * dy) > wall.thickness / 2 + 120;
    });
  const eye = fit ? { x: fit.pos[0] / MM, y: fit.pos[1] / MM } : { x, y };
  const samples = Array.from({ length: 49 }, (_, i) => ({
    x: bounds.minX + ((i % 7 + .5) * bounds.width) / 7,
    y: bounds.minY + ((Math.floor(i / 7) + .5) * bounds.height) / 7,
  }));
  const spawn = [eye, ...samples].find(clearAt);
  if (!spawn) return false;
  const lookX = fit?.target[0] ?? x * MM;
  const lookZ = fit?.target[1] ?? y * MM;
  camera.position.set(spawn.x * MM, 1.7, spawn.y * MM);
  camera.fov = 75;
  camera.near = .05;
  camera.lookAt(lookX, 1.7, Math.abs(lookX - camera.position.x) + Math.abs(lookZ - camera.position.z) > .01 ? lookZ : lookZ - 1);
  camera.updateProjectionMatrix();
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
