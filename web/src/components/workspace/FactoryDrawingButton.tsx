import { useState } from 'react';
import { toast } from 'sonner';
import { parseArtifactArray, readIssueEnvelope } from '@lamna/parametric';
import type { WorkOrder } from '../../hooks/useWorkOrders';
import { formatUserFacingError } from '../../lib/apiErrors';

export function FactoryDrawingButton({ order }: { order: WorkOrder }) {
  const [busy, setBusy] = useState(false);
  if (order.pinnedDesignRevision == null) return null;
  const issue = readIssueEnvelope(parseArtifactArray(order.artifacts));
  async function download() {
    setBusy(true);
    try {
      const { downloadFactoryDrawings } = await import('../../lib/issuedDrawingPdf');
      await downloadFactoryDrawings(order.id, order.designId, issue?.drawingIssueId);
    } catch (error) {
      toast.error(formatUserFacingError(error, 'Could not download factory drawings'));
    } finally {
      setBusy(false);
    }
  }
  return <button type="button" disabled={busy} onClick={download} data-testid="order-drawing-set"
    className="rounded-md border px-3 py-2 text-sm">
    {busy ? 'Preparing drawings…' : issue?.drawingIssueId ? 'Download archived drawings' : 'Generate drawings'} · r{issue?.revision ?? order.pinnedDesignRevision}
  </button>;
}
