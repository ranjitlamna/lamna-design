import { applyMfgRules, generateCutlist, summariseRuleApplication } from '@lamna/parametric';
import type { DesignState, Module } from '@lamna/types';

export function collectModules(state: DesignState): Module[] {
  const out: Module[] = [];
  for (const r of state.rooms ?? []) for (const m of r.modules ?? []) out.push(m);
  for (const f of state.floors ?? []) {
    for (const r of f.rooms ?? []) for (const m of r.modules ?? []) out.push(m);
  }
  return out;
}

/**
 * Run mfg-rules against the design's current cutlist and return the rows
 * that were flagged for review along with per-rule hit counts. Shared by
 * work-order creation and designer → production handoff.
 */
export function evaluateRulesForDesign(state: DesignState) {
  const modules = collectModules(state);
  const rows = generateCutlist(modules);
  const enriched = applyMfgRules(rows, state.mfgRules ?? []);
  const flagged = enriched.filter((r) => r.reviewFlags && r.reviewFlags.length > 0);
  const publishBlocked = enriched.filter(
    (r) => r.publishBlockReasons && r.publishBlockReasons.length > 0
  );
  return {
    rowCount: rows.length,
    enriched,
    flagged,
    publishBlocked,
    coverage: summariseRuleApplication(enriched),
  };
}
