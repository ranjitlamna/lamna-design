import { describe, expect, it } from 'vitest';
import { viewportPoseToBlenderCamera } from './viewportBlenderCamera';

describe('viewportPoseToBlenderCamera (E4)', () => {
  it('swaps Y-up height onto Blender Z', () => {
    const cam = viewportPoseToBlenderCamera({
      position: [1, 1.7, 3],
      target: [2, 1.2, 1],
      fov: 42,
      viewMode: 'perspective',
    });
    expect(cam.pos).toEqual([1, 3, 1.7]);
    expect(cam.target).toEqual([2, 1, 1.2]);
    expect(cam.fovDeg).toBe(42);
  });
});
