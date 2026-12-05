import { describe, expect, it } from 'vitest';
import { cameraForScene } from './blender-camera.js';

describe('cameraForScene', () => {
  const room = {
    width: 5000,
    depth: 4000,
    height: 2700,
    modules: [{ x: 20000, z: 1000, width: 650, depth: 580, height: 720, y: 360 }],
    walls: [],
  };

  it('replaces a camera aimed at the origin when the cabinet is elsewhere', () => {
    const camera = cameraForScene({
      rooms: [room],
      camera: { pos: [4, 4, 4], target: [0, 0, 0], fovDeg: 45 },
    });
    expect(camera?.target[0]).toBeGreaterThan(15);
    expect(camera?.fovDeg).toBe(42);
  });

  it('stands far enough back to see a single cabinet', () => {
    const camera = cameraForScene({
      rooms: [room],
      camera: { pos: [0, 0, 2], target: [0, 0, 0], fovDeg: 42 },
    });
    const dx = (camera?.pos[0] ?? 0) - 20.3;
    const dy = (camera?.pos[1] ?? 0) - 1.3;
    expect(Math.hypot(dx, dy)).toBeGreaterThan(2);
  });

  it('frames a north-wall cabinet from inside the room', () => {
    const camera = cameraForScene({ rooms: [{
      width: 4200, depth: 3600, height: 2700,
      modules: [{ x: 600, z: 75, width: 600, depth: 580, height: 720 }],
      walls: [{ x: 0, z: 0, length: 4200, angleDeg: 0 }],
    }] });
    expect(camera!.pos[1]).toBeGreaterThan(camera!.target[1]);
  });

  it('faces the furnished elevation from the interior even when an exterior camera sees the centre through a window', () => {
    const framed = cameraForScene({rooms:[{width:4200,depth:4000,height:2700, minX:0,minZ:0,
      subjects:[{x:2300,z:320,width:800,yaw:0,top:2200}],
      modules:[{x:1900,z:30,width:800,depth:580,height:2200}],
      walls:[{x:0,z:0,length:4200,angleDeg:0,bottom:2200,height:500}]}],
      camera:{pos:[2.3,-3,1.6],target:[2.3,0.3,1.1],fovDeg:45}});
    expect(framed!.pos[1]).toBeGreaterThan(framed!.target[1]);
    expect(framed!.pos[1]).toBeLessThan(4);
  });

  it('keeps a camera already aimed at the cabinet', () => {
    const saved = { pos: [21, 3, 1.5] as [number, number, number], target: [20.3, 1.3, 0.9] as [number, number, number], fovDeg: 35 };
    const camera = cameraForScene({ rooms: [room], camera: saved });
    expect(camera).toEqual(saved);
  });

  it('replaces an inferred exterior shot through an opening in a concave room', () => {
    const floorOutline = [[0, 0], [6000, 0], [6000, 3000], [3000, 3000], [3000, 6000], [0, 6000]]
      .map(([x, y]) => ({ x: x!, y: y! }));
    const camera = cameraForScene({
      rooms: [{ width: 6000, depth: 6000, height: 2700, floorOutline,
        walls: [{ x: 0, z: 0, length: 6000, angleDeg: 0 }],
        subjects: [{ x: 4400, z: 1500, width: 1900, depth: 850, top: 1100, yaw: 0, furnitureFrontDeg: 0 }] }],
      camera: { pos: [5.75, 5.75, 1.5], target: [4.4, 1.5, .55], fovDeg: 42 },
    })!;
    expect(camera.pos[0] < 3 || camera.pos[1] < 3).toBe(true);
    expect(camera.target[0]).toBeCloseTo(4.4);
  });

  it('looks down an unfurnished corridor from inside its floor boundary', () => {
    const camera = cameraForScene({ rooms: [{
      width: 13400, depth: 1200, height: 2700, minX: 0, minZ: 4000,
      floorOutline: [{ x: 0, y: 4000 }, { x: 13400, y: 4000 }, { x: 13400, y: 5200 }, { x: 0, y: 5200 }],
      walls: [
        { x: 0, z: 4000, length: 13400, angleDeg: 0, thickness: 150 },
        { x: 13400, z: 4000, length: 1200, angleDeg: 90, thickness: 150 },
        { x: 13400, z: 5200, length: 13400, angleDeg: 180, thickness: 150 },
        { x: 0, z: 5200, length: 1200, angleDeg: 270, thickness: 150 },
      ],
    }], camera: { pos: [6.7, 15.52, 1.6], target: [6.7, 4.6, 1.05], fovDeg: 42 } })!;
    expect(camera.pos[0]).toBeGreaterThan(0);
    expect(camera.pos[1]).toBeCloseTo(4.6);
    expect(camera.target[0] - camera.pos[0]).toBeGreaterThan(10);
  });
});
