import {
  nestPanels,
  nestPanelsGuillotine,
  nestPanelsTrueShape,
  TRUESHAPE_ALGORITHM_ID,
  type BoardSpec,
  type NestingResult,
  type GuillotineMachine,
  type GuillotineNestingResult,
} from '@lamna/parametric';
import type { CutlistRow } from '@lamna/types';

export type NestingMachine = 'cnc-router' | GuillotineMachine;

export interface NestRequest {
  rows: CutlistRow[];
  boards: BoardSpec[];
  machine?: NestingMachine;
  algorithm?: string;
}

export interface NestingRunResult extends NestingResult {
  source: 'server' | 'local';
  fallbackReason?: string;
  algorithm?: string;
  machine?: NestingMachine;
  cuts?: GuillotineNestingResult['boards'][number]['cuts'];
  trueAreaMm2?: number;
}

export function runLocalNest(
  rows: CutlistRow[],
  boards: BoardSpec[],
  machine: NestingMachine,
  algorithm?: string
): NestingRunResult {
  if (algorithm === TRUESHAPE_ALGORITHM_ID) {
    const res = nestPanelsTrueShape(rows, boards);
    return { ...res, source: 'local', machine: 'cnc-router', algorithm };
  }
  if (machine === 'beam-saw' || machine === 'panel-saw') {
    const res = nestPanelsGuillotine(rows, boards, { machine });
    return { ...res, source: 'local', machine };
  }
  return { ...nestPanels(rows, boards), source: 'local', machine: 'cnc-router' };
}

export interface LamnaClientOptions {
  baseUrl: string;
  bearerToken: string;
}

function apiBase(baseUrl: string): string {
  return baseUrl.replace(/\/$/, '');
}

function authHeaders(token: string, json = false): Record<string, string> {
  const h: Record<string, string> = { Authorization: `Bearer ${token}` };
  if (json) {
    h['Content-Type'] = 'application/json';
    h.Accept = 'application/json';
    h['X-Requested-With'] = 'XMLHttpRequest';
  }
  return h;
}

export function createLamnaClient(opts: LamnaClientOptions) {
  const base = apiBase(opts.baseUrl);
  const token = opts.bearerToken;

  return {
    async nest(body: NestRequest): Promise<NestingRunResult> {
      const url = new URL(`${base}/nesting`);
      if (body.algorithm) url.searchParams.set('algorithm', body.algorithm);
      if (body.machine) url.searchParams.set('machine', body.machine);
      const res = await fetch(url.toString(), {
        method: 'POST',
        headers: authHeaders(token, true),
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`Nesting failed: HTTP ${res.status}`);
      const data = (await res.json()) as NestingRunResult;
      return { ...data, source: 'server', machine: body.machine };
    },

    async listStationQueue(kind: string, limit = 20) {
      const res = await fetch(`${base}/stations/${encodeURIComponent(kind)}/queue?limit=${limit}`, {
        headers: authHeaders(token),
      });
      if (!res.ok) throw new Error(`Station queue failed: HTTP ${res.status}`);
      return res.json() as Promise<{ items: unknown[] }>;
    },

    async claimStationJob(kind: string, queueId: string, version: number) {
      const res = await fetch(
        `${base}/stations/${encodeURIComponent(kind)}/queue/${encodeURIComponent(queueId)}/claim`,
        {
          method: 'POST',
          headers: { ...authHeaders(token), 'If-Match': String(version) },
        }
      );
      if (!res.ok) throw new Error(`Claim failed: HTTP ${res.status}`);
      return res.json();
    },

    async completeStationJob(kind: string, queueId: string, version: number) {
      const res = await fetch(
        `${base}/stations/${encodeURIComponent(kind)}/queue/${encodeURIComponent(queueId)}/complete`,
        {
          method: 'POST',
          headers: { ...authHeaders(token), 'If-Match': String(version) },
        }
      );
      if (!res.ok) throw new Error(`Complete failed: HTTP ${res.status}`);
      return res.json();
    },

    async fetchAssetPackManifest(packId: string) {
      const res = await fetch(`${base}/asset-packs/${encodeURIComponent(packId)}/manifest`, {
        headers: authHeaders(token),
      });
      if (!res.ok) throw new Error(`Manifest fetch failed: HTTP ${res.status}`);
      return res.json();
    },
  };
}

export type LamnaClient = ReturnType<typeof createLamnaClient>;

export { TRUESHAPE_ALGORITHM_ID } from '@lamna/parametric';
