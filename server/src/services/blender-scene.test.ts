import { describe, expect, it } from 'vitest';
import { projectStateToScene } from './blender-renderer.js';

const state = JSON.stringify({
  rooms: [
    {
      id: 'r1',
      name: 'Kitchen',
      walls: [
        { id: 'w1', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, thickness: 120 },
        { id: 'w2', start: { x: 4000, y: 0 }, end: { x: 4000, y: 3000 }, thickness: 120 },
        { id: 'w3', start: { x: 4000, y: 3000 }, end: { x: 0, y: 3000 }, thickness: 120 },
        { id: 'w4', start: { x: 0, y: 3000 }, end: { x: 0, y: 0 }, thickness: 120 },
      ],
      modules: [
        {
          id: 'm1',
          type: 'base',
          x: 100,
          y: 200,
          width: 600,
          height: 720,
          depth: 580,
          thick: 18,
          shelves: 1,
          drawers: 0,
          material: 'White Laminate',
        },
      ],
    },
  ],
});

describe('projectStateToScene panelsOf', () => {
  it('emits carcass panel boxes instead of one AABB per module', () => {
    const scene = projectStateToScene(state);
    const mods = scene.rooms[0]?.modules ?? [];
    expect(mods.length).toBeGreaterThan(4);
    expect(mods.some((m) => Math.abs(m.width - 18) < 0.5)).toBe(true);
    expect(mods.some((m) => typeof m.y === 'number' && m.y !== m.height / 2)).toBe(true);
  });

  it('passes viewport camera through (E4)', () => {
    const cam = { pos: [1, 2, 1.7] as [number, number, number], target: [2, 1.5, 1] as [number, number, number], fovDeg: 42 };
    const scene = projectStateToScene(state, cam);
    expect(scene.camera).toEqual(cam);
  });
});
