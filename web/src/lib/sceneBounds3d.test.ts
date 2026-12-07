import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { applyFurnishedRoomCamera, applyFitPerspectiveCamera, applyInteriorPresentationCamera, applyWalkthroughCamera, bounds3dForModules, bounds3dForRoom, cabinetDetailView, furnishedLightingView, furnishedRoomView, nextCameraFitFrames, PRESENTATION_CAMERA_PADDING } from './sceneBounds3d';
import type { Space } from '@lamna/types';
import { bedLinenMesh, blockedByRoomGeometry, blockedByWall, catalogFurnitureOutline, catalogFurnitureParts, furnitureModelFit, furnitureSubject, furnishedView, moduleCarcassCenterYMm, modulePlanCorners, pointInPolygon, wallSolids } from '@lamna/parametric';
import { stillFramingCamera } from './viewportBlenderCamera';

const boxVertices = [-.5, .5].flatMap(x => [-.5, .5].flatMap(y => [-.5, .5].flatMap(z => [x, y, z])));

function furnitureVertices(item: NonNullable<Space['decor']>[number]): THREE.Vector3[] {
  return catalogFurnitureParts(item).flatMap(part => {
    const positions = part.linen ? bedLinenMesh(part.linen, part.curtainPanel).positions : boxVertices;
    const scale = new THREE.Vector3(...part.size).multiplyScalar(.001);
    const center = new THREE.Vector3(...part.center).multiplyScalar(.001);
    const rotation = new THREE.Euler(0, part.yaw, 0);
    const vertices: THREE.Vector3[] = [];
    for (let i = 0; i < positions.length; i += 3) {
      vertices.push(new THREE.Vector3(positions[i], positions[i + 1], positions[i + 2])
        .multiply(scale).applyEuler(rotation).add(center));
    }
    return vertices;
  });
}

it.each([0, 90])('keeps the automatic cabinet photograph clear of a structural column at %s degrees', orientation => {
  const corners = [{ x: 0, y: 0 }, { x: 5200, y: 0 }, { x: 5200, y: 4600 }, { x: 0, y: 4600 }];
  const unit: Space['modules'][number] = {
    id: 'unit', type: 'base', x: orientation ? 5125 : 2100, y: orientation ? 1900 : 75, orientation,
    width: 600, depth: 580, height: 720, thick: 18, shelves: 1, drawers: 0, material: 'BWR',
  };
  const room: Space = { id: 'structural', name: 'Kitchen', modules: [unit], walls: corners.map((start, i) => ({
    id: `wall-${i}`, start, end: corners[(i + 1) % 4]!, thickness: 150, height: 2700,
  })) };
  const original = furnishedRoomView(room, 16 / 9, true)!;
  const scenePoint = ([x, y, z]: typeof original.pos) => new THREE.Vector3(x, z, y);
  const midpoint = scenePoint(original.pos).lerp(scenePoint(original.target), .5);
  const column = { id: 'column', x: midpoint.x * 1000 - 150, y: midpoint.z * 1000 - 150,
    width: 300, depth: 300, height: 2700 };
  const next = furnishedRoomView({ ...room, columns: [column] }, 16 / 9, true)!;
  const solid = new THREE.Box3(new THREE.Vector3(column.x / 1000, 0, column.y / 1000),
    new THREE.Vector3((column.x + column.width) / 1000, 2.7, (column.y + column.depth) / 1000));
  const eye = scenePoint(next.pos);
  const direction = scenePoint(next.target).sub(eye);
  const hit = new THREE.Ray(eye, direction.clone().normalize()).intersectBox(solid, new THREE.Vector3());
  expect(hit == null || eye.distanceTo(hit) >= direction.length()).toBe(true);
  expect(next.target.slice(0, 2)).toEqual(original.target.slice(0, 2));
  expect(furnishedRoomView({ ...room, columns: [{ ...column, hidden: true }] }, 16 / 9, true)).toEqual(original);
});

it('checks an angled beam at its actual height and only up to the camera target', () => {
  const room = { width: 5000, depth: 4000, height: 2700, structures: [{
    id: 'beam', kind: 'beam' as const, x: 2500, y: 2250, z: 1500,
    width: 1600, depth: 250, height: 500, rotation: 45,
  }] };
  expect(blockedByRoomGeometry([2, .5, 2.3], [2, 3, 2.3], [room])).toBe(true);
  expect(blockedByRoomGeometry([2, .5, 1.3], [2, 3, 1.3], [room])).toBe(false);
  expect(blockedByRoomGeometry([2, .5, 2.3], [2, .6, 2.3], [room])).toBe(false);
});

