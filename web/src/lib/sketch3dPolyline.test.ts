import { describe, expect, it } from 'vitest';
import { sketch3dPolylineAction, sketch3dPolylineToProfile } from './sketch3dPolyline';

describe('D9 sketch-3d polyline', () => {
  it('closes on double-click after 3 points', () => {
    const pts = [
      { u: 0, v: 0 },
      { u: 100, v: 0 },
      { u: 100, v: 80 },
    ];
    expect(sketch3dPolylineAction(pts, 'click')).toBe('continue');
    expect(sketch3dPolylineAction(pts, 'dblclick')).toBe('close');
  });

  it('closes the loop for massing profile', () => {
    const poly = sketch3dPolylineToProfile([
      { u: 0, v: 0 },
      { u: 10, v: 0 },
      { u: 10, v: 10 },
    ]);
    expect(poly).toHaveLength(4);
    expect(poly![0]).toEqual(poly![3]);
  });
});
