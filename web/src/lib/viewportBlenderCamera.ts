import type { PreviewCameraPose } from './previewCameraBookmark';

export type BlenderRenderCamera = {
  pos: [number, number, number];
  target: [number, number, number];
  fovDeg: number;
};

/** Three.js Y-up (plan Y → z) → Blender Z-up metres. */
export function viewportPoseToBlenderCamera(pose: PreviewCameraPose): BlenderRenderCamera {
  const toB = (p: [number, number, number]): [number, number, number] => [p[0], p[2], p[1]];
  return {
    pos: toB(pose.position),
    target: toB(pose.target),
    fovDeg: pose.fov ?? 45,
  };
}