it('frames a rotated cabinet from inside the room without cutting off its corners', () => {
  const corners = [{ x: 0, y: 0 }, { x: 4200, y: 0 }, { x: 4200, y: 3200 }, { x: 0, y: 3200 }];
  const unit: Space['modules'][number] = { id: 'base', type: 'base', x: 4125, y: 900, width: 600, depth: 580,
    height: 720, thick: 18, shelves: 1, drawers: 0, material: 'BWR', orientation: 90 };
  const room: Space = { id: 'detail', name: 'Kitchen', modules: [unit], walls: corners.map((start, i) => ({
    id: `w${i}`, start, end: corners[(i + 1) % 4]!, thickness: 150, height: 2700,
  })) };
  expect(cabinetDetailView(room, 'missing', 1)).toBeUndefined();
  for (const format of ['landscape', 'square', 'portrait'] as const) {
    const shot = cabinetDetailView(room, unit.id, format === 'portrait' ? 9 / 16 : format === 'square' ? 1 : 16 / 9)!;
    expect(shot.pos[0]).toBeGreaterThan(.075);
    expect(shot.pos[0]).toBeLessThan(3.545);
    for (const keepVerticals of [false, true]) {
      const camera = stillFramingCamera({ ...shot, keepVerticals }, format);
      const height = moduleCarcassCenterYMm(unit);
      for (const corner of modulePlanCorners(unit)) for (const y of [height - unit.height / 2, height + unit.height / 2]) {
        const p = new THREE.Vector3(corner.x / 1000, y / 1000, corner.y / 1000).project(camera);
        expect(Math.max(Math.abs(p.x), Math.abs(p.y))).toBeLessThan(.86);
      }
    }
  }
});

it('keeps the entire cabinet run in portrait and square stills with either lens correction', () => {
  const corners = [{ x: 0, y: 0 }, { x: 4800, y: 0 }, { x: 4800, y: 4000 }, { x: 0, y: 4000 }];
  const room: Space = {
    id: 'kitchen-photo', name: 'Kitchen',
    walls: corners.map((start, i) => ({ id: `w${i}`, start, end: corners[(i + 1) % 4]!, thickness: 150, height: 2700 })),
    modules: [[150, 600, 2200], [750, 3300, 760], [4050, 600, 2200]].map(([x, width, height], i) => ({
      id: `cabinet-${i}`, type: 'base', x: x!, y: 75, width: width!, depth: 580, height: height!,
      thick: 18, shelves: 0, drawers: 0, material: 'mdf-18', orientation: 0,
    })),
  };
  for (const format of ['portrait', 'square'] as const) {
    const shot = furnishedRoomView(room, format === 'portrait' ? 9 / 16 : 1, true)!;
    expect(shot.pos[2]).toBeCloseTo(1.38);
    for (const keepVerticals of [false, true]) {
      const camera = stillFramingCamera({ ...shot, keepVerticals }, format);
      for (const cabinet of room.modules) {
        const center = moduleCarcassCenterYMm(cabinet);
        for (const point of modulePlanCorners(cabinet)) {
          for (const height of [center - cabinet.height / 2, center + cabinet.height / 2]) {
            const { x, y } = new THREE.Vector3(point.x / 1000, height / 1000, point.y / 1000).project(camera);
            expect(Math.max(Math.abs(x), Math.abs(y))).toBeLessThan(.93);
          }
        }
      }
    }
  }
});

it('keeps a sofa, coffee table and standing lamp inside the seating photograph with and without straight verticals', () => {
  const corners = [{ x: 0, y: 0 }, { x: 5000, y: 0 }, { x: 5000, y: 4000 }, { x: 0, y: 4000 }];
  const room: Space = {
    id: 'living', name: 'Living', modules: [],
    walls: corners.map((start, i) => ({ id: 'w' + i, start, end: corners[(i + 1) % corners.length]!, thickness: 150, height: 2700 })),
    decor: [
      { id: 'sofa', catalogItemId: 'built-in:decor:sofa-3seat', position: { x: 2400, y: 1100 }, orientation: 0, scale: 1, z: 0 },
      { id: 'table', catalogItemId: 'built-in:decor:table-coffee-rect', position: { x: 2000, y: 2300 }, orientation: 15, scale: 1, z: 0 },
      { id: 'lamp', catalogItemId: 'built-in:decor:lt-floor', position: { x: 3700, y: 1150 }, orientation: 0, scale: 1, z: 0 },
    ],
  };
  const shot = furnishedRoomView(room, 16 / 9, true)!;
  expect(shot.pos[2]).toBeCloseTo(1.17);
  for (const keepVerticals of [false, true]) {
    const camera = stillFramingCamera({ ...shot, keepVerticals });
    for (const item of room.decor!) {
      const size = furnitureModelFit(item)!;
      for (const point of catalogFurnitureOutline(item)) for (const height of [size.bottom, size.bottom + size.height]) {
        const { x, y } = new THREE.Vector3(point.x / 1000, height / 1000, point.y / 1000).project(camera);
        expect(Math.max(Math.abs(x), Math.abs(y))).toBeLessThan(.9);
      }
    }
  }
});

