import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { applyFitPerspectiveCamera, applyInteriorPresentationCamera, bounds3dForModules, bounds3dForRoom, PRESENTATION_CAMERA_PADDING } from './sceneBounds3d';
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
});
