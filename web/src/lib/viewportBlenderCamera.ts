import type { PreviewCameraPose } from './previewCameraBookmark';

export type BlenderRenderCamera = {
  pos: [number, number, number];
  target: [number, number, number];
  fovDeg: number;
};

/** Serialized render camera uses plan x, plan depth, height in metres. */
export function viewportPoseToBlenderCamera(pose: PreviewCameraPose): BlenderRenderCamera {
  const toB = (p: [number, number, number]): [number, number, number] => [p[0], p[2], p[1]];
  return {
    pos: toB(pose.position),
    target: toB(pose.target),
    fovDeg: pose.fov ?? 45,
  };
}
