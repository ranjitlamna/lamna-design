import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { designApi } from '../lib/api';

interface RoomBake {
  roomId: string;
  name: string;
  bakedViewUrl: string | null;
  bakedViewAt: string | null;
}

interface BakeJob {
  id: string;
  status: string;
  createdAt: string;
  error: string | null;
}

export function useBakeStatus(designId: string | null | undefined) {
  return useQuery({
    queryKey: ['bake-status', designId],
    enabled: !!designId,
    queryFn: async () => {
      const res = await designApi.get<{ rooms: RoomBake[]; inflight: BakeJob[] }>(
        `/designs/${designId}/bake/status`
      );
      return res.data;
    },
    refetchInterval: 10_000,
  });
}

export function useEnqueueBake(designId: string | null | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (roomId: string) => {
      const res = await designApi.post<{ jobId: string; status: string; roomId: string }>(
        `/designs/${designId}/bake/${roomId}`
      );
      return res.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['bake-status', designId] }),
  });
}

export function useEnqueueBakeAll(designId: string | null | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await designApi.post<{
        count: number;
        jobs: Array<{ id: string; status: string; roomId: string; createdAt: string }>;
      }>(`/designs/${designId}/bake/all`);
      return res.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['bake-status', designId] }),
  });
}