it('keeps the seating subject when square and portrait shots also contain a cabinet', () => {
  const points = [{ x: 0, y: 0 }, { x: 5000, y: 0 }, { x: 5000, y: 4000 }, { x: 0, y: 4000 }];
  const room: Space = {
    id: 'living', name: 'Living',
    walls: points.map((start, i) => ({ id: 'w' + i, start, end: points[(i + 1) % points.length]!, thickness: 150, height: 2700 })),
    modules: [{ id: 'tv-base', type: 'base', x: 370, y: 1200, width: 1900, depth: 550,
      height: 550, thick: 18, shelves: 0, drawers: 0, material: 'Natural Oak', orientation: 90 }],
    decor: [
      { id: 'sofa', catalogItemId: 'built-in:decor:studio-sofa-crescent', position: { x: 2400, y: 1600 }, orientation: 0, scale: 1, z: 0 },
      { id: 'table', catalogItemId: 'built-in:decor:table-coffee-rect', position: { x: 2400, y: 2700 }, orientation: 0, scale: 1, z: 0 },
      { id: 'chair', catalogItemId: 'built-in:decor:chair-accent', position: { x: 1000, y: 2650 }, orientation: 90, scale: 1, z: 0 },
    ],
  };
  for (const format of ['landscape', 'square', 'portrait'] as const) {
    const shot = furnishedRoomView(room, format === 'portrait' ? 9 / 16 : format === 'square' ? 1 : 16 / 9, true)!;
    expect(shot.pos[2]).toBeCloseTo(1.17);
    for (const keepVerticals of [false, true]) {
      const camera = stillFramingCamera({ ...shot, keepVerticals }, format);
      for (const item of room.decor!.filter(item => item.id !== 'chair')) {
        const size = furnitureModelFit(item)!;
        for (const corner of catalogFurnitureOutline(item)) {
          for (const height of [size.bottom, size.bottom + size.height]) {
            const { x, y } = new THREE.Vector3(corner.x / 1000, height / 1000, corner.y / 1000).project(camera);
            expect(Math.max(Math.abs(x), Math.abs(y)), `${format} ${keepVerticals} ${item.id}`).toBeLessThan(.9);
          }
        }
      }
    }
  }
});

it('starts a walkthrough at eye level inside a concave room whose bounds centre is outside', () => {
  const points = [[5000, 2000], [9000, 2000], [9000, 3000], [6500, 3000], [6500, 6000], [5000, 6000]]
    .map(([x, y]) => ({ x: x!, y: y! }));
  const room: Space = {
    id: 'walk', name: 'L-shaped entry', modules: [],
    walls: points.map((start, i) => ({ id: 'w' + i, start, end: points[(i + 1) % points.length]!, height: 2700, thickness: 150 })),
  };
  const camera = new THREE.PerspectiveCamera();
  expect(applyWalkthroughCamera(room, camera)).toBe(true);
  expect(pointInPolygon({ x: camera.position.x * 1000, y: camera.position.z * 1000 }, points)).toBe(true);
  expect(camera.position.y).toBe(1.7);
  expect(camera.getWorldDirection(new THREE.Vector3()).y).toBeCloseTo(0);
});

it('keeps the photograph inside an L-shaped room when the subject is visible from outside through an opening', () => {
  const points = [[0, 0], [6000, 0], [6000, 3000], [3000, 3000], [3000, 6000], [0, 6000]]
    .map(([x, y]) => ({ x: x!, y: y! }));
  const room: Space = {
    id: 'photo-l', name: 'L-shaped living room', modules: [],
    walls: points.map((start, i) => ({ id: 'w' + i, start, end: points[(i + 1) % points.length]!, height: 2700, thickness: 120 })),
    windows: [{ id: 'return-window', wallId: 'w2', position: 100, width: 2350, sillHeight: 350, height: 1600 }],
    decor: [{ id: 'sofa', catalogItemId: 'built-in:decor:sofa-3seat', position: { x: 4400, y: 1500 }, orientation: 0, scale: 1, z: 0 }],
  };
  const photo = furnishedRoomView(room, 16 / 9, true)!;
  expect(photo).toBeDefined();
  expect(pointInPolygon({ x: photo.pos[0] * 1000, y: photo.pos[1] * 1000 }, points)).toBe(true);
  expect(photo.target[0]).toBeGreaterThan(3.5);
  const shell = { width: 6000, depth: 6000, height: 2700,
    walls: room.walls.flatMap(w => wallSolids(w, [], room.windows!)) };
  for (const corner of catalogFurnitureOutline(room.decor![0]!)) {
    expect(blockedByWall(photo.pos, [corner.x / 1000, corner.y / 1000, .5], [shell])).toBe(false);
  }
});

it('searches for a clear viewpoint when furniture occupies all four camera corners', () => {
  const cornerFurniture = [250, 4750].flatMap(x => [250, 3750].map(z =>
    ({ x, z, width: 420, depth: 560, top: 2200, yaw: 35 })));
  const room = {
    width: 5000, depth: 4000, height: 2700,
    walls: [{ x: 0, z: 0, length: 5000, angleDeg: 0 }],
    subjects: [{ x: 2450, z: 1650, width: 1900, depth: 850, top: 1100, yaw: 0, furnitureFrontDeg: 0 },
      ...cornerFurniture],
  };
  const fit = furnishedView(room)!;
  expect(fit.target.slice(0, 2)).toEqual([2.45, 1.65]);
  expect(cornerFurniture.every(({x, z}) => Math.hypot(fit.pos[0] * 1000 - x, fit.pos[1] * 1000 - z) > 350)).toBe(true);
});

