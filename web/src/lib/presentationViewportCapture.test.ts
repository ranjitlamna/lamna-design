import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDesignStore } from '../stores/design.store';
import { useWorkspaceStore } from '../stores/workspace.store';
import * as viewport from './previewViewportSnapshot';
import { prepareAndCaptureViewportForAiRender } from './presentationViewportCapture';

describe('presentation viewport readiness', () => {
  const snapshot = vi.fn(() => 'data:image/png;base64,frame');
  beforeEach(() => {
    vi.useFakeTimers();
    useDesignStore.getState().hydrateFromServer({
      designName: 'Capture', rooms: [{ id: 'room', name: 'Kitchen', walls: [], modules: [], doors: [], windows: [] }],
    }, 1);
    vi.spyOn(viewport, 'getPresentationCapture').mockReturnValue(snapshot);
    vi.spyOn(viewport, 'waitForViewportCaptureReady').mockResolvedValue();
    vi.spyOn(viewport, 'waitForAnimationFrames').mockResolvedValue();
    vi.spyOn(viewport, 'waitForPresentationFit').mockResolvedValue(true);
    vi.spyOn(viewport, 'applyPresentationCameraNow').mockReturnValue(true);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    snapshot.mockClear();
  });
  it('returns no pixels when the renderer reports a failed fit', async () => {
    vi.mocked(viewport.waitForPresentationFit).mockResolvedValue(false);
    await expect(prepareAndCaptureViewportForAiRender()).rejects.toThrow('Retry');
    expect(snapshot).not.toHaveBeenCalled();
    expect(useWorkspaceStore.getState().aiViewportCaptureActive).toBe(false);
  });
  it('discards the capture if the canvas remounts after the final fit', async () => {
    vi.mocked(viewport.getPresentationCapture).mockReturnValueOnce(snapshot).mockReturnValue(null);
    const result = expect(prepareAndCaptureViewportForAiRender()).rejects.toThrow('Retry');
    await vi.runAllTimersAsync();
    await result;
    expect(snapshot).not.toHaveBeenCalled();
  });
  it('waits for the finish textures before capturing the room', async () => {
    let finishLoading!: () => void;
    vi.spyOn(viewport, 'waitForViewportMaterialTextures').mockReturnValue(new Promise(resolve => {
      finishLoading = resolve;
    }));
    const result = prepareAndCaptureViewportForAiRender();
    await vi.runAllTimersAsync();
    expect(snapshot).not.toHaveBeenCalled();
    finishLoading();
    await expect(result).resolves.toEqual({ dataUrl: 'data:image/png;base64,frame', roomName: 'Kitchen' });
    expect(snapshot).toHaveBeenCalledOnce();
  });
});
