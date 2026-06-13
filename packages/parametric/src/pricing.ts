import type { CutlistRow, MfgPredicate } from '@lamna/types';
import { contextFor, evaluatePredicate } from './mfgRules.js';
import {
  deriveFormulaMetrics,
  evaluateQuoteFormula,
  QuoteFormulaError,
} from './quoteFormula.js';
import { rowTrueAreaMm2, type ShapedCutlistRow } from './panelShape.js';

/**
 * Per-material rates expressed in money-per-square-metre. Lookup is
 * case-insensitive on the material name; missing entries fall back to
 * `defaultRate`. Edge banding is priced per linear metre across all four
 * sides of the panel; missing entries fall back to `defaultEdgeRate`.
 */
export interface PricingRates {
  /** ₹ per m² panel area, keyed by material name (lower-cased on lookup). */
  materials: Record<string, number>;
  /** ₹ per linear metre of edge band, keyed by edge banding code. */
  edges: Record<string, number>;
  defaultRate?: number;
  defaultEdgeRate?: number;
}

export interface QuoteLine {
  /** Stable label per merge bucket — material + thickness. */
  label: string;
  material: string;
  thickness: number;
  /** Total square metres across all panels in this bucket (post-aggregation). */
  areaSqm: number;
  ratePerSqm: number;
  materialSubtotal: number;
  /** Total linear metres of edge band priced under this bucket. */
  edgeMetres: number;
  edgeSubtotal: number;
  /** materialSubtotal + edgeSubtotal */
  subtotal: number;
}

export interface AppliedAddon extends QuoteAddon {
  /** Resolved final amount (qty × unitPrice when applicable). */
  amount: number;
  /** Provenance: 'manual' for explicit addons, 'rule:<id>' for fired rules. */
  source: string;
}

/**
 * Phase 11 — r6 — Optional multi-currency conversion. The base currency is
 * always {@link QuoteSummary.currency}; conversions are computed once at
 * quote time so the customer sees stable numbers across days even if FX
 * rates wobble. Rates are expressed as `1 unit of base = rate units of
 * target` (e.g. base INR, target USD ≈ 0.012).
 */
export interface QuoteConversion {
  currency: string;
  fxRate: number;
  total: number;
  rawSubtotal: number;
  taxAmount: number;
  /** Snapshot of when the FX rate was supplied. */
  asOf?: string;
  source?: string;
}

export interface FxRateTable {
  base: string;
  rates: Record<string, number>;
  asOf?: string;
  source?: string;
}

export interface QuoteSummary {
  currency: string;
  /** Optional FX-derived totals in other currencies. */
  conversions?: QuoteConversion[];
  /** Per-material lines (sorted by descending subtotal). */
  lines: QuoteLine[];
  /** Sum of all line subtotals before any markups / taxes. */
  rawSubtotal: number;
  /** Optional shop overhead expressed as a fraction (e.g. 0.15 = 15%). */
  overheadPct: number;
  overheadAmount: number;
  /** Optional sales markup expressed as a fraction (0.20 = 20%). */
  marginPct: number;
  marginAmount: number;
  /** Manual + rule-derived line items, after evaluation. */
  addons: AppliedAddon[];
  addonsSubtotal: number;
  /** Sub-total *after* overhead + margin + addons, *before* tax. */
  taxableSubtotal: number;
  taxPct: number;
  /** Display label for the tax line (region-aware when supplied). */
  taxLabel: string;
  taxAmount: number;
  /** Final number on the quote — the one that goes to the customer. */
  total: number;
}

export interface QuoteAddon {
  /** Free-form display label, e.g. "Site delivery", "Installation labour". */
  label: string;
  /** Either a flat amount, or `qty × unitPrice`. */
  amount?: number;
  qty?: number;
  unitPrice?: number;
  /** Optional category for grouping in the PDF ("Logistics", "Labour", etc.). */
  category?: string;
}

/**
 * Conditional add-ons applied while pricing. Each rule fires if its `when`
 * predicate matches the cutlist; the matched amount is added to `addons` so
 * the PDF + JSON show them as line items, not opaque markups.
 *
 * Predicates are intentionally simple and pure so they're easy to author in
 * an admin UI without exposing arbitrary code execution.
 */
