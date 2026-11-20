import { describe, expect, it } from 'vitest';
import { normalizeSketchPayload, openingsToPatches, wallsToPatches } from './sketch-vision.service.js';

describe('sketch-vision.service', () => {
  it('normalizes polylineMm from payload', () => {
    const n = normalizeSketchPayload({
      polylineMm: [
        [0, 0],
        [100, 200],
      ],
    });
    expect(n.polylineMm).toEqual([
      [0, 0],
      [100, 200],
    ]);
  });

  it('wallsToPatches emits addWall ops', () => {
    const patches = wallsToPatches('room-a', [
      {
        id: 'w1',
        start: { x: 0, y: 0 },
        end: { x: 100, y: 0 },
        height: 2700,
        thickness: 100,
      },
    ]);
    expect(patches[0]).toMatchObject({ op: 'addWall', roomId: 'room-a' });
  });

  it('openingsToPatches maps door and window onto a wall', () => {
    const wall = {
      id: 'w1',
      start: { x: 0, y: 0 },
      end: { x: 4000, y: 0 },
      height: 2700,
      thickness: 100,
    };
    const patches = openingsToPatches('room-a', [
      { kind: 'door', wallId: 'w1', position: 400, width: 900, height: 2100 },
      { kind: 'window', wallIndex: 0, position: 1600, width: 1200, height: 1200, sillHeight: 900 },
    ], [wall]);
    expect(patches).toHaveLength(2);
    expect(patches[0]).toMatchObject({ op: 'addDoor', roomId: 'room-a' });
    expect(patches[1]).toMatchObject({ op: 'addWindow', roomId: 'room-a' });
  });
});
