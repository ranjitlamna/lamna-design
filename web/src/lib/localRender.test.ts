import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkLocalRenderWorker, submitNativeRender } from './localRender';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('./api', () => ({ designApi: api }));

describe('native render destinations', () => {
  const settings = { designId: 'design-1', kind: 'still_hd', designRevision: 3 };
  const jobId = 'local-job-123';
  const worker = 'http://127.0.0.1:43171';
  const response = (value: object, status = 200) => new Response(JSON.stringify(value), { status });
  let fetchWorker: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    api.get.mockReset();
    api.post.mockReset();
    fetchWorker = vi.fn();
    vi.stubGlobal('fetch', fetchWorker);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('uses the server queue by default', async () => {
    api.post.mockResolvedValueOnce({ data: { id: 'server-job' } });
    await expect(submitNativeRender(settings)).resolves.toEqual({ id: 'server-job' });
    expect(api.post).toHaveBeenCalledWith('/render', settings);
    expect(fetchWorker).not.toHaveBeenCalled();
  });

  it('does not submit a local job through an older server', async () => {
    fetchWorker.mockResolvedValueOnce(response({ scriptHash: 'release', busy: false }));
    api.get.mockResolvedValueOnce({ data: {} });
    await expect(submitNativeRender(settings, 'pair-code')).rejects.toThrow('server has not enabled');
    expect(api.post).not.toHaveBeenCalled();
  });

  it('sends only the job package to the paired worker and imports its PNG', async () => {
    const localPackage = { scriptHash: 'release', scene: { rooms: [{}] } };
    api.get.mockResolvedValueOnce({ data: { localStills: true } });
    api.post.mockResolvedValueOnce({ data: { id: jobId, localPackage } })
      .mockResolvedValueOnce({ data: { id: jobId, status: 'done' } });
    fetchWorker.mockResolvedValueOnce(response({ scriptHash: 'release', busy: false }))
      .mockResolvedValueOnce(response({ status: 'running' }, 202))
      .mockResolvedValueOnce(response({ status: 'done', receipt: { exposure: '0.50' } }))
      .mockResolvedValueOnce(new Response('image', { headers: { 'Content-Type': 'image/png' } }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    await expect(submitNativeRender(settings, ' pair-code ')).resolves.toEqual({ id: jobId, status: 'done' });
    expect(api.post.mock.calls[0]?.[1]).toEqual({ ...settings, destination: 'local' });
    expect(fetchWorker).toHaveBeenNthCalledWith(2, worker + '/jobs/' + jobId, expect.objectContaining({
      credentials: 'omit',
      headers: { 'Content-Type': 'application/json', 'X-Lamna-Worker': 'pair-code' },
      body: JSON.stringify(localPackage),
    }));
    expect(api.post.mock.calls[1]?.[0]).toBe('/render/' + jobId + '/local-output');
  });

  it('shows pairing failures without creating a job', async () => {
    fetchWorker.mockResolvedValueOnce(response({ error: 'Check the pairing code.' }, 401));
    await expect(checkLocalRenderWorker('invalid')).rejects.toThrow('Check the pairing code');
    expect(api.post).not.toHaveBeenCalled();
  });
});
