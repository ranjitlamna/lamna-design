import { describe, expect, it } from 'vitest';
import { roomSheetDims } from './roomSheet.js';

describe('roomSheetDims (E11)', () => {
  it('derives W×D from walls and H from floor', () => {
    const dims = roomSheetDims(
      {
        id: 'r1',
        name: 'Kitchen',
        walls: [
          { id: 'w1', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, thickness: 100, height: 2700 },
          { id: 'w2', start: { x: 4000, y: 0 }, end: { x: 4000, y: 3000 }, thickness: 100, height: 2700 },
        ],
        modules: [],
      },
      { id: 'f1', name: 'Ground', elevation: 0, height: 3000, rooms: [] }
    );
    expect(dims.widthMm).toBe(4000);
    expect(dims.depthMm).toBe(3000);
    expect(dims.heightMm).toBe(3000);
  });
});