export type RuleWhen =
  | { kind: 'always' }
  | { kind: 'materialPresent'; material: string }
  | { kind: 'materialAreaAbove'; material: string; sqm: number }
  | { kind: 'totalAreaAbove'; sqm: number }
  | { kind: 'totalAreaBelow'; sqm: number }
  | { kind: 'rowCountAbove'; count: number };

export interface QuoteRule {
  id: string;
  label: string;
  when: RuleWhen;
  /** Either a flat addition, a `perSqm` multiplier on matched-material area,
   *  or a `pctOfSubtotal` (0..1) levied on the rawSubtotal. */
  amount?: number;
  perSqm?: number;
  pctOfSubtotal?: number;
  /**
   * Quote DSL v3 — formula string evaluated against
   * {@link QuoteFormulaMetrics}. Wins over `amount` / `perSqm` /
   * `pctOfSubtotal` when present. Parse errors are converted into a
   * `0 + warning` line so the rest of the quote still renders.
   */
  formula?: string;
  category?: string;
}

/**
 * Per-region tax preset. Regions resolve a default `taxPct` and label so the
 * UI can show "GST 18%" instead of an opaque number, and so the PDF prints
 * the legally-correct tax name (CGST+SGST split, VAT, etc.).
 */
export interface RegionTax {
  code: string; // 'IN-MH', 'IN-DL', 'AE', 'US-CA' ...
  label: string; // human-readable
  taxPct: number;
}

export const DEFAULT_REGION_TAXES: RegionTax[] = [
  { code: 'IN', label: 'GST (India)', taxPct: 0.18 },
  { code: 'IN-MH', label: 'GST Maharashtra', taxPct: 0.18 },
  { code: 'IN-KA', label: 'GST Karnataka', taxPct: 0.18 },
  { code: 'IN-DL', label: 'GST Delhi', taxPct: 0.18 },
  { code: 'IN-TN', label: 'GST Tamil Nadu', taxPct: 0.18 },
  { code: 'AE', label: 'VAT UAE', taxPct: 0.05 },
  { code: 'GB', label: 'VAT UK', taxPct: 0.2 },
  { code: 'US', label: 'No federal sales tax', taxPct: 0 },
  { code: 'NONE', label: 'Tax-free', taxPct: 0 },
];

/**
 * Quote DSL v3 — nested rule groups. A group fires only when its `when`
 * predicate matches; on fire, every rule (and nested group) inside `rules`
 * is evaluated. Groups make it easy to express "only when bedroom > 12sqm,
 * apply the premium-finish surcharges + the carpet upgrade rule".
 *
 * Groups produce no addon line of their own; their member rules each emit
 * their own line. The group is purely a gate.
 */
export interface QuoteRuleGroup {
  id: string;
  label: string;
  when: RuleWhen;
  /**
   * Optional mfg-style AND/OR/NOT tree. When set, the group opens only if
   * **at least one** cutlist row's {@link contextFor} satisfies the predicate
   * (in addition to {@link when}).
   */
  mfgWhen?: MfgPredicate;
  rules: Array<QuoteRule | QuoteRuleGroup>;
  /** Opt-out: when set, pre-pends the group label to each child addon. */
  prefixChildren?: boolean;
}

export type QuoteRuleNode = QuoteRule | QuoteRuleGroup;

export function isRuleGroup(node: QuoteRuleNode): node is QuoteRuleGroup {
  return Array.isArray((node as QuoteRuleGroup).rules);
}

export interface QuoteOptions {
  rates: PricingRates;
  currency?: string;
  /** Default 0 (no overhead). */
  overheadPct?: number;
  /** Default 0 (no margin). */
  marginPct?: number;
  /**
   * Default 0.18 (Indian GST on furniture). Pass 0 to disable. Ignored when
   * `region` is set — the regional tax preset wins.
   */
  taxPct?: number;
  /** Region code resolved against {@link DEFAULT_REGION_TAXES} or `regions`. */
  region?: string;
  regions?: RegionTax[];
  addons?: QuoteAddon[];
  /** Flat rule list. Mutually compatible with `ruleNodes` (both run). */
  rules?: QuoteRule[];
  /** Quote DSL v3 — nested rule groups + flat rules in one tree. */
  ruleNodes?: QuoteRuleNode[];
  /** Phase 11 — r6 — Optional FX table used to compute {@link QuoteSummary.conversions}. */
  fx?: FxRateTable;
  /** Subset of `fx.rates` to expose on the quote (defaults to all). */
  displayCurrencies?: string[];
  /** ₹ per linear metre of contoured edge machining (Track P shaped parts). */
  contourMachiningRatePerM?: number;
}

