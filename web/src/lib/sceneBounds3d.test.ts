import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { applyFurnishedRoomCamera, applyFitPerspectiveCamera, applyInteriorPresentationCamera, bounds3dForModules, bounds3dForRoom, nextCameraFitFrames, PRESENTATION_CAMERA_PADDING } from './sceneBounds3d';
import type { Space } from '@lamna/types';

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
