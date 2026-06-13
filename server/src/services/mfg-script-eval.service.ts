/**
 * Sandboxed JavaScript hooks for manufacturing rules (Phase 2.3).
 *
 * Scripts run **server-side only** after declarative `then` effects apply.
 * Each script receives a frozen {@link MfgRuleContext} and must return a
 * plain partial effect patch (or undefined/null for no-op).
 */
import vm from 'node:vm';
import {
  applyMfgRules,
  contextFor,
  evaluatePredicate,
  type EnrichedCutlistRow,
  type MfgRuleContext,
} from '@lamna/parametric';
import type { CutlistRow, MfgEffect, MfgRule, Module, PanelType } from '@lamna/types';

const SCRIPT_TIMEOUT_MS = 50;
const MAX_SCRIPT_LENGTH = 4000;

const ALLOWED_EFFECT_KEYS = new Set([
  'premillMm',
  'connectorSku',
  'hardwareSku',
  'flagReview',
  'blockPublish',
  'cncTag',
]);

function mergeEffectInPlace(row: EnrichedCutlistRow, patch: Partial<MfgEffect>, ruleId: string): void {
  if (patch.premillMm !== undefined) row.premillMm = patch.premillMm;
  if (patch.connectorSku) row.connectorSku = patch.connectorSku;
  if (patch.hardwareSku) row.hardwareSku = patch.hardwareSku;
  if (patch.flagReview) {
    row.reviewFlags = row.reviewFlags ?? [];
    row.reviewFlags.push(patch.flagReview);
  }
  if (patch.blockPublish) {
    row.publishBlockReasons = row.publishBlockReasons ?? [];
    row.publishBlockReasons.push(patch.blockPublish);
  }
  if (patch.cncTag) {
    row.cncTags = row.cncTags ?? [];
    row.cncTags.push(patch.cncTag);
  }
  row.appliedRules = row.appliedRules ?? [];
  if (!row.appliedRules.includes(`${ruleId}:script`)) {
    row.appliedRules.push(`${ruleId}:script`);
  }
}

function sanitizePatch(raw: unknown): Partial<MfgEffect> | null {
  if (!raw || typeof raw !== 'object') return null;
  const out: Partial<MfgEffect> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!ALLOWED_EFFECT_KEYS.has(k)) continue;
    if (k === 'premillMm' && typeof v === 'number' && v >= 0 && v <= 50) {
      out.premillMm = v;
    } else if (typeof v === 'string' && v.length <= 200) {
      (out as Record<string, unknown>)[k] = v;
    }
  }
  return Object.keys(out).length ? out : null;
}

/** Run one rule script in an isolated context. Returns null on failure/timeout. */
export function runMfgRuleScript(
  script: string,
  ctx: MfgRuleContext
): Partial<MfgEffect> | null {
  const src = script.trim();
  if (!src || src.length > MAX_SCRIPT_LENGTH) return null;
  const wrapped = `(function(ctx) { ${src} })(ctx);`;
  try {
    const sandbox = { ctx: structuredClone(ctx), Math };
    const result = vm.runInNewContext(wrapped, sandbox, {
      timeout: SCRIPT_TIMEOUT_MS,
      displayErrors: false,
    });
    return sanitizePatch(result);
  } catch {
    return null;
  }
}

/** Apply optional `rule.script` patches after declarative rules. */
export function applyMfgRuleScripts(
  rows: EnrichedCutlistRow[],
  rules: MfgRule[],
  options: {
    moduleResolver?: (row: CutlistRow, idx: number) => Module | undefined;
    materialTags?: (mat: string) => string[];
    panelTypeResolver?: (row: CutlistRow, idx: number) => PanelType | undefined;
  } = {}
): EnrichedCutlistRow[] {
  const scripted = rules.filter((r) => r.enabled !== false && r.script?.trim());
  if (!scripted.length) return rows;

  return rows.map((row, idx) => {
    const out: EnrichedCutlistRow = { ...row };
    const mod = options.moduleResolver?.(row, idx);
    const ctx = contextFor(row, mod, {
      panelType: options.panelTypeResolver?.(row, idx),
      materialTags: options.materialTags,
    });
    for (const rule of scripted) {
      if (!evaluatePredicate(rule.when, ctx)) continue;
      const patch = runMfgRuleScript(rule.script!, ctx);
      if (patch) mergeEffectInPlace(out, patch, rule.id);
    }
    return out;
  });
}

/** Re-export for tests — predicate path shared with parametric. */
export { applyMfgRules, contextFor, evaluatePredicate };