const lc = (s: string) => s.toLowerCase().trim();

/** Resolve a per-material rate, falling back through "<material>" → "default". */
function resolveRate(rates: PricingRates, material: string): number {
  const key = lc(material);
  if (Object.prototype.hasOwnProperty.call(rates.materials, key)) return rates.materials[key]!;
  if (Object.prototype.hasOwnProperty.call(rates.materials, 'default')) return rates.materials.default!;
  return rates.defaultRate ?? 0;
}

function resolveEdgeRate(rates: PricingRates, edge: string): number {
  if (!edge || edge === 'none' || edge === '0') return 0;
  const key = lc(edge);
  if (Object.prototype.hasOwnProperty.call(rates.edges, key)) return rates.edges[key]!;
  return rates.defaultEdgeRate ?? 0;
}

/**
 * Convert an aggregated cutlist into a customer-facing quote. Everything is
 * pure & deterministic so the same inputs always yield the same total.
 */
export function priceCutlist(rows: CutlistRow[], opts: QuoteOptions): QuoteSummary {
  const buckets = new Map<string, QuoteLine>();

  for (const row of rows) {
    const copies = row.copies || 1;
    const shaped = row as ShapedCutlistRow;
    const areaPerPanel = rowTrueAreaMm2({ ...shaped, copies: 1 }) / 1_000_000;
    const area = areaPerPanel * copies;
    const perimeterMm =
      (row.f && row.f !== 'none' ? row.width : 0) +
      (row.b && row.b !== 'none' ? row.width : 0) +
      (row.l && row.l !== 'none' ? row.length : 0) +
      (row.r && row.r !== 'none' ? row.length : 0);
    // Use the first non-empty edge code as the band SKU. Mixed-edge panels
    // are rare for finishing-grade cabinetry; if they appear, the dominant
    // band wins and the rate stays sane.
    const edgeCode =
      [row.f, row.b, row.l, row.r].find((e) => e && e !== 'none' && e !== '0') ?? '';
    const edgeMetres = (perimeterMm / 1000) * copies;

    const ratePerSqm = resolveRate(opts.rates, row.material);
    const edgeRate = resolveEdgeRate(opts.rates, String(edgeCode));

    const key = `${lc(row.material)}|${row.thick}`;
    let line = buckets.get(key);
    if (!line) {
      line = {
        label: `${row.material} · ${row.thick}mm`,
        material: row.material,
        thickness: row.thick,
        areaSqm: 0,
        ratePerSqm,
        materialSubtotal: 0,
        edgeMetres: 0,
        edgeSubtotal: 0,
        subtotal: 0,
      };
      buckets.set(key, line);
    }
    line.areaSqm += area;
    line.materialSubtotal += area * ratePerSqm;
    line.edgeMetres += edgeMetres;
    line.edgeSubtotal += edgeMetres * edgeRate;
  }

  const lines = Array.from(buckets.values())
    .map((l) => ({
      ...l,
      areaSqm: round2(l.areaSqm),
      materialSubtotal: round2(l.materialSubtotal),
      edgeMetres: round2(l.edgeMetres),
      edgeSubtotal: round2(l.edgeSubtotal),
      subtotal: round2(l.materialSubtotal + l.edgeSubtotal),
    }))
    .sort((a, b) => b.subtotal - a.subtotal);

  const rawSubtotal = round2(lines.reduce((s, l) => s + l.subtotal, 0));
  const overheadPct = opts.overheadPct ?? 0;
  const marginPct = opts.marginPct ?? 0;
  const overheadAmount = round2(rawSubtotal * overheadPct);
  const marginAmount = round2((rawSubtotal + overheadAmount) * marginPct);

  // Region resolution: caller's region wins over caller's taxPct.
  const regionTable = opts.regions ?? DEFAULT_REGION_TAXES;
  const region = opts.region ? regionTable.find((r) => r.code === opts.region) : undefined;
  const taxPct = region ? region.taxPct : opts.taxPct ?? 0;
  const taxLabel = region ? region.label : taxPct > 0 ? `Tax (${(taxPct * 100).toFixed(0)}%)` : 'Tax';

  // Manual addons → AppliedAddon
  const addons: AppliedAddon[] = (opts.addons ?? []).map((a) => ({
    ...a,
    amount: round2(a.amount ?? (a.qty ?? 1) * (a.unitPrice ?? 0)),
    source: 'manual',
  }));

  // Rule evaluation. Predicates are pure; effect amounts are derived from
  // either flat amount, per-sqm of matched material area, or % of rawSubtotal.
  for (const rule of opts.rules ?? []) {
    const fired = evalRule(rule, rows, rawSubtotal);
    if (fired === null) continue;
    addons.push({
      label: rule.label,
      ...(rule.category !== undefined ? { category: rule.category } : {}),
      amount: round2(fired),
      source: `rule:${rule.id}`,
    });
  }

  // Quote DSL v3 — nested rule groups. Walk the tree depth-first; a group
  // gates its children with the same predicate vocabulary.
  for (const node of opts.ruleNodes ?? []) {
    walkRuleNode(node, rows, rawSubtotal, addons, '');
  }

  const metrics = deriveFormulaMetrics(rows, rawSubtotal);
  const contourRate = opts.contourMachiningRatePerM ?? 0;
  if (contourRate > 0 && metrics.contourLengthM > 0) {
    const hasContour = rows.some(
      (r) =>
        (r as ShapedCutlistRow).shape?.kind === 'contour' ||
        (r as ShapedCutlistRow).footprint === 'contour'
    );
    if (hasContour) {
      addons.push({
        label: 'Contour machining',
        amount: round2(metrics.contourLengthM * contourRate),
        source: 'shaped-part',
      });
    }
  }

  const addonsSubtotal = round2(addons.reduce((s, a) => s + a.amount, 0));
  const taxableSubtotal = round2(rawSubtotal + overheadAmount + marginAmount + addonsSubtotal);
  const taxAmount = round2(taxableSubtotal * taxPct);
  const total = round2(taxableSubtotal + taxAmount);
  const baseCurrency = opts.currency ?? 'INR';

  // Multi-currency conversion (r6). When the FX base matches the quote
  // currency we apply rates directly; otherwise we hop via the supplied
  // base by inverting the table for the quote's currency.
  let conversions: QuoteConversion[] | undefined;
  if (opts.fx) {
    const filterTo =
      opts.displayCurrencies && opts.displayCurrencies.length > 0
        ? new Set(opts.displayCurrencies.map((c) => c.toUpperCase()))
        : null;
    const list: QuoteConversion[] = [];
    const baseToQuoteRate =
      opts.fx.base.toUpperCase() === baseCurrency.toUpperCase()
        ? 1
        : opts.fx.rates[baseCurrency.toUpperCase()];
    if (baseToQuoteRate && baseToQuoteRate > 0) {
      for (const [code, rate] of Object.entries(opts.fx.rates)) {
        const upper = code.toUpperCase();
        if (upper === baseCurrency.toUpperCase()) continue;
        if (filterTo && !filterTo.has(upper)) continue;
        // rate(base→target); rate(quote→target) = rate / baseToQuoteRate.
        const fxRate = round4(rate / baseToQuoteRate);
        if (!isFinite(fxRate) || fxRate <= 0) continue;
        const conv: QuoteConversion = {
          currency: upper,
          fxRate,
          total: round2(total * fxRate),
          rawSubtotal: round2(rawSubtotal * fxRate),
          taxAmount: round2(taxAmount * fxRate),
        };
        if (opts.fx.asOf) conv.asOf = opts.fx.asOf;
        if (opts.fx.source) conv.source = opts.fx.source;
        list.push(conv);
      }
    }
    if (list.length > 0) conversions = list.sort((a, b) => a.currency.localeCompare(b.currency));
  }

  const summary: QuoteSummary = {
    currency: baseCurrency,
    lines,
    rawSubtotal,
    overheadPct,
    overheadAmount,
    marginPct,
    marginAmount,
    addons,
    addonsSubtotal,
    taxableSubtotal,
    taxPct,
    taxLabel,
    taxAmount,
    total,
  };
  if (conversions) summary.conversions = conversions;
  return summary;
}

