import { summariseRuleApplication } from '@lamna/parametric';
import type { DesignState } from '@lamna/types';
import { buildProductionRowsFromState } from './production-cutlist.service.js';
export { collectModules } from './production-cutlist.service.js';

/**
 * Run mfg-rules against the design's current cutlist and return the rows
 * that were flagged for review along with per-rule hit counts. Shared by
 * work-order creation and designer → production handoff.
 */
export function evaluateRulesForDesign(state: DesignState) {
  const enriched = buildProductionRowsFromState(state);
  const flagged = enriched.filter((r) => r.reviewFlags && r.reviewFlags.length > 0);
  const publishBlocked = enriched.filter(
    (r) => r.publishBlockReasons && r.publishBlockReasons.length > 0
  );
  return {
    rowCount: enriched.length,
    enriched,
    flagged,
    publishBlocked,
    coverage: summariseRuleApplication(enriched),
  };
}
