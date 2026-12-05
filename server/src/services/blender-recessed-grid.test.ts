import { expect, it } from 'vitest';
import { projectStateToScene } from './blender-renderer.js';

const polygon = [{ x: 0, y: 0 }, { x: 2000, y: 0 }, { x: 2000, y: 1800 }, { x: 0, y: 1800 }];
const lamp = { id: 'f', kind: 'recessed', x: 1000, y: 900, z: 2500 };
function exportRoom(lights: unknown[], count = 1, downlights?: { lumens: number; kelvin: number; beamDeg: number }) {
  const room = { walls: [], lights, falseCeiling: { enabled: true, polygon, dropMm: 200, lights: count, downlights } };
  return projectStateToScene(JSON.stringify({ rooms: [room] })).rooms[0]!;
}

it('links the ceiling lens to its authored lamp even when the lamp is switched off', () => {
  for (const on of [true, false]) {
    const room = exportRoom([{ ...lamp, on }]);
    expect(room.ceiling?.fixtures).toEqual([{ x: 1000, y: 900, fixtureId: 'f' }]);
    expect(room.lights).toHaveLength(1);
    expect(room.lights[0]?.on).toBe(on ? undefined : false);
  }
});

it('supplies a single real downlight at an unoccupied position', () => {
  for (const lights of [[], [{ ...lamp, z: 2400 }], [{ ...lamp, y: 935 }], [{ ...lamp, hidden: true }],
    [{ ...lamp, kind: 'pendant' }]]) {
    const room = exportRoom(lights);
    const fixtureId = room.ceiling!.fixtures[0]!.fixtureId;
    const generated = room.lights.find(l => l.id === fixtureId);
    expect(generated).toMatchObject({
      x: 1000, z: 900, y: 2500, power: 1.5, beamDeg: 55, color: '#ffc18d',
      housing: { style: 'cob-downlight' }, normalizeBeamFlux: true,
    });
  }
  expect(exportRoom([lamp], 0).ceiling?.fixtures).toEqual([]);
});

it('keeps only the authored fixtures when the grid position is occupied twice', () => {
  const room = exportRoom([lamp, { ...lamp, id: 'other' }]);
  expect(room.ceiling?.fixtures).toEqual([{ x: 1000, y: 900, fixtureId: 'f' }]);
  expect(room.lights.map(light => light.id)).toEqual(['f', 'other']);
});

it('carries settings and retains the housing when automatic downlights are off', () => {
  const room = exportRoom([], 1, { lumens: 0, kelvin: 4000, beamDeg: 65 });
  expect(room.lights).toHaveLength(1);
  expect(room.lights[0]).toMatchObject({ power: 0, on: false, beamDeg: 65, housing: { style: 'cob-downlight' } });
  expect(room.lights[0]!.id).toBe(room.ceiling?.fixtures[0]!.fixtureId);
});
