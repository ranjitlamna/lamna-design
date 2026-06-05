import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { designApi } from '../lib/api';

export type RenderEngineId = 'eevee' | 'cycles-cpu' | 'cycles-gpu';

export type RenderCreditsPricing = {
  still: Record<RenderEngineId, number>;
  pano: Record<'4k' | '6k' | '8k', Record<RenderEngineId, number>>;
};

export type RenderCreditsResponse = {
  balance: number;
  pricing: RenderCreditsPricing;
  freeCreditsPerMonth?: number;
  renderCreditsSpentThisMonth?: number;
  freeTierAttributedThisMonth?: number;
  paidCreditsAttributedThisMonth?: number;
};

export interface RenderJob {
  id: string;
  designId: string;
  kind: 'still_4k' | 'panorama_360';
  /** Aligned with Prisma RenderJob.status: queued|running|done|failed. */
  status: 'queued' | 'running' | 'done' | 'failed';
  creditCost: number;
  /** Aligned with Prisma RenderJob.outputUrl. */
  outputUrl?: string | null;
  error?: string | null;
  /** Stored enqueue params for POST /render/:id/retry. */
  payload?: {
    kind: 'still_4k' | 'panorama_360';
    engine?: 'eevee' | 'cycles-cpu' | 'cycles-gpu';
    lighting?: RenderLightingInput;
    panoResolution?: '4k' | '6k' | '8k';
  } | null;
  createdAt: string;
}

export function useRenderCredits() {
  return useQuery({
    queryKey: ['render-credits'],
    queryFn: async () => {
      const res = await designApi.get<RenderCreditsResponse>('/render/credits');
      return res.data;
    },
    staleTime: 30_000,
  });
}

export function useRenderJobs() {
  return useQuery({
    queryKey: ['render-jobs'],
    queryFn: async () => {
      const res = await designApi.get<{ items: RenderJob[] }>('/render');
      return res.data.items;
    },
    refetchInterval: (q) =>
       
      ((q.state.data as RenderJob[]) ?? []).some((j) => j.status === 'queued' || j.status === 'running')
        ? 4000
        : false,
  });
}

export interface RenderLightingInput {
  timeOfDay?: 'dawn' | 'noon' | 'dusk' | 'night';
  hdri?: string;
  hdriStrength?: number;
  exposure?: number;
  sun?: { azimuthDeg: number; elevationDeg: number; strength: number; color?: string };
}

export function useEnqueueRender() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      designId: string;
      kind: 'still_4k' | 'panorama_360';
      engine?: 'eevee' | 'cycles-cpu' | 'cycles-gpu';
      lighting?: RenderLightingInput;
      panoResolution?: '4k' | '6k' | '8k';
    }) => {
      const res = await designApi.post<RenderJob>('/render', input);
      return res.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['render-jobs'] });
      qc.invalidateQueries({ queryKey: ['render-credits'] });
    },
  });
}

/** Re-run a failed job using server-stored `payload` (credits charged again). */
export function useRetryRenderJob() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (jobId: string) => {
      const res = await designApi.post<RenderJob>(`/render/${jobId}/retry`);
      return res.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['render-jobs'] });
      qc.invalidateQueries({ queryKey: ['render-credits'] });
    },
  });
}
