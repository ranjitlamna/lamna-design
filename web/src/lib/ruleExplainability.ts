import type { EnrichedCutlistRow } from '@lamna/parametric';

/** First applied rule id for a blocked cutlist row (rev 10 P3). */
export function pickRuleIdForBlockedRow(row: EnrichedCutlistRow): string | null {
  return row.appliedRules?.[0] ?? null;
}

export function formatBlockedReasons(row: EnrichedCutlistRow): string {
  return (row.publishBlockReasons ?? []).join(' · ') || 'Manufacturing rule blocked publish';
}
