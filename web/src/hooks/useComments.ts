import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { designApi } from '../lib/api';
import type { Comment } from '@lamna/types';

export function useComments(designId: string | null | undefined) {
  return useQuery({
    queryKey: ['comments', designId],
    enabled: !!designId,
    staleTime: 10_000,
    queryFn: async () => {
      const res = await designApi.get<{ items: Comment[] }>('/comments', {
        params: { designId },
      });
      return res.data.items;
    },
  });
}

export function useCreateComment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      designId: string;
      body: string;
      anchorRoomId?: string;
      anchorX?: number;
      anchorY?: number;
      anchorModuleId?: string;
      sceneId?: string;
      cameraJson?: string;
      threadId?: string;
      anchorCutlistPanel?: string;
      anchorWorkOrderId?: string;
    }) => {
      const res = await designApi.post<Comment>('/comments', input);
      return res.data;
    },
    onSuccess: (created) =>
      qc.invalidateQueries({ queryKey: ['comments', created.designId] }),
  });
}

export function usePatchComment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      id: string;
      designId: string;
      body?: string;
      resolved?: boolean;
    }) => {
      const res = await designApi.patch<Comment>(`/comments/${input.id}`, {
        body: input.body,
        resolved: input.resolved,
      });
      return res.data;
    },
    onSuccess: (updated) =>
      qc.invalidateQueries({ queryKey: ['comments', updated.designId] }),
  });
}

export function useDeleteComment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; designId: string }) => {
      await designApi.delete(`/comments/${input.id}`);
      return input;
    },
    onSuccess: ({ designId }) =>
      qc.invalidateQueries({ queryKey: ['comments', designId] }),
  });
}
