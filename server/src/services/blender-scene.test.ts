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

it('preserves fixture output, colour, aim and beam, and excludes hidden fixtures', () => {
  const source = JSON.parse(state);
  const lamp = { id: 'spot', kind: 'spot', x: 700, y: 400, z: 2400, lumens: 1200, beamDeg: 26,
    kelvin: 2700, target: { x: 1300, y: 500 } };
  source.rooms[0].lights = [lamp, { ...lamp, hidden: true }, { ...lamp, on: false }];
  const room = projectStateToScene(JSON.stringify(source)).rooms[0]!;
  expect(room.lights).toHaveLength(1);
  expect(room.lights[0]).toMatchObject({ power: 4, beamDeg: 26, aim: { x: 600, y: -2400, z: 100 } });
  expect(room.lights[0]?.color).toMatch(/^#ff[0-9a-f]{4}$/);
});

it('keeps a selected floor finish inside the closed wall loop', () => {
  const source = JSON.parse(state);
  Object.assign(source.rooms[0], { floorFinishId: 'lp-7', floorFinishName: 'Walnut Veneer' });
  const project = () => projectStateToScene(JSON.stringify(source)).rooms[0]!;
  expect(project().floorFinish).toMatchObject({ materialId: 'lp-7', materialName: 'Walnut Veneer', color: '#6b3f25' });
  expect(project().floorFinish?.polygon).toHaveLength(4);
  source.rooms[0].walls.pop();
  expect(project().floorFinish).toBeUndefined();
});
