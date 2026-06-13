import { describe, expect, it } from 'vitest';
import { normalizeSketchPayload, wallsToPatches } from './sketch-vision.service.js';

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
});
