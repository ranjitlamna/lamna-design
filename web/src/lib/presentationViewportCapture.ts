import { useDesignStore } from '../stores/design.store';
import { useWorkspaceStore } from '../stores/workspace.store';
import {
  applyPresentationCameraNow,
  getPresentationCapture,
  waitForAnimationFrames,
  waitForPresentationFit,
  waitForSupplierInstances,
  waitForViewportCaptureReady,
  waitForViewportMaterialTextures,
} from './previewViewportSnapshot';

const SETTLE_MS = 900;
const CAMERA_HOLD_FRAMES = 10;

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Frame the cabinet run at eye level, wait for WebGL to settle, then capture hi-res PNG.
 * SketchUp AI Render workflow: viewport snapshot → generative enhance (rev 18).
 */
export async function prepareAndCaptureViewportForAiRender(): Promise<{
  dataUrl: string;
  roomName?: string;
}> {
  const ds = useDesignStore.getState();
  const ws = useWorkspaceStore.getState();
  if (ws.aiViewportCaptureActive) throw new Error('A presentation capture is already in progress.');

  ds.selectModule(null);
  ws.setViewMode('3d');
  ws.setQualityFx('high');
  ws.setExplodedFactor(0);
  ws.setRenderCompareOverlay(null);
  ws.setAiViewportCaptureActive(true);

  const activeRoom = () => {
    const current = useDesignStore.getState();
    return current.state.rooms.find(r => r.id === current.selectedRoomId) ?? current.state.rooms[0];
  };
  const requestedRoom = activeRoom();
  try {
    await waitForViewportCaptureReady();
    const failure = 'The 3D camera could not frame this room. Retry the capture from the 3D view.';
    const room = activeRoom();
    if (!room || (requestedRoom && requestedRoom.id !== room.id)) throw new Error(failure);
    await waitForSupplierInstances(room.decor ?? []);
    const fit = waitForPresentationFit();
    ws.requestPresentationFit();
    const requestId = useWorkspaceStore.getState().presentationFitRequestId;
    if (!(await fit)) throw new Error(failure);
    const isCurrentRoom = () => {
      const current = useDesignStore.getState();
      return (current.state.rooms.find(r => r.id === current.selectedRoomId) ?? current.state.rooms[0])?.id === room.id &&
        useWorkspaceStore.getState().presentationFitRequestId === requestId;
    };

    for (let i = 0; i < CAMERA_HOLD_FRAMES; i += 1) {
      if (!isCurrentRoom()) throw new Error('The room or requested view changed. Retry the capture.');
      applyPresentationCameraNow();
      await waitForAnimationFrames(1);
    }

    await sleep(SETTLE_MS);
    await waitForViewportMaterialTextures();

    const capture = getPresentationCapture();
    if (!capture) throw new Error(failure);
    if (!isCurrentRoom() || !applyPresentationCameraNow()) throw new Error(failure);
    await waitForAnimationFrames(2);

    if (capture !== getPresentationCapture()) throw new Error(failure);
    if (!isCurrentRoom() || !applyPresentationCameraNow()) throw new Error(failure);
    const dataUrl = capture();
    if (!dataUrl) {
      throw new Error('Open the 3D view first — Preview captures the live viewport.');
    }

    return { dataUrl, roomName: room?.name };
  } finally {
    useWorkspaceStore.getState().setAiViewportCaptureActive(false);
  }
}
