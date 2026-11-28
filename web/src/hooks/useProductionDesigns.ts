import { useMutation, useQuery, useQueryClient, type UseQueryOptions } from '@tanstack/react-query';
import { designApi } from '../lib/api';

export interface ProductionDesignWorkOrderItem {
  id: string;
  state: string;
  notes: string | null;
  scopeId: string | null;
  scopeName: string | null;
}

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
  workOrders?: ProductionDesignWorkOrderItem[];
  cutlistHash?: string | null;
  nestUtilizationPct?: number | null;
  createdAt: string;
  verifiedAt: string | null;
}

export function productionDesignLinksWorkOrder(
  pd: Pick<ProductionDesignRow, 'workOrderId' | 'workOrders'>,
  workOrderId: string | null
): boolean {
  if (!workOrderId) return false;
  if (pd.workOrderId === workOrderId) return true;
  return Boolean(pd.workOrders?.some((w) => w.id === workOrderId));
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
    mutationFn: async (input: { id: string; force?: boolean; workOrderId?: string; expectedRevision: number }) => {
      const res = await designApi.post<{
        workOrder: { id: string; designId: string; state: string; pinnedDesignRevision: number | null };
        coverage: Record<string, number>;
        flaggedCount: number;
        publishBlockedCount: number;
        productionDesignId: string;
        republished?: boolean;
      }>(`/production-designs/${input.id}/verify-publish`, {
        force: input.force,
        workOrderId: input.workOrderId,
        expectedRevision: input.expectedRevision,
      });
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['production-designs'] });
      void qc.invalidateQueries({ queryKey: ['work-orders'] });
      void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === 'notifications' });
    },
  });
}
