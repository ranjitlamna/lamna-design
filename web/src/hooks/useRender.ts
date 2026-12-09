import type { DaylightBalanceLevels, RenderLightingInput } from '@lamna/types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { submitNativeRender } from '../lib/localRender';
import { designApi } from '../lib/api';
import { useSavedDesignSnapshot } from './useSavedDesignSnapshot';

export type RenderEngineId = 'eevee' | 'cycles-cpu' | 'cycles-gpu';
export type RenderCameraBookmark = { id: string; keepVerticals?: boolean };
export type StillFormat = 'landscape' | 'portrait' | 'square';

export type RenderCreditsPricing = {
  still: Record<RenderEngineId, number>;
  pano: Record<'4k' | '6k' | '8k', Record<RenderEngineId, number>>;
  aiViewport: number;
  stillHd?: number;
  stillFhd?: number;
  stillHdByEngine?: Record<RenderEngineId, number>;
  stillFhdByEngine?: Record<RenderEngineId, number>;
};

export type RenderCreditsResponse = {
  balance: number;
  pricing: RenderCreditsPricing;
  freeCreditsPerMonth?: number;
  freeCreditsPerUser?: number;
  freeRemaining?: number;
  purchasedBalance?: number;
  renderCreditsSpentThisMonth?: number;
  freeTierAttributedThisMonth?: number;
  paidCreditsAttributedThisMonth?: number;
  /** Real img2img provider is configured. Preview stays available either way. */
  aiEnhanceReady?: boolean;
};

export interface RenderJobPayload {
  destination?: 'server' | 'local';
  kind?: 'still_hd' | 'still_fhd' | 'still_4k' | 'panorama_360' | 'ai_viewport';
  engine?: 'eevee' | 'cycles-cpu' | 'cycles-gpu';
  renderCompute?: 'eevee' | 'cycles-cpu' | 'cycles-gpu';
  shotBlend?: { sha256: string; bytes: number };
  shotExr?: { sha256: string; bytes: number };
  meteredExposure?: number;
  resolvedWhiteBalance?: { kelvin: number; tint: number };
  resolvedDaylightBalance?: DaylightBalanceLevels;
  softboxMeter?: { mode: 'metered' | 'manual' | 'fixed'; watts: number };
  nativeProgress?:
    | { phase: 'preparing' | 'rendering' | 'saving' }
    | { phase: 'sampling'; completed: number; limit: number };
  lighting?: RenderLightingInput;
  panoResolution?: '4k' | '6k' | '8k';
  stillFormat?: StillFormat;
  stillFocus?: { apertureFStop: number; distanceM?: number };
  useProjectMaterials?: boolean;
  stylePrompt?: string;
  referenceImageDataUrl?: string;
  roomId?: string;
  sourceStillId?: string;
  designVersionId?: string;
  designRevision?: number;
  catalogueSwatches?: Record<string, string>;
  cabinetMapsRefreshed?: true;
  unavailableSwatches?: Array<{ id: number; name?: string }>;
  edgeBandFinishes?: Record<string, { id: number; name: string }>;
  camera?: { pos: [number, number, number]; target: [number, number, number]; fovDeg: number; keepVerticals?: boolean; nearClipM?: number };
  cameraBookmarkName?: string;
  previewFallback?: boolean;
  note?: string;
  intent?: 'preview' | 'enhance';
  aiEnhance?: {
    enhanced?: boolean;
    note?: string;
    originalOutputUrl?: string;
  };
  aiRefine?: {
    pending?: {
      outputUrl?: string;
      sourceOutputUrl?: string;
      refined?: boolean;
      note?: string;
      prompt?: string;
    };
    accepted?: boolean;
    rejected?: boolean;
    note?: string;
    sourceOutputUrl?: string;
  };
}

