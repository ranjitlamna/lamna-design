import { describe, expect, it } from 'vitest';
import {
  parseVisionWallPolylineJson,
  sketchToWallsFromPolyline2D,
} from './sketchToWalls.js';

describe('sketchToWalls', () => {
  it('builds wall segments from polyline', () => {
    const walls = sketchToWallsFromPolyline2D(
      [
        [0, 0],
        [4000, 0],
        [4000, 3000],
      ],
      'room-1'
    );
    expect(walls).toHaveLength(2);
    expect(walls[0]!.start).toEqual({ x: 0, y: 0 });
    expect(walls[0]!.end).toEqual({ x: 4000, y: 0 });
    expect(walls[0]!.height).toBe(2700);
  });

  it('closes loop when requested', () => {
    const walls = sketchToWallsFromPolyline2D(
      [
        [0, 0],
        [3000, 0],
        [3000, 2000],
        [0, 2000],
      ],
      'room-1',
      { closed: true }
    );
    expect(walls).toHaveLength(4);
    expect(walls[3]!.end).toEqual({ x: 0, y: 0 });
  });

  it('parses vision JSON with markdown fence', () => {
    const raw = '```json\n{"pointsMm":[[0,0],[1000,0],[1000,800]],"closed":false,"confidence":0.9}\n```';
    const p = parseVisionWallPolylineJson(raw);
    expect(p?.pointsMm).toHaveLength(3);
    expect(p?.confidence).toBe(0.9);
  });
});