it('keeps a rotated ceiling track and a coffee table in the lighting view', () => {
  const corners = [{ x: 0, y: 0 }, { x: 5100, y: 0 }, { x: 5100, y: 4100 }, { x: 0, y: 4100 }];
  const room: Space = {
    id: 'lighting', name: 'Living', modules: [],
    walls: corners.map((start, i) => ({ id: 'w' + i, start, end: corners[(i + 1) % 4]!, thickness: 150, height: 2700 })),
    decor: [{ id: 'table', catalogItemId: 'built-in:decor:table-coffee-rect',
      position: { x: 2550, y: 1500 }, orientation: 0, scale: 1, z: 0 }],
    lights: [{ id: 'track', kind: 'track', style: 'magnetic-track', length: 1150, rotationDeg: 30, x: 2550, y: 1500, z: 2700 }],
  };
  const aspect = 16 / 9;
  const pose = furnishedLightingView(room, aspect)!;
  const camera = new THREE.PerspectiveCamera(pose.fovDeg, aspect, .04, 100);
  camera.up.set(0, 0, 1);
  camera.position.set(...pose.pos);
  camera.lookAt(...pose.target);
  camera.updateMatrixWorld(true);
  for (const side of [-1, 1]) {
    const railEnd = new THREE.Vector3(2.55 + side * .575 * Math.cos(Math.PI / 6), 1.5 + side * .575 / 2, 2.7);
    const tableEdge = new THREE.Vector3(2.55 + side * .6, 1.5 + side * .35, 0);
    for (const subject of [railEnd, tableEdge]) {
      const point = subject.project(camera);
      expect(Math.max(Math.abs(point.x), Math.abs(point.y))).toBeLessThan(1);
    }
  }
});

it.each([.7, 16/9])('frames a complete imported building without room walls at aspect %s', aspect => {
  const room: Space = { id:'exchange', name:'SketchUp study', walls:[], modules:[], decor:[
    {id:'structure',catalogItemId:'cab',orientation:0,scale:1,z:0,position:{x:1200,y:4500},
      catalogModel:{name:'Cabin', decorKind:'art', modelUrl:'/uploads/catalog/example.glb',
        defaultWidth:6750,defaultDepth:4872,defaultHeight:3066}},
  ]};
  expect(bounds3dForRoom(room)).not.toBeNull();
  const pose = furnishedRoomView(room, aspect, true)!;
  const cam = new THREE.PerspectiveCamera(pose.fovDeg, aspect, .01, 200);
  cam.up.set(0,0,1);
  cam.position.set(...pose.pos);
  cam.lookAt(...pose.target);
  cam.updateMatrixWorld();
  for (const x of [-2.175,4.575]) for (const y of [2.064,6.936]) for (const z of [0,3.066]) {
    const projected = new THREE.Vector3(x,y,z).project(cam);
    expect(Math.abs(projected.x)).toBeLessThan(.901);
    expect(Math.abs(projected.y)).toBeLessThan(.901);
    expect(projected.z).toBeLessThan(1);
  }
});

it.each([false, true])('keeps the mirror and basin in frame with a side table in the room (photograph %s)', photograph => {
  const corners = [{x:0,y:0},{x:2500,y:0},{x:2500,y:2600},{x:0,y:2600}];
  const room: Space = {id:'bath', name:'Bathroom', modules:[], walls:corners.map((start,i)=>({
    id:'w'+i,start,end:corners[(i+1)%4]!,height:2700,thickness:150,
  })), decor: [
    {id:'basin',catalogItemId:'built-in:decor:bath-pedestal-basin',position:{x:1000,y:320},z:0,scale:1,orientation:0},
    {id:'mirror',catalogItemId:'built-in:decor:art-vanity-mirror',position:{x:1000,y:100},z:1100,scale:1,orientation:0},
    {id:'side-table',catalogItemId:'built-in:decor:studio-side-table-01',position:{x:420,y:1900},z:0,scale:1,orientation:0},
  ]};
  const shot = furnishedRoomView(room,16/9,photograph)!;
  const camera = new THREE.PerspectiveCamera(shot.fovDeg,16/9,.05,100);
  camera.position.set(...shot.pos);
  camera.up.set(0,0,1);
  camera.lookAt(...shot.target);
  camera.updateMatrixWorld();
  for (const point of [new THREE.Vector3(1,.1,2), new THREE.Vector3(1,.45,0)]) {
    expect(Math.abs(point.project(camera).y)).toBeLessThan(.94);
  }
});

it('composes a tighter dining photograph while keeping the pendant canopy in view', () => {
  const corners = [{x:0,y:0},{x:3600,y:0},{x:3600,y:4000},{x:0,y:4000}];
  const room: Space = {id:'d', name:'Dining', modules:[], walls:corners.map((start,i)=>({
    id:'w'+i,start,end:corners[(i+1)%4]!,height:2700,thickness:150,
  })), decor: [
    {id:'table',catalogItemId:'built-in:decor:dining-draped',position:{x:1800,y:2000},orientation:0,scale:1,z:0},
    {id:'light',catalogItemId:'built-in:decor:lt-chandelier-linear',position:{x:1800,y:2000},orientation:0,scale:1,z:2100},
  ]};
  const fit = furnishedRoomView(room, 16/9)!;
  const shot = furnishedRoomView(room, 16/9, true)!;
  expect(shot.fovDeg).toBeLessThan(fit.fovDeg - 10);
  const camera = new THREE.PerspectiveCamera(shot.fovDeg,16/9,.05,100);
  camera.up.set(0,0,1);
  camera.position.set(...shot.pos);
  camera.lookAt(...shot.target);
  camera.updateMatrixWorld();
  expect(new THREE.Vector3(1.8,2,2.7).project(camera).y).toBeLessThan(.91);
});

