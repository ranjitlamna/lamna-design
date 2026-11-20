/**
 * Manufacturing Rules engine.
 *
 * Mirrors Infurnia's "Design Intelligence" rule system: every cutlist row
 * (panel) is matched against an ordered list of `MfgRule`s. Each rule has a
 * boolean predicate (AND/OR/NOT tree of atomic field tests) and an effect
 * (premill, edge-band override, connector SKU, hardware SKU, review flag,
 * CNC tag). Effects accumulate in declaration order so later rules can
 * override earlier ones — encoding priority by reordering, no separate
 * priority field.
 *
 * This module is **pure**. Callers wire the result into their cutlist /
 * CNC pipeline. No store, no IO.
 */

import type {
  CutlistRow,
  Module,
  MfgEffect,
  MfgPredicate,
  MfgPredicateAtom,
  MfgRule,
  PanelType,
} from '@lamna/types';

/**
 * Context the predicate evaluator sees for a single panel row. Sourced from
 * the originating module + the row itself + a small set of caller-supplied
 * tags (e.g. material→tag map).
 */
export interface MfgRuleContext {
  /** Coarse component class. Today we map module.type 1:1 but callers may
   * override to mark e.g. corner units, vanities, or tall units. */
  componentType: 'cabinet' | 'wardrobe' | 'tv-unit' | 'vanity' | 'open' | 'custom';
  /** Sub-unit role of this row (panel role + carcass-vs-back grouping). */
  subUnit:
    | 'carcass'
    | 'carcass-ex-back'
    | 'back'
    | 'shelf'
    | 'drawer-front'
    | 'door-front'
    | 'other';
  /** Tags inferred from the row's material — caller-supplied (e.g. "BWR Ply"). */
  materialTags: string[];
  width: number;
  height: number;
  depth: number;
  thickness: number;
  shelves: number;
  drawers: number;
  edgeFront: string;
  edgeBack: string;
  edgeLeft: string;
  edgeRight: string;
  /** From {@link Module.placementWarnings} (T-W7a). */
  placementWarnings: string[];
}

const PANEL_SUBUNIT: Record<PanelType, MfgRuleContext['subUnit']> = {
  left: 'carcass-ex-back',
  right: 'carcass-ex-back',
  top: 'carcass-ex-back',
  bottom: 'carcass-ex-back',
  back: 'back',
  shelf: 'shelf',
  shelf_fixed: 'shelf',
  shelf_adjustable: 'shelf',
  drawer_front: 'drawer-front',
  drawer_bottom: 'other',
  drawer_side: 'other',
  drawer_back: 'other',
  shutter: 'door-front',
  facia: 'door-front',
  other: 'other',
};

/** Map `Module.type` (geometric) → `componentType` (manufacturing class). */
function classifyModule(mod: Module | undefined): MfgRuleContext['componentType'] {
  if (!mod) return 'cabinet';
  switch (mod.type) {
    case 'base':
    case 'wall':
    case 'corner':
      return 'cabinet';
    case 'open':
      return 'open';
    case 'custom':
      return 'custom';
    default:
      return 'cabinet';
  }
}

/** Build a `MfgRuleContext` from one cutlist row + its originating module. */
export function contextFor(
  row: CutlistRow,
  mod: Module | undefined,
  options: { panelType?: PanelType; materialTags?: (mat: string) => string[] } = {}
): MfgRuleContext {
  const panelType = options.panelType ?? guessPanelType(row.panel);
  return {
    componentType: classifyModule(mod),
    subUnit: PANEL_SUBUNIT[panelType] ?? 'other',
    materialTags: options.materialTags?.(row.material) ?? [],
    width: row.width,
    height: row.length,
    depth: mod?.depth ?? row.width,
    thickness: row.thick,
    shelves: mod?.shelves ?? 0,
    drawers: mod?.drawers ?? 0,
    edgeFront: row.f,
    edgeBack: row.b,
    edgeLeft: row.l,
    edgeRight: row.r,
    placementWarnings: mod?.placementWarnings ?? [],
  };
}

