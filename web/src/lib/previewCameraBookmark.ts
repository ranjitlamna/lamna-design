import type { CameraBookmark } from '@lamna/types';
import { useDesignStore } from '../stores/design.store';

export type PreviewCameraPose = Pick<CameraBookmark, 'position' | 'target' | 'fov' | 'viewMode'>;

let capture: (() => PreviewCameraPose | null) | null = null;

/** Wired from {@link Preview3D} while the canvas is mounted. */
export function registerPreviewCameraCapture(fn: (() => PreviewCameraPose | null) | null) {
  capture = fn;
}

export function getPreviewCameraPoseOrNull(): PreviewCameraPose | null {
  return capture?.() ?? null;
}

/** Persists the current 3D orbit / walk camera like the in-canvas “Save view” control. */
export function saveCameraViewFromActivePreview(): 'ok' | 'no-camera' {
  const pose = getPreviewCameraPoseOrNull();
  if (!pose) return 'no-camera';
  const bookmarks = useDesignStore.getState().state.cameraBookmarks ?? [];
  useDesignStore.getState().addCameraBookmark({
    id: `cam_${Date.now().toString(36)}`,
    name: `View ${bookmarks.length + 1}`,
    ...pose,
    createdAt: new Date().toISOString(),
  });
  return 'ok';
}