it('fills more of a wide-room photograph with an offset dining group while keeping the aim above the floor', () => {
  const corners = [{ x: 0, y: 0 }, { x: 6500, y: 0 }, { x: 6500, y: 5150 }, { x: 0, y: 5150 }];
  const room: Space = {
    id: 'dining', name: 'Dining', modules: [],
    walls: corners.map((start, index) => ({
      id: 'wall-' + index, start, end: corners[(index + 1) % 4]!, height: 2950, thickness: 150,
    })),
    decor: [
      { id: 'table', catalogItemId: 'built-in:decor:dining-6', position: { x: 4830, y: 1760 }, orientation: 0, scale: 1, z: 0 },
      ...[4280, 5290].flatMap(x => [1150, 2400].map(y => ({
        id: `chair-${x}-${y}`, catalogItemId: 'built-in:decor:chair-dining', position: { x, y },
        orientation: y < 1760 ? 180 : 0, scale: 1, z: 0,
      }))),
    ],
  };
  const shot = furnishedRoomView(room, 16 / 9, true)!;
  const tableDistance = Math.hypot(shot.target[0] - shot.pos[0], shot.target[1] - shot.pos[1]);
  expect(tableDistance * Math.tan(shot.fovDeg * Math.PI / 360)).toBeLessThan(1.7);
  expect(shot.target[2]).toBeGreaterThanOrEqual(0);
});

it('keeps a six-seat dining arrangement and ceiling canopy within the photograph', () => {
  const corners = [{x:5000,y:0},{x:8600,y:0},{x:8600,y:4000},{x:5000,y:4000}];
  const chairs = [6200, 6800, 7400].flatMap(x => [1250, 2750].map(y => ({
    id: `${x}-${y}`, catalogItemId:'built-in:decor:chair-dining',position:{x,y},z:0,scale:1,orientation:y < 2000 ? 0 : 180,
  })));
  const room: Space = {id:'dining', name:'Dining', modules:[], walls:corners.map((start,i)=>({
    id:'w'+i,start,end:corners[(i+1)%4]!,height:2700,thickness:150,
  })), decor: [
    ...chairs,
    {id:'table',catalogItemId:'built-in:decor:dining-draped',position:{x:6800,y:2000},orientation:0,scale:1,z:0},
    {id:'light',catalogItemId:'built-in:decor:lt-chandelier-linear',position:{x:6800,y:2000},orientation:0,scale:1,z:2100},
  ]};
  const shot = furnishedRoomView(room, 16 / 9, true)!;
  const points = chairs.flatMap(chair => catalogFurnitureOutline(chair).map(p => new THREE.Vector3(p.x / 1000, 0, p.y / 1000)));
  points.push(new THREE.Vector3(6.8, 2.7, 2));
  const fridge: NonNullable<Space['decor']>[number] = {
    id: 'fridge', catalogItemId: 'built-in:decor:app-fridge-2d-l',
    position: { x: (shot.pos[0] + 6.8) * 500, y: (shot.pos[1] + 2) * 500 },
    z: 0, scale: 1, orientation: 0,
  };
  const subject = furnitureSubject(catalogFurnitureParts(fridge), fridge)!;
  const bounds = new THREE.Box3(
    new THREE.Vector3(subject.x - subject.width / 2, subject.z - subject.depth! / 2, 0).multiplyScalar(.001),
    new THREE.Vector3(subject.x + subject.width / 2, subject.z + subject.depth! / 2, subject.top).multiplyScalar(.001),
  );
  const tableTop = new THREE.Vector3(6.8, 2, .75);
  const blocked = (position: typeof shot.pos) => {
    const eye = new THREE.Vector3(...position);
    const direction = tableTop.clone().sub(eye);
    const hit = new THREE.Ray(eye, direction.clone().normalize()).intersectBox(bounds, new THREE.Vector3());
    return hit != null && hit.distanceTo(eye) < direction.length();
  };
  expect(blocked(shot.pos)).toBe(true);
  const reframed = furnishedRoomView({ ...room, decor: [...room.decor!, fridge] }, 16 / 9, true)!;
  expect(blocked(reframed.pos)).toBe(false);
  for (const keepVerticals of [true, false]) {
    const camera = stillFramingCamera({ ...shot, keepVerticals });
    for (const point of points) {
      const projected = point.clone().project(camera);
      expect(Math.max(Math.abs(projected.x), Math.abs(projected.y))).toBeLessThan(.95);
    }
  }
});

