import { useDesignStore } from '../stores/design.store';
import { useWorkspaceStore } from '../stores/workspace.store';
import {
  applyPresentationCameraNow,
  captureHiResViewportSnapshotDataUrl,
  captureViewportSnapshotDataUrl,
  waitForAnimationFrames,
  waitForPresentationFit,
  waitForViewportCaptureReady,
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

  ds.selectModule(null);
  ws.setViewMode('3d');
  ws.setQualityFx('high');
  ws.setExplodedFactor(0);
  ws.setRenderCompareOverlay(null);
  ws.setAiViewportCaptureActive(true);

  const room =
    ds.state.rooms.find((r) => r.id === (ds.selectedRoomId ?? ds.state.rooms[0]?.id)) ??
    ds.state.rooms[0];

  try {
    await waitForViewportCaptureReady();

    ws.requestPresentationFit();
    await waitForPresentationFit();

    for (let i = 0; i < CAMERA_HOLD_FRAMES; i += 1) {
      applyPresentationCameraNow();
      await waitForAnimationFrames(1);
    }

    await sleep(SETTLE_MS);

    applyPresentationCameraNow();
    await waitForAnimationFrames(2);

    const dataUrl =
      captureHiResViewportSnapshotDataUrl() ?? captureViewportSnapshotDataUrl('png');
    if (!dataUrl) {
      throw new Error('Open the 3D view first — Preview captures the live viewport.');
    }

    return { dataUrl, roomName: room?.name };
  } finally {
    useWorkspaceStore.getState().setAiViewportCaptureActive(false);
  }
}
