import type { CameraBookmark } from '@lamna/types';
import { captureViewportSnapshotDataUrl } from './previewViewportSnapshot';
import { useWorkspaceStore } from '../stores/workspace.store';

export type RenderCompareOverlayState = {
  sceneName?: string;
  renderUrl: string;
  modelUrl?: string;
  opacity: number;
};

export function overlayFromCameraBookmark(b: CameraBookmark): RenderCompareOverlayState | null {
  if (!b.renderCompareUrl) return null;
  return {
    sceneName: b.name,
    renderUrl: b.renderCompareUrl,
    modelUrl: b.renderCompareModelUrl,
    opacity: b.renderCompareOpacity ?? 35,
  };
}

export function showRenderCompareOverlay(state: RenderCompareOverlayState): void {
  useWorkspaceStore.getState().setRenderCompareOverlay(state);
}

export function clearRenderCompareOverlay(): void {
  useWorkspaceStore.getState().setRenderCompareOverlay(null);
}

/** Sync saved scene overlay — refresh live model snapshot when 3D is open. */
export function refreshRenderCompareModelSnapshot(): void {
  const cur = useWorkspaceStore.getState().renderCompareOverlay;
  if (!cur) return;
  const snap = captureViewportSnapshotDataUrl();
  if (!snap) return;
  useWorkspaceStore.getState().setRenderCompareOverlay({ ...cur, modelUrl: snap });
}

export async function exportRenderCompareComposite(
  overlay: RenderCompareOverlayState
): Promise<void> {
  const w = 1280;
  const h = 720;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  const load = (src: string) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Image load failed'));
      img.src = src;
    });

  const renderImg = await load(overlay.renderUrl);
  ctx.drawImage(renderImg, 0, 0, w, h);
  if (overlay.modelUrl) {
    const modelImg = await load(overlay.modelUrl);
    ctx.globalAlpha = overlay.opacity / 100;
    ctx.drawImage(modelImg, 0, 0, w, h);
    ctx.globalAlpha = 1;
  }

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
  if (!blob) throw new Error('Export failed');
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${(overlay.sceneName ?? 'render-scene').replace(/\s+/g, '-')}.jpg`;
  a.click();
  URL.revokeObjectURL(url);
}