function guessPanelType(label: string): PanelType {
  const l = label.toLowerCase();
  if (l.startsWith('left')) return 'left';
  if (l.startsWith('right')) return 'right';
  if (l.startsWith('top')) return 'top';
  if (l.startsWith('bottom')) return 'bottom';
  if (l.startsWith('back')) return 'back';
  if (l.includes('adjustable') && l.includes('shelf')) return 'shelf_adjustable';
  if (l.includes('fixed') && l.includes('shelf')) return 'shelf_fixed';
  if (l.startsWith('shelf')) return 'shelf';
  if (l.includes('shutter')) return 'shutter';
  if (l.includes('facia') || l.includes('fascia')) return 'facia';
  if (l.includes('drawer') && l.includes('bottom')) return 'drawer_bottom';
  if (l.includes('drawer') && (l.includes('side') || l.includes('sides'))) return 'drawer_side';
  if (l.includes('drawer') && l.includes('back')) return 'drawer_back';
  if (l.startsWith('drawer')) return 'drawer_front';
  return 'other';
}

// ---------------------------------------------------------------------------
// Predicate evaluator
// ---------------------------------------------------------------------------

function readField(ctx: MfgRuleContext, field: MfgPredicateAtom['field']): unknown {
  if (field === 'always') return true;
  if (field === 'materialTag') return ctx.materialTags;
  if (field === 'placementWarnings') return ctx.placementWarnings;
  return ctx[field as keyof MfgRuleContext];
}

function applyOp(actual: unknown, op: MfgPredicateAtom['op'], expected: unknown): boolean {
  switch (op) {
    case 'truthy':
      return Boolean(actual);
    case 'eq':
      return actual === expected;
    case 'neq':
      return actual !== expected;
    case 'gt':
      return typeof actual === 'number' && typeof expected === 'number' && actual > expected;
    case 'gte':
      return typeof actual === 'number' && typeof expected === 'number' && actual >= expected;
    case 'lt':
      return typeof actual === 'number' && typeof expected === 'number' && actual < expected;
    case 'lte':
      return typeof actual === 'number' && typeof expected === 'number' && actual <= expected;
    case 'in':
      if (!Array.isArray(expected)) return false;
      // `actual` may itself be an array (e.g. materialTags) — match if any overlap.
      if (Array.isArray(actual)) {
        return actual.some((v) => (expected as unknown[]).includes(v));
      }
      return (expected as unknown[]).includes(actual);
    case 'contains':
      if (Array.isArray(actual)) return actual.includes(expected);
      if (typeof actual === 'string' && typeof expected === 'string') return actual.includes(expected);
      return false;
    default:
      return false;
  }
}

export function evaluatePredicate(pred: MfgPredicate, ctx: MfgRuleContext): boolean {
  if ('all' in pred) return pred.all.every((p) => evaluatePredicate(p, ctx));
  if ('any' in pred) return pred.any.some((p) => evaluatePredicate(p, ctx));
  if ('not' in pred) return !evaluatePredicate(pred.not, ctx);
  return applyOp(readField(ctx, pred.field), pred.op, pred.value);
}

// ---------------------------------------------------------------------------
// Effect applier
// ---------------------------------------------------------------------------

/**
 * A cutlist row enriched with manufacturing-rule outcomes. Original row
 * fields are preserved; effects layer on top in distinct buckets so the
 * downstream printer / nester / CNC postproc can read them without parsing
 * the row label.
 */
export interface EnrichedCutlistRow extends CutlistRow {
  premillMm?: number;
  connectorSku?: string;
  hardwareSku?: string;
  reviewFlags?: string[];
  /** Reasons from `MfgEffect.blockPublish` — blocks WO creation (no force bypass). */
  publishBlockReasons?: string[];
  cncTags?: string[];
  /** Trace of the rules that fired, for the production-design audit panel. */
  appliedRules?: string[];
}

