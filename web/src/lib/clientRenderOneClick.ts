import { designApi } from './api';
import type { RenderJob } from '../hooks/useRender';
import { getPreviewCameraPoseOrNull } from './previewCameraBookmark';
import { viewportPoseToBlenderCamera } from './viewportBlenderCamera';

export const CLIENT_RENDER_PRESET = {
  kind: 'still_hd' as const,
  engine: 'eevee' as const,
  useProjectMaterials: true,
  note: 'client-hd-preset',
};

/** Frame 3D + enqueue the default HD still. FHD and 4K stay explicit. */
export async function enqueueClientRender(input: {
  designId: string;
  requestZoomExtents: () => void;
  setViewMode: (mode: 'plan' | '3d' | 'split' | 'elevation' | 'walkthrough') => void;
}): Promise<RenderJob> {
  input.setViewMode('3d');
  input.requestZoomExtents();
  await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  const pose = getPreviewCameraPoseOrNull();
  const res = await designApi.post<RenderJob>('/render', {
    designId: input.designId,
    ...CLIENT_RENDER_PRESET,
    ...(pose ? { camera: viewportPoseToBlenderCamera(pose) } : {}),
  });
  return res.data;
}
