import { useMutation, useQuery, useQueryClient, type UseQueryOptions } from '@tanstack/react-query';
import { designApi } from '../lib/api';

export interface ProductionDesignRow {
  id: string;
  designId: string;
  designName: string;
  mode: string;
  status: string;
  pinnedRevision: number;
  liveRevision: number | null;
  drift: boolean;
  workOrderId: string | null;
  workOrderState: string | null;
  createdAt: string;
  verifiedAt: string | null;
}

export function useProductionDesigns(
  status?: 'pending' | 'verified',
  opts?: Pick<UseQueryOptions<ProductionDesignRow[]>, 'enabled'>
) {
  return useQuery({
    queryKey: ['production-designs', status ?? 'all'],
    queryFn: async () => {
      const res = await designApi.get<{ items: ProductionDesignRow[] }>('/production-designs', {
        params: status ? { status } : {},
      });
      return res.data.items;
    },
    enabled: opts?.enabled ?? true,
  });
}

export function useVerifyPublishProductionDesign() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; force?: boolean }) => {
      const res = await designApi.post<{
        workOrder: { id: string; designId: string; state: string; pinnedDesignRevision: number | null };
        coverage: Record<string, number>;
        flaggedCount: number;
        publishBlockedCount: number;
        productionDesignId: string;
      }>(`/production-designs/${input.id}/verify-publish`, { force: input.force });
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['production-designs'] });
      void qc.invalidateQueries({ queryKey: ['work-orders'] });
      void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === 'notifications' });
    },
  });
}
