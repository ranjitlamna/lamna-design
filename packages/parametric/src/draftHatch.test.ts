import { expect, it } from 'vitest';
import type { DraftPolyline } from '@lamna/types';
import { draftHatchSegments } from './draftHatch.js';

const region: DraftPolyline = {
  id: 'recess', kind: 'polyline', closed: true,
  points: [[0,0],[800,0],[800,600],[600,600],[600,200],[200,200],[200,600],[0,600]].map(([x,y]) => ({ x: x!, y: y! })),
  hatch: { pattern: 'hatch_45', angle: 0, scale: 1 },
};

it('breaks the stroke at both faces of a recess', () => {
  expect(draftHatchSegments(region).filter(([a]) => a.y === 300)).toEqual([
    [{ x: 0, y: 300 }, { x: 200, y: 300 }],
    [{ x: 600, y: 300 }, { x: 800, y: 300 }],
  ]);
});

it('rotates a hatch without changing the outline or issuing strokes on open paths', () => {
  const rotated = draftHatchSegments({ ...region, hatch: { pattern: 'hatch_45', angle: 30 } });
  expect(rotated.length).toBeGreaterThan(0);
  for (const [a,b] of rotated) expect(Math.atan2(b.y-a.y,b.x-a.x)).toBeCloseTo(Math.PI / 6, 8);
  expect(draftHatchSegments({ ...region, closed: false })).toEqual([]);
});
