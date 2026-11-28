import { describe, expect, it, vi, beforeEach } from 'vitest';
import { runAiViewportRenderFlow } from './aiViewportRender';
import { useDesignStore } from '../stores/design.store';

vi.mock('./api', () => ({
  designApi: {
    post: vi.fn(async () => ({
      data: {
        id: 'job-ai12345',
        designId: 'd1',
        kind: 'ai_viewport',
        status: 'queued',
        creditCost: 2,
        createdAt: new Date().toISOString(),
      },
    })),
  },
}));

vi.mock('./presentationViewportCapture', () => ({
  prepareAndCaptureViewportForAiRender: vi.fn(async () => ({
    dataUrl: 'data:image/png;base64,abc',
    roomName: 'Kitchen',
  })),
}));

describe('aiViewportRender', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useDesignStore.setState({ serverRevision: 7, revision: 0, lastSavedRevision: 0 });
  });

  it('uses presentation capture and posts ai-viewport job', async () => {
    const { prepareAndCaptureViewportForAiRender } = await import('./presentationViewportCapture');
    const { designApi } = await import('./api');

    const job = await runAiViewportRenderFlow({
      designId: 'd1',
      stylePrompt: 'warm kitchen',
    });

    expect(prepareAndCaptureViewportForAiRender).toHaveBeenCalled();
    expect(designApi.post).toHaveBeenCalledWith(
      '/render/ai-viewport',
      expect.objectContaining({
        designId: 'd1',
        viewportImageDataUrl: 'data:image/png;base64,abc',
        sceneLabel: 'Kitchen',
        stylePrompt: 'warm kitchen',
        intent: 'preview',
      })
    );
    expect(job.kind).toBe('ai_viewport');
  });

  it('propagates capture errors', async () => {
    const { prepareAndCaptureViewportForAiRender } = await import('./presentationViewportCapture');
    vi.mocked(prepareAndCaptureViewportForAiRender).mockRejectedValueOnce(
      new Error('Open the 3D view first')
    );

    await expect(runAiViewportRenderFlow({ designId: 'd1' })).rejects.toThrow(/3D view/i);
  });

  it('submits the saved revision shown in the viewport for material enhancement', async () => {
    const { designApi } = await import('./api');
    await runAiViewportRenderFlow({ designId: 'd1', intent: 'enhance' });
    expect(designApi.post).toHaveBeenCalledWith('/render/ai-viewport',
      expect.objectContaining({ designRevision: 7, useProjectMaterials: true }));
  });

  it('keeps an unsaved material change out of a revision-bound enhancement', async () => {
    const { designApi } = await import('./api');
    useDesignStore.setState({ revision: 1 });
    await expect(runAiViewportRenderFlow({ designId: 'd1', intent: 'enhance' })).rejects.toThrow(/save/i);
    expect(designApi.post).not.toHaveBeenCalled();
    await runAiViewportRenderFlow({ designId: 'd1', intent: 'enhance', useProjectMaterials: false });
    expect(designApi.post).toHaveBeenCalledTimes(1);
  });

  it('detects a model replacement while the viewport is capturing', async () => {
    const { prepareAndCaptureViewportForAiRender } = await import('./presentationViewportCapture');
    const { designApi } = await import('./api');
    vi.mocked(prepareAndCaptureViewportForAiRender).mockImplementationOnce(async () => {
      useDesignStore.setState(s => ({ state: { ...s.state }, serverRevision: 8 }));
      return { dataUrl: 'data:image/png;base64,abc', roomName: 'Kitchen' };
    });
    await expect(runAiViewportRenderFlow({ designId: 'd1', intent: 'enhance' })).rejects.toThrow(/capture/i);
    expect(designApi.post).not.toHaveBeenCalled();
  });
});
