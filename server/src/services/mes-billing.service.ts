/**
 * WS-P2-20 — MES usage metering shim (kept for backward compatibility).
 *
 * The real implementation now lives in {@link mes-usage.service.ts}; this
 * thin wrapper exists so older callers (`recordMesUsagePlaceholder`)
 * forward into the persisted ledger + `mes.usage.recorded` webhook
 * without needing to change their import paths.
 */
import { recordMesUsage } from './mes-usage.service.js';

export function recordMesUsagePlaceholder(input: {
  orgId: string;
  workOrderId: string;
  units: number;
}): void {
  void recordMesUsage({
    orgId: input.orgId,
    kind: 'panel.cut',
    subjectId: input.workOrderId,
    quantity: input.units,
  });
}