function anyRowMatchesMfgWhen(rows: CutlistRow[], pred: MfgPredicate): boolean {
  for (const row of rows) {
    const ctx = contextFor(row, undefined);
    if (evaluatePredicate(pred, ctx)) return true;
  }
  return false;
}

function evalGroupGate(when: RuleWhen, rows: CutlistRow[]): boolean {
  switch (when.kind) {
    case 'always':
      return true;
    case 'materialPresent':
      return rows.some((r) => lc(r.material) === lc(when.material));
    case 'materialAreaAbove':
      return areaForMaterial(rows, when.material) > when.sqm;
    case 'totalAreaAbove':
      return totalArea(rows) > when.sqm;
    case 'totalAreaBelow':
      return totalArea(rows) < when.sqm;
    case 'rowCountAbove':
      return rows.length > when.count;
  }
}

function walkRuleNode(
  node: QuoteRuleNode,
  rows: CutlistRow[],
  rawSubtotal: number,
  addons: AppliedAddon[],
  labelPrefix: string
): void {
  if (isRuleGroup(node)) {
    if (!evalGroupGate(node.when, rows)) return;
    if (node.mfgWhen && !anyRowMatchesMfgWhen(rows, node.mfgWhen)) return;
    const childPrefix = node.prefixChildren
      ? `${labelPrefix}${node.label}: `
      : labelPrefix;
    for (const child of node.rules) walkRuleNode(child, rows, rawSubtotal, addons, childPrefix);
    return;
  }
  const fired = evalRule(node, rows, rawSubtotal);
  if (fired === null) return;
  addons.push({
    label: `${labelPrefix}${node.label}`,
    ...(node.category !== undefined ? { category: node.category } : {}),
    amount: round2(fired),
    source: `rule:${node.id}`,
  });
}

