import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { designApi } from '../lib/api';
import type {
  DesignDetail,
  DesignState,
  DesignSummary,
  DesignVersionDiffResponse,
  DesignWipItem,
  PipelineStage,
} from '@lamna/types';

export function useDesignsList(projectId?: string, options?: { refetchInterval?: number }) {
  return useQuery({
    queryKey: ['designs', { projectId }],
    queryFn: async () => {
      const res = await designApi.get<{ items: DesignSummary[]; nextCursor?: string }>(
        '/designs',
        { params: { projectId } }
      );
      return res.data;
    },
    staleTime: 15_000,
    refetchInterval: options?.refetchInterval,
    refetchIntervalInBackground: true,
  });
}

export function usePatchDesignPipelineStage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { designId: string; pipelineStage: PipelineStage }) => {
      const res = await designApi.patch<DesignDetail>(
        `/designs/${input.designId}/pipeline-stage`,
        { pipelineStage: input.pipelineStage }
      );
      return res.data;
    },
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ['designs'] });
      qc.invalidateQueries({ queryKey: ['design-wip'] });
      qc.setQueryData(['design', data.id], data);
    },
  });
}

/** BI-C3 — set design-level sales channel for catalog + quote resolution. */
export function usePatchDesignSalesChannel() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { designId: string; salesChannelId: string | null }) => {
      const res = await designApi.patch<DesignDetail>(`/designs/${input.designId}/sales-channel`, {
        salesChannelId: input.salesChannelId,
      });
      return res.data;
    },
    onSuccess: (data) => {
      qc.setQueryData(['design', data.id], data);
      void qc.invalidateQueries({ queryKey: ['designs'] });
      void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === 'catalog' });
      void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === 'quote' && q.queryKey[1] === data.id });
    },
  });
}

export function useDesignWipTimeline(days = 14) {
  return useQuery({
    queryKey: ['design-wip', days],
    queryFn: async () => {
      const res = await designApi.get<{ items: DesignWipItem[] }>('/designs/me/wip', {
        params: { days },
      });
      return res.data.items;
    },
    staleTime: 20_000,
    refetchInterval: 60_000,
  });
}

export function useDesign(id: string | null) {
  return useQuery({
    queryKey: ['design', id],
    enabled: !!id,
    staleTime: 0,
    queryFn: async () => {
      const res = await designApi.get<DesignDetail>(`/designs/${id}`);
      return res.data;
    },
  });
}

export function useCreateDesign() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      name: string;
      projectId?: string;
      projectName?: string;
      state?: DesignState;
    }) => {
      const res = await designApi.post<DesignDetail>('/designs', input);
      return res.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['designs'] }),
  });
}

export function useUpdateDesign() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      id: string;
      state: DesignState;
      name?: string;
      expectedRevision?: number;
      message?: string;
      versionLabel?: string;
    }) => {
      const headers: Record<string, string> = {};
      if (input.expectedRevision !== undefined) {
        headers['If-Match'] = `W/"${input.expectedRevision}"`;
      }
      const res = await designApi.put<DesignDetail>(
        `/designs/${input.id}`,
        {
          name: input.name,
          state: input.state,
          ...(input.message !== undefined ? { message: input.message } : {}),
          ...(input.versionLabel !== undefined ? { versionLabel: input.versionLabel } : {}),
        },
        { headers }
      );
      return res.data;
    },
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ['designs'] });
      qc.invalidateQueries({ queryKey: ['design-versions', data.id] });
      qc.removeQueries({ queryKey: ['design-version-diff', data.id] });
      qc.setQueryData(['design', data.id], data);
    },
  });
}

export function useDeleteDesign() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await designApi.delete(`/designs/${id}`);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['designs'] }),
  });
}

export function useDesignVersions(id: string | null) {
  return useQuery({
    queryKey: ['design-versions', id],
    enabled: !!id,
    queryFn: async () => {
      const res = await designApi.get<{
        items: {
          id: string;
          revision: number;
          authorId: string;
          createdAt: string;
          versionLabel?: string;
          message?: string;
        }[];
      }>(`/designs/${id}/versions`);
      return res.data.items;
    },
    staleTime: 5_000,
  });
}

export function useDesignVersionDiff(designId: string | null, versionA: string | null, versionB: string | null) {
  return useQuery({
    queryKey: ['design-version-diff', designId, versionA, versionB],
    enabled: Boolean(designId && versionA && versionB),
    queryFn: async () => {
      const res = await designApi.get<DesignVersionDiffResponse>(
        `/designs/${designId}/versions/${versionA}/diff/${versionB}`
      );
      return res.data;
    },
    staleTime: 0,
  });
}

export function useRestoreDesignVersion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { designId: string; versionId: string }) => {
      const res = await designApi.post<DesignDetail>(
        `/designs/${input.designId}/restore/${input.versionId}`
      );
      return res.data;
    },
    onSuccess: (data) => {
      qc.setQueryData(['design', data.id], data);
      qc.invalidateQueries({ queryKey: ['design-versions', data.id] });
      qc.removeQueries({ queryKey: ['design-version-diff', data.id] });
    },
  });
}

/** BI-P1 — create / link production WO and emit `design.handoff` notifications. */
export function useSendDesignToProduction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { designId: string; mode?: 'shared' | 'cloned' }) => {
      const res = await designApi.post<{
        created: boolean;
        refreshed: boolean;
        productionDesignId: string;
      }>(`/designs/${input.designId}/send-to-production`, { mode: input.mode ?? 'shared' });
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['production-designs'] });
      void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === 'notifications' });
    },
  });
}