function mergeEdgeOverride(row: EnrichedCutlistRow, eb: NonNullable<MfgEffect['edgeBand']>): void {
  for (const e of eb.edges) {
    switch (e) {
      case 'front':
        row.f = eb.notation;
        break;
      case 'back':
        row.b = eb.notation;
        break;
      case 'left':
        row.l = eb.notation;
        break;
      case 'right':
        row.r = eb.notation;
        break;
    }
  }
}

function applyEffectInPlace(row: EnrichedCutlistRow, effect: MfgEffect, ruleId: string): void {
  if (effect.premillMm !== undefined) row.premillMm = effect.premillMm;
  if (effect.edgeBand) mergeEdgeOverride(row, effect.edgeBand);
  if (effect.connectorSku) row.connectorSku = effect.connectorSku;
  if (effect.hardwareSku) row.hardwareSku = effect.hardwareSku;
  if (effect.flagReview) {
    row.reviewFlags = row.reviewFlags ?? [];
    row.reviewFlags.push(effect.flagReview);
  }
  if (effect.blockPublish) {
    row.publishBlockReasons = row.publishBlockReasons ?? [];
    row.publishBlockReasons.push(effect.blockPublish);
  }
  if (effect.cncTag) {
    row.cncTags = row.cncTags ?? [];
    row.cncTags.push(effect.cncTag);
  }
  row.appliedRules = row.appliedRules ?? [];
  row.appliedRules.push(ruleId);
}

/**
 * Apply an ordered list of rules to a list of cutlist rows. Returns a new
 * array of enriched rows; the originals are not mutated. `moduleResolver`
 * lets callers find the originating `Module` for each row (typically by
 * panel name + room walk). When omitted, all module-derived context fields
 * fall back to row data only.
 */
/** Demo "+ Shop width gate" used 500 mm — blocks every real carcass panel. */
export const LEGACY_SHOP_WIDTH_GATE_MM = 500;
/** Standard 8×4 sheet short side — panels rotate onto this. */
export const SHOP_SHEET_SHORT_MM = 1220;
const SHOP_WIDTH_GATE_NAME = 'Shop width gate';
const SHOP_WIDTH_GATE_MSG = 'Panel width exceeds shop limit — adjust or override rule';

/** Upgrade the leftover 500 mm demo gate to catalog sheet width. Other rules untouched. */
export function canonicalizeMfgRules(rules: MfgRule[]): MfgRule[] {
  return rules.map((rule) => {
    const when = rule.when;
    if (
      rule.name === SHOP_WIDTH_GATE_NAME &&
      'field' in when &&
      when.field === 'width' &&
      when.op === 'gt' &&
      when.value === LEGACY_SHOP_WIDTH_GATE_MM &&
      rule.then.blockPublish === SHOP_WIDTH_GATE_MSG
    ) {
      return { ...rule, when: { ...when, value: SHOP_SHEET_SHORT_MM } };
    }
    return rule;
  });
}

export function applyMfgRules(
  rows: CutlistRow[],
  rules: MfgRule[],
  options: {
    moduleResolver?: (row: CutlistRow, idx: number) => Module | undefined;
    materialTags?: (mat: string) => string[];
    panelTypeResolver?: (row: CutlistRow, idx: number) => PanelType | undefined;
  } = {}
): EnrichedCutlistRow[] {
  const enabled = canonicalizeMfgRules(rules).filter((r) => r.enabled !== false);
  return rows.map((row, idx) => {
    const enriched: EnrichedCutlistRow = { ...row };
    const mod = options.moduleResolver?.(row, idx);
    const ctx = contextFor(row, mod, {
      panelType: options.panelTypeResolver?.(row, idx),
      materialTags: options.materialTags,
    });
    for (const rule of enabled) {
      if (evaluatePredicate(rule.when, ctx)) {
        applyEffectInPlace(enriched, rule.then, rule.id);
      }
    }
    return enriched;
  });
}

/**
 * Convenience: count how many rows each rule touched. Useful for the
 * production-designer "coverage" view.
 */
export function summariseRuleApplication(rows: EnrichedCutlistRow[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rows) {
    if (!r.appliedRules) continue;
    for (const id of r.appliedRules) out[id] = (out[id] ?? 0) + 1;
  }
  return out;
}