it('keeps the ceiling canopy and bed feet in the same frame in a compact furnished bedroom', () => {
  const room = {
    width: 4400, depth: 4200, height: 2700,
    walls: [{ x: 0, z: 0, length: 4400, angleDeg: 0 }],
    subjects: [
      { x: 2200, z: 2835, width: 1584, depth: 2040, yaw: 0, top: 1100, furnitureFrontDeg: 0 },
      { x: 2200, z: 2750, width: 746, depth: 664, yaw: 0, bottom: 1902, top: 2700, hangingLight: true },
    ],
  };
  const view = furnishedView(room)!;
  const camera = new THREE.PerspectiveCamera(view.fovDeg, 16 / 9, .05, 150);
  camera.position.set(...view.pos);
  camera.up.set(0, 0, 1);
  camera.lookAt(...view.target);
  camera.updateMatrixWorld();
  expect(view.fovDeg).toBeLessThan(80);
  for (const item of room.subjects) {
    for (const dx of [-item.width / 2, item.width / 2]) for (const dz of [-item.depth / 2, item.depth / 2]) {
      for (const height of [item.bottom ?? 0, item.top]) {
        const p = new THREE.Vector3((item.x + dx) / 1000, (item.z + dz) / 1000, height / 1000).project(camera);
        expect(Math.abs(p.x)).toBeLessThanOrEqual(.901);
        expect(Math.abs(p.y)).toBeLessThanOrEqual(.901);
        expect(p.z).toBeLessThan(1);
      }
    }
  }
});

it('frames the foot and head of a bed in an offset bedroom containing a wall cabinet', () => {
  const corners = [{ x: 5000, y: 5000 }, { x: 9400, y: 5000 }, { x: 9400, y: 9200 }, { x: 5000, y: 9200 }];
  const room: Space = { id: 'room', name: 'Guest', walls: corners.map((start, i) => ({
    id: String(i), start, end: corners[(i + 1) % 4]!, height: 2700, thickness: 150,
  })), modules: [{ id: 'wardrobe', type: 'base', x: 5100, y: 5200, width: 2000, height: 2100,
    depth: 600, thick: 18, shelves: 2, drawers: 0, material: 'MR Plywood' }],
    decor: [{ id: 'bed', catalogItemId: 'built-in:decor:bed-queen', position: { x: 7200, y: 7100 },
      orientation: 0, z: 0, scale: 1 }] };
  const camera = new THREE.PerspectiveCamera(45, 16 / 9, .05, 150);
  expect(applyFurnishedRoomCamera(room, camera, { target: new THREE.Vector3(), update() {} })).toBe(true);
  camera.updateMatrixWorld();
  for (const x of [7.2 - .765, 7.2 + .765]) for (const z of [7.1 - 1.015, 7.1 + 1.015]) {
    for (const y of [0, 1.1]) {
      const p = new THREE.Vector3(x, y, z).project(camera);
      expect(Math.max(Math.abs(p.x), Math.abs(p.y))).toBeLessThanOrEqual(.91);
      expect(p.z).toBeLessThan(1);
    }
  }
});

it('keeps the entire bed in a photo even when its foot is close to a wall', () => {
  const corners = [{ x: 0, y: 5200 }, { x: 5000, y: 5200 }, { x: 5000, y: 9400 }, { x: 0, y: 9400 }];
  const bed = { id: 'bed', catalogItemId: 'built-in:decor:bed-king', position: { x: 2500, y: 8030 },
    orientation: 0, z: 0, scale: 1 };
  const room: Space = { id: 'photo-bedroom', name: 'Bedroom', modules: [], decor: [bed],
    walls: corners.map((start, i) => ({ id: String(i), start, end: corners[(i + 1) % 4]!, height: 2700, thickness: 150 })) };
  const aspect = 16 / 9;
  const shot = furnishedRoomView(room, aspect, true)!;
  const camera = new THREE.PerspectiveCamera(shot.fovDeg, aspect, .05, 150);
  camera.position.set(...shot.pos);
  camera.up.set(0, 0, 1);
  for (const corrected of [false, true]) {
    camera.lookAt(shot.target[0], shot.target[1], corrected ? shot.pos[2] : shot.target[2]);
    camera.updateMatrixWorld();
    const distance = Math.hypot(shot.target[0] - shot.pos[0], shot.target[1] - shot.pos[1]);
    const shift = corrected ? (shot.target[2] - shot.pos[2]) / (distance * Math.tan(shot.fovDeg * Math.PI / 360)) : 0;
    for (const vertex of furnitureVertices(bed)) {
      const point = new THREE.Vector3(vertex.x, vertex.z, vertex.y).project(camera);
      expect(Math.max(Math.abs(point.x), Math.abs(point.y - shift))).toBeLessThan(.91);
    }
  }
});

it('keeps a near bedside table and the whole bed in the square client photograph', () => {
  const corners = [{ x: 0, y: 5200 }, { x: 5000, y: 5200 }, { x: 5000, y: 9400 }, { x: 0, y: 9400 }];
  const room: Space = { id: 'bed-and-table', name: 'Primary bedroom', modules: [], decor: [
    { id: 'bed', catalogItemId: 'built-in:decor:bed-king', position: { x: 2500, y: 8030 }, orientation: 0, z: 0, scale: 1 },
    { id: 'side', catalogItemId: 'built-in:decor:table-side-round', position: { x: 1100, y: 7340 }, orientation: 0, z: 0, scale: 1 },
  ], walls: corners.map((start, i) => ({ id: String(i), start, end: corners[(i + 1) % 4]!, height: 2700, thickness: 150 })) };
  const shot = furnishedRoomView(room, 1, true)!;
  for (const keepVerticals of [false, true]) {
    const camera = stillFramingCamera({ ...shot, keepVerticals }, 'square');
    for (const item of room.decor!) {
      for (const point of furnitureVertices(item)) {
        point.project(camera);
        expect(Math.max(Math.abs(point.x), Math.abs(point.y))).toBeLessThan(.91);
      }
    }
  }
});

