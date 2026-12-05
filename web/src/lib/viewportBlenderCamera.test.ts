import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { stillFocusDistance, stillFramingCamera, viewportPoseToBlenderCamera } from './viewportBlenderCamera';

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

it('centres the aimed point and preserves vertical lines in the shifted still frame', () => {
  const camera = stillFramingCamera({ pos: [1, 4, 1.5], target: [1, 1, .8], fovDeg: 52, keepVerticals: true });
  const focus = new Vector3(1, .8, 1).project(camera);
  expect(focus.x).toBeCloseTo(0);
  expect(focus.y).toBeCloseTo(0);
  const foot = new Vector3(2, 0, 1).project(camera);
  const head = new Vector3(2, 2.5, 1).project(camera);
  expect(head.x).toBeCloseTo(foot.x);
});

it('keeps the optical centre and vertical field while narrowing the horizontal crop', () => {
  const pose: Parameters<typeof stillFramingCamera>[0] = {
    pos: [1, 4, 1.5], target: [1, 1, .8], fovDeg: 52, keepVerticals: true,
  };
  const landscape = stillFramingCamera(pose);
  const portrait = stillFramingCamera(pose, 'portrait');
  const square = stillFramingCamera(pose, 'square');
  const project = (camera: typeof portrait) => new Vector3(2, 1.4, 1).project(camera);
  expect(portrait.aspect).toBe(9 / 16);
  expect(square.aspect).toBe(1);
  expect(project(portrait).y).toBeCloseTo(project(landscape).y);
  expect(project(portrait).x).toBeCloseTo(project(landscape).x * 256 / 81);
  expect(new Vector3(1, .8, 1).project(portrait).y).toBeCloseTo(0);
});

it('focuses on axial depth rather than distance along an off-centre ray', () => {
  const pose: Parameters<typeof stillFramingCamera>[0] = {
    pos: [1, 4, 1.5], target: [1, 1, .8], fovDeg: 52, keepVerticals: true,
  };
  const camera = stillFramingCamera(pose, 'portrait');
  expect(stillFocusDistance(camera, { x: 2600, y: 1000, z: 800 })).toBe('3.00');
  expect(stillFocusDistance(camera, { x: 1000, y: 3900, z: 1500 })).toBeUndefined();
  expect(stillFocusDistance(camera, { x: 1000, y: 4100, z: 1500 })).toBeUndefined();
  const pitched = stillFramingCamera({ ...pose, keepVerticals: false });
  expect(stillFocusDistance(pitched, { x: 2600, y: 1000, z: 800 })).toBe('3.08');
});
