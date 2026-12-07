import type { PreviewCameraPose } from './previewCameraBookmark';
import { savedViewToBlenderCamera, type BlenderCamera } from '@lamna/parametric';
import { PerspectiveCamera, Vector3 } from 'three';
import type { StillFormat } from '../hooks/useRender';

export const STILL_PREVIEW_SIZE: Record<StillFormat, readonly [number, number]> = {
  landscape: [640, 360],
  portrait: [360, 640],
  square: [480, 480],
};

export function stillAspect(format: StillFormat = 'landscape') {
  const [width, height] = STILL_PREVIEW_SIZE[format];
  return width / height;
}

export type BlenderRenderCamera = {
  pos: [number, number, number];
  target: [number, number, number];
  fovDeg: number;
};

/** Serialized render camera uses plan x, plan depth, height in metres. */
export function viewportPoseToBlenderCamera(pose: PreviewCameraPose): BlenderRenderCamera {
  return savedViewToBlenderCamera(pose);
}

/** Native depth of field uses depth along the optical axis, even in a shifted frame. */
export function stillFocusDistance(camera: PerspectiveCamera, point: { x: number; y: number; z: number }) {
  const viewPoint = new Vector3(point.x / 1000, point.z / 1000, point.y / 1000)
    .applyMatrix4(camera.matrixWorldInverse);
  const distance = -viewPoint.z;
  return distance >= .25 && distance <= 50 ? distance.toFixed(2) : undefined;
}

/** Match the native still's vertical field of view and two-point perspective. */
export function stillFramingCamera(still: BlenderCamera, format?: StillFormat): PerspectiveCamera {
  const { pos, target } = still;
  const fov = Math.min(120, Math.max(10, still.fovDeg));
  const camera = new PerspectiveCamera(fov, stillAspect(format), still.nearClipM ?? .05, 1000);
  camera.position.set(pos[0], pos[2], pos[1]);
  const run = Math.hypot(target[0] - pos[0], target[1] - pos[1]);
  const shift = run > .01 ? (target[2] - pos[2]) / (2 * run * Math.tan(fov * Math.PI / 360)) : Infinity;
  if (still.keepVerticals && Math.abs(shift) <= .75) {
    camera.lookAt(target[0], pos[2], target[1]);
    camera.projectionMatrix.elements[9] = 2 * shift;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  } else {
    camera.lookAt(target[0], target[2], target[1]);
  }
  camera.updateMatrixWorld(true);
  return camera;
}
