import { designApi } from './api';
import { productionRoom } from '@lamna/parametric';
import type { useSavedDesignSnapshot } from '../hooks/useSavedDesignSnapshot';
import type { RenderJob, RenderJobPayload } from '../hooks/useRender';
import { getPreviewCameraPoseOrNull } from './previewCameraBookmark';
import { viewportPoseToBlenderCamera } from './viewportBlenderCamera';
import { waitForPresentationFit } from './previewViewportSnapshot';
import { furnishedRoomView } from './sceneBounds3d';
import { useWorkspaceStore } from '../stores/workspace.store';

export const CLIENT_RENDER_PRESET = {
  kind: 'still_hd' as const,
  engine: 'eevee' as const,
  useProjectMaterials: true,
  note: 'client-hd-preset',
};

/** Capture the designer's framing at click time. Fit the room when starting outside a 3D view. */
export async function enqueueClientRender(input: {
  designId: string;
  settings?: Pick<RenderJobPayload, 'lighting' | 'engine' | 'useProjectMaterials' | 'stylePrompt' | 'referenceImageDataUrl'>;
  captureSnapshot: ReturnType<typeof useSavedDesignSnapshot>;
  setViewMode: (mode: 'plan' | '3d' | 'split' | 'elevation' | 'walkthrough') => void;
}): Promise<RenderJob> {
  const mode = useWorkspaceStore.getState().viewMode;
  const pose = ['3d', 'split', 'triple', 'quad', 'walkthrough'].includes(mode) ? getPreviewCameraPoseOrNull() : null;
  let camera = pose ? viewportPoseToBlenderCamera(pose) : undefined;
  const { state, selectedRoomId, designRevision } = await input.captureSnapshot(input.designId);
  const room = state.rooms.find(r => r.id === selectedRoomId) ?? state.rooms[0];
  if (!camera) {
    input.setViewMode('3d');
    const fit = waitForPresentationFit(2500);
    useWorkspaceStore.getState().requestPresentationFit();
    await fit;
    const fitted = getPreviewCameraPoseOrNull();
    camera = (room && furnishedRoomView(productionRoom(room), 16 / 9)) ?? (fitted ? viewportPoseToBlenderCamera(fitted) : undefined);
  }
  const res = await designApi.post<RenderJob>('/render', {
    designId: input.designId,
    designRevision,
    ...CLIENT_RENDER_PRESET,
    ...input.settings,
    roomId: room?.id,
    ...(camera ? { camera } : {}),
  });
  return res.data;
}
