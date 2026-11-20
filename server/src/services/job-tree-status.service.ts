/** Per-node status chips for the CV-style job tree (B2.1). */
export type JobNodeStatus = 'draft' | 'quoted' | 'pushed' | 'nested' | 'cut' | 'assembled';

export function resolveWorkOrderJobStatus(
  workOrderState: string | null | undefined,
  cutRatio: number
): JobNodeStatus {
  const state = workOrderState ?? 'draft';
  if (state === 'shipped' || state === 'dispatch' || state === 'qc' || state === 'assembly') return 'assembled';
  if (state === 'edging' || state === 'drilling') return 'cut';
  if (cutRatio >= 1) return 'cut';
  if (cutRatio > 0) return 'cut';
  if (state === 'cutting' || state === 'draft') return 'pushed';
  return 'draft';
}

export function resolveModuleJobStatus(opts: {
  hasQuote?: boolean;
  workOrderState?: string | null;
  cutRatio?: number;
  cutlistPushed?: boolean;
}): JobNodeStatus {
  if (opts.workOrderState) {
    return resolveWorkOrderJobStatus(opts.workOrderState, opts.cutRatio ?? 0);
  }
  if (opts.cutlistPushed) return 'pushed';
  if (opts.hasQuote) return 'quoted';
  return 'draft';
}

export function panelCutRatio(cutCount: number, totalPanels: number): number {
  if (totalPanels <= 0) return 0;
  return Math.min(1, cutCount / totalPanels);
}
