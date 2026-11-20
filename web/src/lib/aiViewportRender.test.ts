import { describe, expect, it, vi, beforeEach } from 'vitest';
import { runAiViewportRenderFlow } from './aiViewportRender';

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
});
