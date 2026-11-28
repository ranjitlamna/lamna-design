import { describe, expect, it } from 'vitest';
import { projectStateToScene } from './blender-renderer.js';

describe('3D scene measurement', () => {
  it('derives the room from wall solids and the cabinet from its boxes', () => {
    const scene = projectStateToScene(JSON.stringify({
      rooms: [{
        id: 'room-1',
        height: 2700,
        walls: [
          { id: 'w1', start: { x: 0, y: 0 }, end: { x: 5400, y: 0 }, height: 2700, thickness: 150 },
          { id: 'w2', start: { x: 5400, y: 0 }, end: { x: 5400, y: 4000 }, height: 2700, thickness: 150 },
          { id: 'w3', start: { x: 5400, y: 4000 }, end: { x: 0, y: 4000 }, height: 2700, thickness: 150 },
          { id: 'w4', start: { x: 0, y: 4000 }, end: { x: 0, y: 0 }, height: 2700, thickness: 150 },
        ],
        modules: [{
          id: 'mod-1', type: 'base', x: 1500, y: 75, width: 420, height: 720, depth: 320, thick: 18,
          shelves: 1, material: 'White',
        }],
      }],
    }));
    const room = scene.rooms[0];
    expect(room).toBeDefined();
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const wall of room!.walls) {
      const rad = (wall.angleDeg * Math.PI) / 180;
      const endX = wall.x + Math.cos(rad) * wall.length;
      const endZ = wall.z + Math.sin(rad) * wall.length;
      minX = Math.min(minX, wall.x, endX);
      maxX = Math.max(maxX, wall.x, endX);
      minZ = Math.min(minZ, wall.z, endZ);
      maxZ = Math.max(maxZ, wall.z, endZ);
    }
    expect(maxX - minX).toBeCloseTo(5400, 3);
    expect(maxZ - minZ).toBeCloseTo(4000, 3);
    expect(room!.width).toBeCloseTo(5400, 3);
    expect(room!.depth).toBeCloseTo(4000, 3);
    expect(room!.height).toBe(2700);
    expect(Math.max(...room!.modules.map(box => box.height))).toBeGreaterThan(600);
    expect(Math.max(...room!.modules.map(box => box.height))).toBeLessThanOrEqual(720);
  });
});