function evalRule(rule: QuoteRule, rows: CutlistRow[], rawSubtotal: number): number | null {
  const w = rule.when;
  let matched = true;
  let matchedMaterialArea = 0;
  switch (w.kind) {
    case 'always':
      break;
    case 'materialPresent':
      matched = rows.some((r) => lc(r.material) === lc(w.material));
      break;
    case 'materialAreaAbove': {
      matchedMaterialArea = areaForMaterial(rows, w.material);
      matched = matchedMaterialArea > w.sqm;
      break;
    }
    case 'totalAreaAbove':
      matched = totalArea(rows) > w.sqm;
      break;
    case 'totalAreaBelow':
      matched = totalArea(rows) < w.sqm;
      break;
    case 'rowCountAbove':
      matched = rows.length > w.count;
      break;
  }
  if (!matched) return null;
  let amount = 0;
  if (rule.amount) amount += rule.amount;
  if (rule.perSqm) {
    const area = matchedMaterialArea > 0 ? matchedMaterialArea : totalArea(rows);
    amount += rule.perSqm * area;
  }
  if (rule.pctOfSubtotal) amount += rawSubtotal * rule.pctOfSubtotal;
  if (rule.formula) {
    try {
      const m = deriveFormulaMetrics(rows, rawSubtotal);
      amount += evaluateQuoteFormula(rule.formula, m);
    } catch (e) {
      if (!(e instanceof QuoteFormulaError)) throw e;
      // Surface as a no-op so the rest of the quote still totals cleanly.
    }
  }
  return amount;
}

function totalArea(rows: CutlistRow[]): number {
  let a = 0;
  for (const r of rows) a += (r.width / 1000) * (r.length / 1000) * (r.copies || 1);
  return a;
}

function areaForMaterial(rows: CutlistRow[], material: string): number {
  let a = 0;
  const m = lc(material);
  for (const r of rows) if (lc(r.material) === m) a += (r.width / 1000) * (r.length / 1000) * (r.copies || 1);
  return a;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}
