import { describe, expect, it } from 'vitest';
import { overlayFromCameraBookmark } from './renderCompareOverlay';

describe('renderCompareOverlay', () => {
  it('builds overlay state from camera bookmark', () => {
    const overlay = overlayFromCameraBookmark({
      id: 'cam_1',
      name: 'Kitchen render',
      position: [0, 0, 0],
      target: [1, 0, 0],
      fov: 45,
      viewMode: 'perspective',
      renderCompareUrl: 'https://example.com/render.png',
      renderCompareModelUrl: 'data:image/jpeg;base64,abc',
      renderCompareOpacity: 55,
    });
    expect(overlay).toEqual({
      sceneName: 'Kitchen render',
      renderUrl: 'https://example.com/render.png',
      modelUrl: 'data:image/jpeg;base64,abc',
      opacity: 55,
    });
  });

  it('returns null when bookmark has no render compare', () => {
    expect(
      overlayFromCameraBookmark({
        id: 'cam_2',
        name: 'Plan',
        position: [0, 0, 0],
        target: [1, 0, 0],
        fov: 45,
        viewMode: 'perspective',
      })
    ).toBeNull();
  });
});
