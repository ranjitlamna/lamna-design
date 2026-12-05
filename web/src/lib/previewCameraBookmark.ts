import { newId } from './ids';
import { toast } from 'sonner';
import type { CameraBookmark } from '@lamna/types';
import { resolveLayerStates } from './layerVisibility';
import { useDesignStore } from '../stores/design.store';
import { useWorkspaceStore, type ViewMode } from '../stores/workspace.store';
import {
  clearRenderCompareOverlay,
  overlayFromCameraBookmark,
  showRenderCompareOverlay,
} from './renderCompareOverlay';

export type PreviewCameraPose = Pick<CameraBookmark, 'position' | 'target' | 'fov' | 'viewMode'>;

export interface RenderCompareScenePayload {
  renderUrl: string;
  modelUrl?: string | null;
  opacity?: number;
}

let capture: (() => PreviewCameraPose | null) | null = null;
let applyPose: ((b: CameraBookmark) => void) | null = null;
/** Pose waiting for the 3D canvas to mount (scene clicked from plan view). */
let pendingPose: CameraBookmark | null = null;

/** Wired from {@link Preview3D} while the canvas is mounted. */
export function registerPreviewCameraCapture(fn: (() => PreviewCameraPose | null) | null) {
  capture = fn;
}

export function registerPreviewCameraApply(fn: ((b: CameraBookmark) => void) | null) {
  applyPose = fn;
  if (fn && pendingPose) {
    const b = pendingPose;
    pendingPose = null;
    // Defer one frame so OrbitControls finish mounting before the pose lands.
    requestAnimationFrame(() => fn(b));
  }
}

export function getPreviewCameraPoseOrNull(): PreviewCameraPose | null {
  return capture?.() ?? null;
}

const VALID_VIEW_MODES: ReadonlySet<string> = new Set([
  'plan',
  '3d',
  'split',
  'split-pe',
  'triple',
  'elevation',
  'section',
  'quad',
  'walkthrough',
]);

function snapshotLayerVisibility(): Record<string, boolean> | undefined {
  const { layers, layerSets, activeLayerSetId } = useDesignStore.getState().state;
  if (!layers?.length) return undefined;
  const states = resolveLayerStates(layers, layerSets, activeLayerSetId);
  const out: Record<string, boolean> = {};
  for (const [id, s] of states) out[id] = s.visible;
  return out;
}

function applyLayerVisibilitySnapshot(map: Record<string, boolean> | undefined) {
  if (!map) return;
  const ds = useDesignStore.getState();
  for (const [layerId, visible] of Object.entries(map)) {
    ds.setLayerVisible(layerId, visible);
  }
}

/** Persists the current 3D orbit / walk camera like the in-canvas “Save view” control. */
export function saveCameraViewFromActivePreview(): 'ok' | 'no-camera' {
  const pose = getPreviewCameraPoseOrNull();
  if (!pose) return 'no-camera';
  const { state, selectedRoomId } = useDesignStore.getState();
  const bookmarks = state.cameraBookmarks ?? [];
  const editorViewMode = useWorkspaceStore.getState().viewMode;
  useDesignStore.getState().addCameraBookmark({
    id: newId('cam'),
    name: `Scene ${bookmarks.length + 1}`,
    ...pose,
    roomId: selectedRoomId ?? state.rooms[0]?.id,
    editorViewMode,
    layerVisibility: snapshotLayerVisibility(),
    createdAt: new Date().toISOString(),
  });
  return 'ok';
}

/** Save render compare overlay + camera as a named scene (rev 16 P1). */
export function saveRenderCompareAsScene(payload: RenderCompareScenePayload): 'ok' | 'no-camera' {
  const pose = getPreviewCameraPoseOrNull();
  if (!pose) return 'no-camera';
  const { state, selectedRoomId } = useDesignStore.getState();
  const bookmarks = state.cameraBookmarks ?? [];
  const editorViewMode = useWorkspaceStore.getState().viewMode;
  useDesignStore.getState().addCameraBookmark({
    id: newId('cam'),
    name: `Render ${bookmarks.length + 1}`,
    ...pose,
    roomId: selectedRoomId ?? state.rooms[0]?.id,
    editorViewMode,
    layerVisibility: snapshotLayerVisibility(),
    renderCompareUrl: payload.renderUrl,
    renderCompareModelUrl: payload.modelUrl ?? undefined,
    renderCompareOpacity: payload.opacity ?? 35,
    createdAt: new Date().toISOString(),
  });
  showRenderCompareOverlay({
    sceneName: `Render ${bookmarks.length + 1}`,
    renderUrl: payload.renderUrl,
    modelUrl: payload.modelUrl ?? undefined,
    opacity: payload.opacity ?? 35,
  });
  return 'ok';
}

/** Scene-tab save with user feedback (3D canvas must be mounted to capture). */
export function saveSceneOrToast(): void {
  if (saveCameraViewFromActivePreview() === 'no-camera') {
    toast.message('Open a 3D view first — scenes capture the 3D camera.');
  }
}

/** Overwrite an existing scene with the current camera + view + layers. */
export function updateSceneFromCurrentView(id: string): void {
  const pose = getPreviewCameraPoseOrNull();
  if (!pose) {
    toast.message('Open a 3D view first — scenes capture the 3D camera.');
    return;
  }
  const design = useDesignStore.getState();
  design.updateCameraBookmark(id, {
    ...pose,
    roomId: design.selectedRoomId ?? design.state.rooms[0]?.id,
    editorViewMode: useWorkspaceStore.getState().viewMode,
    layerVisibility: snapshotLayerVisibility(),
  });
  toast.success('Scene updated from current view');
}

export function applyCameraBookmark(b: CameraBookmark): void {
  if (b.editorViewMode && VALID_VIEW_MODES.has(b.editorViewMode)) {
    useWorkspaceStore.getState().setViewMode(b.editorViewMode as ViewMode);
  }
  applyLayerVisibilitySnapshot(b.layerVisibility);
  const overlay = overlayFromCameraBookmark(b);
  if (overlay) showRenderCompareOverlay(overlay);
  else clearRenderCompareOverlay();
  if (applyPose) {
    applyPose(b);
  } else {
    // 3D canvas not mounted yet (e.g. switching plan → 3d in this same
    // call) — Preview3D consumes the pose when it registers.
    pendingPose = b;
  }
}
