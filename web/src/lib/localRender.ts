import { designApi } from './api';
import type { RenderJob } from '../hooks/useRender';

const worker = 'http://127.0.0.1:43171';
export type LocalRenderHealth = { version: string; scriptHash: string; busy: boolean; cyclesDevice: 'gpu' | 'cpu' };
type LocalRenderStatus = {
  status: 'running' | 'done' | 'failed';
  error?: string;
  receipt?: Record<string, string>;
};

class WorkerResponseError extends Error {}

async function requestWorker(code: string, route: string, init?: RequestInit) {
  let response: Response;
  try {
    response = await fetch(worker + route, {
      ...init,
      credentials: 'omit',
      cache: 'no-store',
      headers: { 'X-Lamna-Worker': code, ...init?.headers },
      signal: AbortSignal.timeout(init?.method === 'POST' ? 180_000 : 30_000),
    });
  } catch {
    throw new Error('Could not reach the local render worker. Check that it is running and allow local network access if your browser asks.');
  }
  if (!response.ok) {
    const detail = await response.json().catch(() => null) as { error?: string } | null;
    throw new WorkerResponseError(detail?.error ?? 'The local render worker rejected the request.');
  }
  return response;
}

export async function checkLocalRenderWorker(code: string): Promise<LocalRenderHealth> {
  if (!code.trim()) throw new Error('Enter the pairing code shown in the local render worker.');
  return (await requestWorker(code.trim(), '/health')).json();
}

export async function finishLocalRender(jobId: string, pairingCode: string) {
  const code = pairingCode.trim();
  const route = '/jobs/' + encodeURIComponent(jobId);
  // The desktop worker owns the render even when the browser is closed.
  // Polling only coordinates importing the completed image into the project.
  for (let check = 0; check < 1350; check++) {
    const result = await (await requestWorker(code, route)).json() as LocalRenderStatus;
    if (result.status === 'done') {
      const png = await (await requestWorker(code, route + '/image')).blob();
      const saved = (await designApi.post<RenderJob>('/render/' + encodeURIComponent(jobId) + '/local-output', png, {
        headers: { 'Content-Type': 'image/png', 'X-Lamna-Render-Receipt': JSON.stringify(result.receipt ?? {}) },
        timeout: 180_000,
      })).data;
      void requestWorker(code, route, { method: 'DELETE' }).catch(() => undefined);
      return saved;
    }
    if (result.status === 'failed') {
      const message = (result.error ?? 'The local render failed.').slice(0, 500);
      await designApi.post('/render/' + encodeURIComponent(jobId) + '/local-failed', { message });
      throw new Error(message);
    }
    await new Promise(resolve => setTimeout(resolve, 2000));
  }
  throw new Error('The worker is still rendering. Use Check local result from the render history.');
}

export async function submitNativeRender(payload: object, pairingCode?: string) {
  if (pairingCode === undefined) return (await designApi.post<RenderJob>('/render', payload)).data;
  const code = pairingCode.trim();
  const health = await checkLocalRenderWorker(code);
  const capability = await designApi.get<{ localStills?: boolean }>('/render/local-capability').catch(() => null);
  if (!capability?.data.localStills) throw new Error('This Lamna server has not enabled local still rendering.');

  if (health.busy) throw new Error('The local worker is already rendering a still.');
  const { data } = await designApi.post<RenderJob & { localPackage: { scriptHash: string } }>('/render', {
    ...payload, destination: 'local',
  }, { timeout: 180_000 });
  const route = '/jobs/' + encodeURIComponent(data.id);
  try {
    if (!data.localPackage || data.localPackage.scriptHash !== health.scriptHash) {
      throw new WorkerResponseError('Update the local worker to the same Lamna release as the server.');
    }
    await requestWorker(code, route, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data.localPackage),
    });
  } catch (error) {
    if (error instanceof WorkerResponseError) {
      await designApi.post('/render/' + encodeURIComponent(data.id) + '/local-failed', { message: error.message });
    }
    throw error;
  }
  return finishLocalRender(data.id, code);
}
