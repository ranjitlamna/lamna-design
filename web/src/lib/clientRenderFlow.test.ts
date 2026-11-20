import { describe, expect, it, vi } from 'vitest';
import { runClientRenderFlow } from './clientRenderFlow';

vi.mock('./aiViewportRender.js', () => ({
  runAiViewportRenderFlow: vi.fn(async () => ({
    id: 'job-ai12345',
    designId: 'd1',
    kind: 'ai_viewport',
    status: 'queued',
    creditCost: 2,
    createdAt: new Date().toISOString(),
  })),
}));

vi.mock('./clientRenderOneClick.js', () => ({
  enqueueClientRender: vi.fn(async () => {
    throw new Error('photoreal path must not be the default CTA');
  }),
}));

describe('clientRenderFlow', () => {
  it('queues a preview viewport grab, not an AI enhance', async () => {
    const result = await runClientRenderFlow({
      designId: 'd1',
      requestZoomExtents: () => {},
      setViewMode: () => {},
    });
    expect(result.job.kind).toBe('ai_viewport');
    expect(result.statusLine).toContain('job');
    expect(result.statusLine).toContain('ai12345');
    expect(result.statusLine).toMatch(/Preview/);
    expect(result.statusLine).not.toMatch(/AI/);
  });
});
