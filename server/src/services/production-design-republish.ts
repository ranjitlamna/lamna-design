/** Pure gate for BI-INF-P1 — republish to an existing WO vs create a new one. */
export function shouldRepublishExistingWo(
  pd: { workOrderId: string | null; scopedWorkOrderIds?: string[] },
  opts?: { workOrderId?: string }
): boolean {
  if (!opts?.workOrderId) return false;
  if (pd.workOrderId === opts.workOrderId) return true;
  return Boolean(pd.scopedWorkOrderIds?.includes(opts.workOrderId));
}
