import { applyMfgRules, generateCutlistFromState, summariseRuleApplication } from '@lamna/parametric';
import type { CutlistRow, DesignState, Module } from '@lamna/types';
import { applyMfgRuleScripts } from './mfg-script-eval.service.js';

export function collectModules(state: DesignState): Module[] {
  const out: Module[] = [];
  for (const r of state.rooms ?? []) for (const m of r.modules ?? []) out.push(m);
  for (const f of state.floors ?? []) {
    for (const r of f.rooms ?? []) for (const m of r.modules ?? []) out.push(m);
  }
  return out;
}

function moduleForRow(modules: Module[], row: CutlistRow): Module | undefined {
  return modules.find((m) => row.panel.includes(m.id.slice(0, 8)));
}

/**
 * Run mfg-rules against the design's current cutlist and return the rows
 * that were flagged for review along with per-rule hit counts. Shared by
 * work-order creation and designer → production handoff.
 */
export function evaluateRulesForDesign(state: DesignState) {
  const modules = collectModules(state);
  const rows = generateCutlistFromState(state);
  const ruleOpts = {
    moduleResolver: (row: CutlistRow) => moduleForRow(modules, row),
  };
  const enriched = applyMfgRuleScripts(
    applyMfgRules(rows, state.mfgRules ?? [], ruleOpts),
    state.mfgRules ?? [],
    ruleOpts
  );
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
