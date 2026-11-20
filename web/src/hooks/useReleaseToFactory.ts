import { useMutation, useQueryClient } from '@tanstack/react-query';
import { designApi } from '../lib/api';

export interface ReleaseToFactoryResponse {
  workOrderId: string;
  factoryJobId: string;
  lamnaPlusProjectId: string;
  pinnedDesignRevision: number;
  idempotent: boolean;
  labelCount: number;
  cutlistHash?: string;
  nestUtilizationPct?: number | null;
  push: {
    pushed: boolean;
    rowCount: number;
    panelCount: number;
    modulePushCount: number;
    unmappedMaterials: string[];
  };
}

export function useReleaseToFactory(designId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: { dryRun?: boolean; notes?: string; workscopeId?: string } = {}) => {
      const res = await designApi.post<ReleaseToFactoryResponse>(
        `/designs/${designId}/release-to-factory`,
        body
      );
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['work-orders'] });
    },
  });
}