it.each([0, 90])('frames the bed and table under a high chandelier at %i degrees', orientation => {
  const corners = [{ x: 5000, y: 5200 }, { x: 9400, y: 5200 }, { x: 9400, y: 9400 }, { x: 5000, y: 9400 }];
  const turned = ({ x, y }: { x: number; y: number }) => orientation ? { x: y - 100, y: 14500 - x } : { x, y };
  const room: Space = { id: 'bed-and-chandelier', name: 'Guest bedroom', modules: [], decor: [
    { id: 'bed', catalogItemId: 'built-in:decor:bed-queen', position: turned({ x: 7200, y: 8030 }), orientation, z: 0, scale: 1 },
    { id: 'table', catalogItemId: 'built-in:decor:table-side-round', position: turned({ x: 6050, y: 7340 }), orientation, z: 0, scale: 1 },
    { id: 'light', catalogItemId: 'built-in:decor:lt-chandelier-classic', position: turned({ x: 7200, y: 7950 }), orientation, z: 1902, scale: 1 },
  ], walls: corners.map((start, i) => ({ id: String(i), start: turned(start), end: turned(corners[(i + 1) % 4]!), height: 2700, thickness: 150 })) };
  const shot = furnishedRoomView(room, 16 / 9, true)!;
  expect(shot.fovDeg).toBeLessThan(90);
  if (orientation) expect(shot.pos[1]).toBeGreaterThan(7.45);
  else expect(shot.pos[0]).toBeLessThan(7.05);
  for (const keepVerticals of [false, true]) {
    const camera = stillFramingCamera({ ...shot, keepVerticals }, 'landscape');
    const bed = furnitureVertices(room.decor![0]).map(point => point.project(camera));
    const table = furnitureVertices(room.decor![1]).map(point => point.project(camera));
    for (const point of [...bed, ...table]) expect(Math.max(Math.abs(point.x), Math.abs(point.y))).toBeLessThan(.91);
    const widths = bed.map(point => point.x);
    expect(Math.max(...widths) - Math.min(...widths)).toBeGreaterThan(.68);
  }
});

describe('sceneBounds3d', () => {
  it('fits camera in metres for a mm-sized kitchen room', () => {
    const room: Space = {
      id: 'r1',
      name: 'Kitchen',
      walls: [
        {
          id: 'w1',
          start: { x: 0, y: 0 },
          end: { x: 4000, y: 0 },
          thickness: 100,
          height: 2700,
        },
      ],
      modules: [{ id: 'm1', type: 'base', x: 100, y: 0, width: 600, depth: 580, height: 720, thick: 18, shelves: 0, drawers: 0, material: 'mdf-18', orientation: 0 }],
      doors: [],
      windows: [],
    };
    const b = bounds3dForRoom(room);
    expect(b).not.toBeNull();
    const cam = new THREE.PerspectiveCamera(45, 1, 0.1, 5000);
    applyFitPerspectiveCamera(b!, cam, null);
    expect(cam.position.x).toBeLessThan(20);
    expect(cam.position.y).toBeLessThan(10);
    expect(cam.position.z).toBeLessThan(20);
  });

  it('presentation padding pulls camera farther than baseline', () => {
    const room: Space = {
      id: 'r1',
      name: 'Kitchen',
      walls: [
        {
          id: 'w1',
          start: { x: 0, y: 0 },
          end: { x: 4000, y: 0 },
          thickness: 100,
          height: 2700,
        },
      ],
      modules: [{ id: 'm1', type: 'base', x: 100, y: 0, width: 600, depth: 580, height: 720, thick: 18, shelves: 0, drawers: 0, material: 'mdf-18', orientation: 0 }],
      doors: [],
      windows: [],
    };
    const b = bounds3dForRoom(room)!;
    const baseCam = new THREE.PerspectiveCamera(45, 1, 0.1, 5000);
    const paddedCam = new THREE.PerspectiveCamera(45, 1, 0.1, 5000);
    applyFitPerspectiveCamera(b, baseCam, null, { presentationPadding: 1 });
    applyFitPerspectiveCamera(b, paddedCam, null, { presentationPadding: PRESENTATION_CAMERA_PADDING });
    const baseDist = baseCam.position.distanceTo(new THREE.Vector3(
      ((b.minX + b.maxX) / 2) * 0.001,
      baseCam.position.y,
      ((b.minZ + b.maxZ) / 2) * 0.001
    ));
    const paddedDist = paddedCam.position.distanceTo(new THREE.Vector3(
      ((b.minX + b.maxX) / 2) * 0.001,
      paddedCam.position.y,
      ((b.minZ + b.maxZ) / 2) * 0.001
    ));
    expect(paddedDist).toBeGreaterThan(baseDist * 1.08);
  });

  it('interior presentation uses eye-level camera inside room span', () => {
    const room: Space = {
      id: 'r1',
      name: 'Kitchen',
      walls: [
        {
          id: 'w1',
          start: { x: 0, y: 0 },
          end: { x: 4000, y: 0 },
          thickness: 100,
          height: 2700,
        },
      ],
      modules: [{ id: 'm1', type: 'base', x: 100, y: 0, width: 600, depth: 580, height: 720, thick: 18, shelves: 0, drawers: 0, material: 'mdf-18', orientation: 0 }],
      doors: [],
      windows: [],
    };
    const b = bounds3dForRoom(room)!;
    const cam = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 5000);
    applyInteriorPresentationCamera(b, cam, null);
    expect(cam.position.y).toBeGreaterThan(1.2);
    expect(cam.position.y).toBeLessThan(1.8);
    expect(cam.fov).toBe(42);
  });

  it('stands far enough back to frame a 2400 mm wardrobe', () => {
    const cam = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 5000);
    const bounds = { minX: 50, maxX: 3150, minZ: 50, maxZ: 1350, maxY: 2650 };
    applyInteriorPresentationCamera(bounds, cam, null);
    const cz = ((bounds.minZ + bounds.maxZ) / 2) * 0.001;
    expect(cam.position.z - cz).toBeGreaterThan(1.8);
    expect(cam.position.z - cz).toBeLessThan(2.3);
    expect(cam.fov).toBeGreaterThan(50);
    expect(cam.fov).toBeLessThanOrEqual(70);
  });

  it('module bounds tighten framing vs full room shell', () => {
    const room: Space = {
      id: 'r1',
      name: 'Kitchen',
      walls: [
        {
          id: 'w1',
          start: { x: 0, y: 0 },
          end: { x: 4000, y: 0 },
          thickness: 100,
          height: 2700,
        },
        {
          id: 'w2',
          start: { x: 4000, y: 0 },
          end: { x: 4000, y: 3000 },
          thickness: 100,
          height: 2700,
        },
      ],
      modules: [
        {
          id: 'm1',
          type: 'base',
          x: 100,
          y: 100,
          width: 3600,
          depth: 580,
          height: 720,
          thick: 18,
          shelves: 0,
          drawers: 0,
          material: 'mdf-18',
          orientation: 0,
        },
      ],
      doors: [],
      windows: [],
    };
    const roomBounds = bounds3dForRoom(room)!;
    const modBounds = bounds3dForModules(room)!;
    expect(modBounds.maxX - modBounds.minX).toBeLessThan(roomBounds.maxX - roomBounds.minX);
  });

  it('keeps the fit budget until the camera controls exist', () => {
    expect(nextCameraFitFrames(120, false)).toBe(120);
    expect(nextCameraFitFrames(120, true)).toBe(19);
    expect(nextCameraFitFrames(19, true)).toBe(18);
    expect(nextCameraFitFrames(0, true)).toBe(0);
  });
});