export interface RenderJob {
  id: string;
  designId: string;
  kind: 'still_hd' | 'still_fhd' | 'still_4k' | 'panorama_360' | 'ai_viewport';
  /** Aligned with Prisma RenderJob.status: queued|running|done|failed. */
  status: 'queued' | 'running' | 'done' | 'failed';
  creditCost: number;
  /** Aligned with Prisma RenderJob.outputUrl. */
  outputUrl?: string | null;
  error?: string | null;
  payload?: RenderJobPayload | null;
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

export type RenderWorkerHealth = {
  mode: 'bullmq' | 'inline-blender' | 'cpu-preview';
  blenderConfigured: boolean;
  blenderPath: string | null;
  redisConfigured: boolean;
  workerListening: boolean;
  photorealReady: boolean;
  cyclesDevice?: 'cpu' | 'gpu' | 'mixed' | 'unknown';
  message: string;
  setupSteps: string[];
  docsPath: string;
};

export function useRenderWorkerHealth() {
  return useQuery({
    queryKey: ['render-worker-health'],
    queryFn: async () => {
      const res = await designApi.get<RenderWorkerHealth>('/render/worker-health');
      return res.data;
    },
    staleTime: 15_000,
    refetchInterval: 20_000,
  });
}

export function useRenderJobs(designId?: string) {
  return useQuery({
    queryKey: ['render-jobs', designId ?? 'all'],
    queryFn: async () => {
      const q = designId ? `?designId=${encodeURIComponent(designId)}` : '';
      const res = await designApi.get<{ items: RenderJob[] }>(`/render${q}`);
      return res.data.items;
    },
    refetchInterval: (q) =>
      ((q.state.data as RenderJob[]) ?? []).some((j) => j.status === 'queued' || j.status === 'running')
        ? 4000
        : false,
  });
}

export function useRenderJob(jobId?: string) {
  return useQuery({
    queryKey: ['render-job', jobId],
    queryFn: async () => (await designApi.get<RenderJob>(`/render/${jobId}`)).data,
    enabled: !!jobId,
  });
}

export type { RenderLightingInput } from '@lamna/types';

export function useEnqueueRender() {
  const qc = useQueryClient();
  const captureSnapshot = useSavedDesignSnapshot();
  return useMutation({
    mutationFn: async (input: {
      designId: string;
      localWorkerCode?: string;
      sourceStillId?: string;
      useSourceRevision?: boolean;
      finalizeLightingProof?: boolean;
      keepBlend?: boolean;
      keepSceneLinear?: boolean;
      recoverMissingSwatches?: boolean;
      recoverSwatchId?: number;
      kind: 'still_hd' | 'still_fhd' | 'still_4k' | 'panorama_360';
      engine?: 'eevee' | 'cycles-cpu' | 'cycles-gpu';
      lighting?: RenderLightingInput;
      panoResolution?: '4k' | '6k' | '8k';
      stillFormat?: StillFormat;
      stillFocus?: RenderJobPayload['stillFocus'];
      nearClipM?: number;
      useProjectMaterials?: boolean;
      stylePrompt?: string;
      referenceImageDataUrl?: string;
      roomId?: string;
      camera?: RenderJobPayload['camera'];
      cameraBookmark?: RenderCameraBookmark;
    }) => {
      const { localWorkerCode, ...payload } = input;
      if (input.useSourceRevision) return submitNativeRender(payload, localWorkerCode);
      const { designRevision, state } = await captureSnapshot(input.designId);
      if (input.roomId && !state.rooms.some(room => room.id === input.roomId)) {
        throw new Error('This shot belongs to a room that is no longer in the design.');
      }
      return submitNativeRender({ ...payload, designRevision }, localWorkerCode);
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['render-jobs'] });
      qc.invalidateQueries({ queryKey: ['render-credits'] });
    },
  });
}

export function useEnqueueAiViewportRender() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      designId: string;
      viewportImageDataUrl: string;
      useProjectMaterials?: boolean;
      stylePrompt?: string;
      referenceImageDataUrl?: string;
      intent?: 'preview' | 'enhance';
    }) => {
      const res = await designApi.post<RenderJob>('/render/ai-viewport', input);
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

export function useRefineRenderJob() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { jobId: string; maskBase64?: string; prompt?: string }) => {
      const res = await designApi.post<RenderJob>(`/render/${input.jobId}/refine`, {
        maskBase64: input.maskBase64,
        prompt: input.prompt,
      });
      return res.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['render-jobs'] });
    },
  });
}

export function useAcceptRenderRefine() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { jobId: string; accept: boolean }) => {
      const res = await designApi.post<RenderJob>(`/render/${input.jobId}/refine/accept`, {
        accept: input.accept,
      });
      return res.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['render-jobs'] });
    },
  });
}
