import { useMutation, useQueryClient } from '@tanstack/react-query';
import { factoryFailure } from '@lamna/parametric';
import { useSavedDesignSnapshot } from './useSavedDesignSnapshot';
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
  const captureSnapshot = useSavedDesignSnapshot();

  return useMutation({
    mutationFn: async (input: {
      mode?: 'shared' | 'cloned';
      /** Skip Plus push (handoff pin only). */
      handoffOnly?: boolean;
      reapproveManufacturing?: boolean;
    } = {}): Promise<PublishToFactoryResult> => {
      const { designRevision, state } = await captureSnapshot(designId);
      const handoff = await sendHandoff.mutateAsync({
        designId,
        designRevision,
        mode: input.mode ?? 'shared',
      });

      if (input.handoffOnly) {
        return {
          handoff: { ...handoff, refreshed: !handoff.created },
          release: null,
          releaseSkipped: true,
        };
      }

      let drawingIssueId: string | undefined;
      try {
        const { archiveFactoryDrawings } = await import('../lib/issuedDrawingPdf');
        drawingIssueId = await archiveFactoryDrawings(designId, designRevision, handoff.productionDesignId);
        const rel = await release.mutateAsync({
          dryRun: false,
          workscopeId: state.activeWorkscopeId,
          productionDesignId: handoff.productionDesignId,
          designRevision,
          drawingIssueId,
          reapproveManufacturing: input.reapproveManufacturing,
        });
        return {
          handoff: { ...handoff, refreshed: !handoff.created },
          release: rel,
          releaseSkipped: false,
        };
      } catch (err) {
        const msg =
          (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error
            ?.message ?? (err instanceof Error ? err.message : 'Release to factory failed');
        const text = typeof msg === 'string' ? msg : 'Release to factory failed';
        if (
          !input.reapproveManufacturing &&
          text.includes('Reapproval required') &&
          drawingIssueId &&
          typeof window !== 'undefined' &&
          window.confirm(text)
        ) {
          const rel = await release.mutateAsync({
            dryRun: false,
            workscopeId: state.activeWorkscopeId,
            productionDesignId: handoff.productionDesignId,
            designRevision,
            drawingIssueId,
            reapproveManufacturing: true,
          });
          return {
            handoff: { ...handoff, refreshed: !handoff.created },
            release: rel,
            releaseSkipped: false,
          };
        }
        const releaseError = text.includes('not an accepted factory issue')
          ? text
          : factoryFailure({
              stage: 'Factory release',
              room: 'project',
              unit: designId,
              part: 'issue',
              supplier: 'LamnaPlus',
              revision: designRevision,
              action: text,
            });
        return {
          handoff: { ...handoff, refreshed: !handoff.created },
          release: null,
          releaseSkipped: false,
          releaseError,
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