it('aims from inside a narrow split view at the rotated cabinet on the east wall', () => {
  const pts=[{x:0,y:0},{x:4200,y:0},{x:4200,y:3000},{x:0,y:3000}];
  const room: Space = {id:'r', name:'Corner trial',
    walls:pts.map((start,i)=>({ id:'w'+i, start, end:pts[(i+1)%4]!, height:2700,thickness:150 })),
    modules:[{id:'c',type:'corner',x:4125,y:75,width:1050,depth:900,height:720,thick:18,shelves:1,
      drawers:0,material:'BWR',catalogItemId:'pack:kcorn-base-L-900',orientation:90}]};
  const cam=new THREE.PerspectiveCamera(50,0.46,0.05,150);
  const controls={target:new THREE.Vector3(), update(){}};
  expect(applyFurnishedRoomCamera(room,cam,controls)).toBe(true);
  expect(cam.position.x).toBeGreaterThan(0.075);
  expect(cam.position.x).toBeLessThan(3.225);
  expect(controls.target.x).toBeCloseTo(3.675);
  expect(controls.target.z).toBeCloseTo(0.600);
});

it('keeps the outer corners of two separated cabinets inside the HD frame', () => {
  const wallPoints = [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, { x: 0, y: 3000 }];
  const modules: Space['modules'] = [400, 2200].map((x, i) => ({
    id: 'cabinet-' + i, type: 'base', x, y: 400, width: i ? 600 : 1000, depth: 580,
    height: 720, thick: 18, shelves: 1, drawers: 0, material: 'BWR', orientation: 0,
  }));
  const room: Space = { id: 'r', name: 'Kitchen', modules, walls: wallPoints.map((start, i) => ({
    id: 'wall-' + i, start, end: wallPoints[(i + 1) % 4]!, height: 2700, thickness: 150,
  })) };
  const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.05, 150);
  expect(applyFurnishedRoomCamera(room, camera, { target: new THREE.Vector3(), update() {} })).toBe(true);
  camera.updateMatrixWorld();
  for (const m of modules) {
    for (const x of [m.x, m.x + m.width]) for (const z of [m.y, m.y + m.depth]) {
      for (const y of [0, 832]) {
        const projected = new THREE.Vector3(x / 1000, y / 1000, z / 1000).project(camera);
        expect(Math.abs(projected.x)).toBeLessThanOrEqual(0.901);
        expect(Math.abs(projected.y)).toBeLessThanOrEqual(0.901);
        expect(projected.z).toBeLessThan(1);
      }
    }
  }
});
