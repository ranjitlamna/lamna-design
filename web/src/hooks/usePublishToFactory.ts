import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useDesignStore } from '../stores/design.store';
import { useSendDesignToProduction } from './useDesigns';
import { useReleaseToFactory, type ReleaseToFactoryResponse } from './useReleaseToFactory';

export interface PublishToFactoryResult {
  handoff: { created: boolean; refreshed: boolean; productionDesignId: string };
  release: ReleaseToFactoryResponse | null;
  releaseSkipped: boolean;
  releaseError?: string;
}

/**
 * Unified factory handoff (audit P0 #2): pins a ProductionDesign snapshot, then
 * pushes cutlist + labels + layout to LamnaPlus when the design is linked.
 */
export function usePublishToFactory(designId: string) {
  const qc = useQueryClient();
  const sendHandoff = useSendDesignToProduction();
  const release = useReleaseToFactory(designId);

  return useMutation({
    mutationFn: async (input: {
      mode?: 'shared' | 'cloned';
      /** Skip Plus push (handoff pin only). */
      handoffOnly?: boolean;
    } = {}): Promise<PublishToFactoryResult> => {
      const handoff = await sendHandoff.mutateAsync({
        designId,
        mode: input.mode ?? 'shared',
      });

      if (input.handoffOnly) {
        return {
          handoff: { ...handoff, refreshed: !handoff.created },
          release: null,
          releaseSkipped: true,
        };
      }

      try {
        const workscopeId = useDesignStore.getState().state.activeWorkscopeId;
        const rel = await release.mutateAsync({ dryRun: false, workscopeId });
        return {
          handoff: { ...handoff, refreshed: !handoff.created },
          release: rel,
          releaseSkipped: false,
        };
      } catch (err) {
        const msg =
          (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error
            ?.message ?? (err instanceof Error ? err.message : 'Release to factory failed');
        return {
          handoff: { ...handoff, refreshed: !handoff.created },
          release: null,
          releaseSkipped: false,
          releaseError: typeof msg === 'string' ? msg : 'Release to factory failed',
        };
      }
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['production-designs'] });
      void qc.invalidateQueries({ queryKey: ['work-orders'] });
      void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === 'notifications' });
    },
  });
}
