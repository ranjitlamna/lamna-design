import type { CutlistRow, DesignState, Module, WardrobeInternal } from '@lamna/types';
import {
  aggregateRows,
  generateCutlist,
  priceCutlist,
  wardrobeInternalsToCutlist,
  type PricingRates,
  type QuoteAddon,
  type QuoteRule,
  type QuoteRuleNode,
  type QuoteSummary,
} from '@lamna/parametric';
import { getDetail } from './design.service.js';
import { prisma } from '../db.js';
import { listMaterialsForProject } from './lamnaplus-cutlist.service.js';
import {
  parseChannelOverrides,
  resolveCatalogChannelContext,
} from './catalog-channel.service.js';

/**
 * Default Indian-market starter rates (₹). Orgs override per-quote via the
 * `rates` query parameter; this fallback keeps quotes useful out-of-the-box.
 */
export const DEFAULT_RATES: PricingRates = {
  materials: {
    'white laminate': 1100,
    'walnut veneer': 3200,
    'oak veneer': 2800,
    'grey melamine': 1050,
    'mdf-18': 950,
    plywood: 1450,
    glass: 2400,
    'clear-glass': 2200,
    'mirror-4mm': 1800,
    'aluminium-mesh': 650,
    marble: 5400,
    granite: 4400,
    default: 1200,
  },
  edges: {
    pvc: 22,
    abs: 28,
    woodtape: 35,
    default: 22,
  },
  defaultRate: 1200,
  defaultEdgeRate: 22,
};

/**
 * Phase 11 — r6 — Default FX rates relative to INR. These are conservative
 * fallbacks so multi-currency totals "just work" out of the box; orgs that
 * need accurate numbers should pass their own table via {@link QuoteRequest.fx}
 * (e.g. fed nightly from openexchangerates.org or their bank).
 */
const DEFAULT_FX_TABLE: { base: string; rates: Record<string, number>; asOf: string; source: string } | null = {
  base: 'INR',
  rates: {
    INR: 1,
    USD: 0.012,
    EUR: 0.011,
    GBP: 0.0094,
    AED: 0.044,
    SGD: 0.016,
    AUD: 0.018,
  },
  asOf: '2026-04-01',
  source: 'lamna-default',
};

export interface QuoteRequest {
  /** Per-material overrides merged on top of {@link DEFAULT_RATES.materials}. */
  materials?: Record<string, number>;
  /** Per-edge overrides merged on top of {@link DEFAULT_RATES.edges}. */
  edges?: Record<string, number>;
  /** 0..1 — defaults to 0.10 (10% shop overhead). */
  overheadPct?: number;
  /** 0..1 — defaults to 0.20 (20% sales margin). */
  marginPct?: number;
  /** 0..1 — defaults to 0.18 (Indian GST on furniture). Ignored if `region` set. */
  taxPct?: number;
  /** Region preset code, e.g. `IN-MH`, `AE`, `US`. Wins over `taxPct`. */
  region?: string;
  currency?: string;
  /** Restrict to one room when computing the quote (useful for partial scopes). */
  spaceId?: string;
  /** Manual line items appended to the quote ("Site delivery", etc.). */
  addons?: QuoteAddon[];
  /** Conditional rules evaluated against the cutlist (Phase 11). */
  rules?: QuoteRule[];
  /** Nested AND/OR style rule groups (Quote DSL v3). */
  ruleNodes?: QuoteRuleNode[];
  /** Phase 11 — r6 — Optional FX table for multi-currency totals. */
  fx?: { base: string; rates: Record<string, number>; asOf?: string; source?: string };
  /** Subset of `fx.rates` to expose; defaults to all known currencies. */
  displayCurrencies?: string[];
  /** When set with org catalog matrix / `listPrice`, adds per-SKU catalog line items. */
  catalogChannel?: string;
  catalogRegion?: string;
  /** BI-C3 — explicit sales channel id (overrides `catalogChannel` slug when set). */
  salesChannelId?: string;
  /** Infurnia-style tertiary price axis (e.g. `list`, `dealer`, `msp`). */
  catalogPriceField?: string;
}

export interface QuoteResponse {
  designId: string;
  designName: string;
  generatedAt: string;
  rooms: Array<{
    id: string;
    name?: string;
    moduleCount: number;
  }>;
  summary: QuoteSummary;
  rows: CutlistRow[];
  /** WS-P1-06 — provenance for every catalog-priced line in `summary.addons`. */
  catalogProvenance?: CatalogProvenance[];
  /** BI-C3 — resolved sales channel for PDF / audit. */
  salesChannel?: {
    id: string;
    name: string;
    slug: string;
    regionCode: string;
    currencyCode: string;
  } | null;
}

function collectModules(state: DesignState, spaceId?: string): Module[] {
  const modules: Module[] = [];
  for (const r of state.rooms ?? []) {
    if (spaceId && r.id !== spaceId) continue;
    for (const m of r.modules) modules.push(m);
  }
  for (const f of state.floors ?? []) {
    for (const r of f.rooms ?? []) {
      if (spaceId && r.id !== spaceId) continue;
      for (const m of r.modules) modules.push(m);
    }
  }
  return modules;
}

function collectWardrobeInternals(state: DesignState, spaceId?: string): WardrobeInternal[] {
  const out: WardrobeInternal[] = [];
  for (const r of state.rooms ?? []) {
    if (spaceId && r.id !== spaceId) continue;
    out.push(...(r.wardrobeInternals ?? []));
  }
  for (const f of state.floors ?? []) {
    for (const r of f.rooms ?? []) {
      if (spaceId && r.id !== spaceId) continue;
      out.push(...(r.wardrobeInternals ?? []));
    }
  }
  return out;
}

type MatrixRow = { channel?: string | null; region?: string | null; price: number; priceField?: string | null };

function parseChannelPriceMatrix(raw: string | null | undefined): MatrixRow[] {
  if (!raw?.trim()) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return [];
    return v
      .filter((x) => x && typeof x === 'object' && typeof (x as MatrixRow).price === 'number')
      .map((x) => ({
        channel: (x as MatrixRow).channel ?? undefined,
        region: (x as MatrixRow).region ?? undefined,
        priceField: (x as MatrixRow).priceField ?? undefined,
        price: Number((x as MatrixRow).price),
      }));
  } catch {
    return [];
  }
}

function resolveCatalogListPrice(
  listPrice: number | null | undefined,
  matrix: MatrixRow[],
  channel?: string,
  region?: string,
  priceField?: string
): number | null {
  const ch = channel?.trim() || undefined;
  const reg = region?.trim() || undefined;
  const pf = priceField?.trim() || undefined;
  let best: number | null =
    listPrice != null && Number.isFinite(listPrice) && listPrice > 0 ? listPrice : null;
  for (const row of matrix) {
    const chOk = !row.channel || row.channel === ch;
    const regOk = !row.region || row.region === reg;
    const pfOk = !row.priceField || row.priceField === pf;
    if (chOk && regOk && pfOk && Number.isFinite(row.price) && row.price > 0) best = row.price;
  }
  return best;
}

/**
 * WS-P1-06 — extended provenance for catalog-priced lines. Carries the
 * `pricedFromMatrix` flag + which (channel, region) row matched + the
 * fallback `listPrice` so the quote PDF and audit log can show *why*
 * a line was added at that price.
 */
export interface CatalogProvenance {
  catalogItemId: string;
  /** True when a `(channel, region)` row in the matrix won; false when we fell back to `listPrice`. */
  pricedFromMatrix: boolean;
  matchedChannel?: string;
  matchedRegion?: string;
  listPrice?: number | null;
  resolvedPrice: number;
  /** When set, this line came from module `catalogAccessoryRefs` (qty × unit). */
  quantity?: number;
}

interface CatalogAddonResult {
  addons: QuoteAddon[];
  provenance: CatalogProvenance[];
}

function resolveCatalogListPriceWithProvenance(
  listPrice: number | null | undefined,
  matrix: MatrixRow[],
  channel?: string,
  region?: string,
  priceField?: string
): { price: number | null; pricedFromMatrix: boolean; matchedChannel?: string; matchedRegion?: string } {
  const ch = channel?.trim() || undefined;
  const reg = region?.trim() || undefined;
  const pf = priceField?.trim() || undefined;
  let best: number | null =
    listPrice != null && Number.isFinite(listPrice) && listPrice > 0 ? listPrice : null;
  let pricedFromMatrix = false;
  let matchedChannel: string | undefined;
  let matchedRegion: string | undefined;
  for (const row of matrix) {
    const chOk = !row.channel || row.channel === ch;
    const regOk = !row.region || row.region === reg;
    const pfOk = !row.priceField || row.priceField === pf;
    if (chOk && regOk && pfOk && Number.isFinite(row.price) && row.price > 0) {
      best = row.price;
      pricedFromMatrix = true;
      matchedChannel = row.channel ?? undefined;
      matchedRegion = row.region ?? undefined;
    }
  }
  const out: { price: number | null; pricedFromMatrix: boolean; matchedChannel?: string; matchedRegion?: string } = {
    price: best,
    pricedFromMatrix,
  };
  if (matchedChannel !== undefined) out.matchedChannel = matchedChannel;
  if (matchedRegion !== undefined) out.matchedRegion = matchedRegion;
  return out;
}

async function catalogPricingAddons(
  modules: Module[],
  channel?: string,
  region?: string,
  priceField?: string,
  channelId?: string | null
): Promise<CatalogAddonResult> {
  if (!channel?.trim() && !region?.trim() && !priceField?.trim() && !channelId)
    return { addons: [], provenance: [] };

  const primaryIds = [...new Set(modules.map((m) => m.catalogItemId).filter(Boolean))] as string[];
  const accessoryQty = new Map<string, number>();
  for (const m of modules) {
    for (const ref of m.catalogAccessoryRefs ?? []) {
      const raw = Number(ref.qty);
      const q = Number.isFinite(raw) && raw > 0 ? Math.min(999, Math.floor(raw)) : 1;
      accessoryQty.set(ref.catalogItemId, (accessoryQty.get(ref.catalogItemId) ?? 0) + q);
    }
  }

  const allIds = [...new Set([...primaryIds, ...accessoryQty.keys()])];
  if (!allIds.length) return { addons: [], provenance: [] };

  const items = await prisma.catalogItem.findMany({
    where: { id: { in: allIds } },
    select: { id: true, name: true, listPrice: true, catalogPriceMatrix: true, channelOverrides: true },
  });
  const byId = new Map(items.map((i) => [i.id, i]));
  const seenPrimary = new Set<string>();
  const addons: QuoteAddon[] = [];
  const provenance: CatalogProvenance[] = [];
  const chLabel = channel?.trim() || '—';
  const regLabel = region?.trim() || 'any';

  for (const m of modules) {
    const cid = m.catalogItemId;
    if (!cid || seenPrimary.has(cid)) continue;
    seenPrimary.add(cid);
    const it = byId.get(cid);
    if (!it) continue;
    const overrides = parseChannelOverrides(it.channelOverrides);
    if (channelId) {
      const o = overrides.find((x) => x.channelId === channelId);
      if (o?.visible === false) continue;
      if (o?.priceMinor != null && Number.isFinite(o.priceMinor)) {
        const amount = Math.round(Number(o.priceMinor)) / 100;
        addons.push({
          label: `Catalog · ${it.name} (${[chLabel, regLabel].join(' / ')}) [channelOverride]`,
          amount,
          category: 'Catalog',
        });
        provenance.push({
          catalogItemId: it.id,
          pricedFromMatrix: false,
          listPrice: it.listPrice ?? null,
          resolvedPrice: amount,
        });
        continue;
      }
    }
    const matrix = parseChannelPriceMatrix(it.catalogPriceMatrix);
    const resolved = resolveCatalogListPriceWithProvenance(it.listPrice ?? null, matrix, channel, region, priceField);
    if (resolved.price == null) continue;
    const tag = resolved.pricedFromMatrix ? 'matrix' : 'listPrice';
    addons.push({
      label: `Catalog · ${it.name} (${[chLabel, regLabel].join(' / ')}) [${tag}]`,
      amount: resolved.price,
      category: 'Catalog',
    });
    const prov: CatalogProvenance = {
      catalogItemId: it.id,
      pricedFromMatrix: resolved.pricedFromMatrix,
      listPrice: it.listPrice ?? null,
      resolvedPrice: resolved.price,
    };
    if (resolved.matchedChannel !== undefined) prov.matchedChannel = resolved.matchedChannel;
    if (resolved.matchedRegion !== undefined) prov.matchedRegion = resolved.matchedRegion;
    provenance.push(prov);
  }

  for (const [cid, qty] of accessoryQty) {
    const it = byId.get(cid);
    if (!it) continue;
    const overrides = parseChannelOverrides(it.channelOverrides);
    if (channelId) {
      const o = overrides.find((x) => x.channelId === channelId);
      if (o?.visible === false) continue;
      if (o?.priceMinor != null && Number.isFinite(o.priceMinor)) {
        const unit = Math.round(Number(o.priceMinor)) / 100;
        addons.push({
          label: `Catalog · ${it.name} · linked ×${qty} (${[chLabel, regLabel].join(' / ')}) [channelOverride]`,
          amount: unit * qty,
          category: 'Catalog',
        });
        provenance.push({
          catalogItemId: it.id,
          pricedFromMatrix: false,
          listPrice: it.listPrice ?? null,
          resolvedPrice: unit * qty,
          quantity: qty,
        });
        continue;
      }
    }
    const matrix = parseChannelPriceMatrix(it.catalogPriceMatrix);
    const resolved = resolveCatalogListPriceWithProvenance(it.listPrice ?? null, matrix, channel, region, priceField);
    if (resolved.price == null) continue;
    const unit = resolved.price;
    const tag = resolved.pricedFromMatrix ? 'matrix' : 'listPrice';
    addons.push({
      label: `Catalog · ${it.name} · linked ×${qty} (${[chLabel, regLabel].join(' / ')}) [${tag}]`,
      amount: unit * qty,
      category: 'Catalog',
    });
    const prov: CatalogProvenance = {
      catalogItemId: it.id,
      pricedFromMatrix: resolved.pricedFromMatrix,
      listPrice: it.listPrice ?? null,
      resolvedPrice: unit * qty,
      quantity: qty,
    };
    if (resolved.matchedChannel !== undefined) prov.matchedChannel = resolved.matchedChannel;
    if (resolved.matchedRegion !== undefined) prov.matchedRegion = resolved.matchedRegion;
    provenance.push(prov);
  }

  return { addons, provenance };
}

/** LamnaPlus material rates keyed by Lamna cutlist material name (lowercase). */
export async function resolvePlusMaterialRates(
  orgId: string,
  designId: string,
  token: string | undefined
): Promise<Record<string, number>> {
  if (!token) return {};
  const design = await prisma.design.findFirst({
    where: { id: designId, orgId },
    select: {
      lamnaPlusProjectId: true,
      project: { select: { lamnaPlusProjectId: true } },
    },
  });
  const lpRaw = design?.lamnaPlusProjectId ?? design?.project?.lamnaPlusProjectId;
  if (!lpRaw) return {};
  const projectId = Number(lpRaw);
  if (!Number.isInteger(projectId) || projectId < 1) return {};

  const [mats, maps] = await Promise.all([
    listMaterialsForProject(token, projectId).catch(() => [] as Awaited<ReturnType<typeof listMaterialsForProject>>),
    prisma.lamnaPlusMaterialMap.findMany({
      where: { orgId, lamnaPlusProjectId: String(projectId) },
    }),
  ]);

  const byLpId = new Map(mats.map((m) => [m.id, m]));
  const out: Record<string, number> = {};
  for (const m of mats) {
    if (m.pricePerSqm != null && m.pricePerSqm > 0) {
      out[m.name.toLowerCase()] = m.pricePerSqm;
    }
  }
  for (const map of maps) {
    const lp = byLpId.get(Number(map.lpMaterialId));
    if (lp?.pricePerSqm != null && lp.pricePerSqm > 0) {
      out[map.lamnaMaterialName.toLowerCase()] = lp.pricePerSqm;
    }
  }
  return out;
}

export async function buildQuote(
  orgId: string,
  designId: string,
  req: QuoteRequest = {},
  opts: { plusToken?: string } = {}
): Promise<QuoteResponse> {
  const detail = await getDetail(orgId, designId);
  const orgRow = await prisma.org.findUnique({
    where: { id: orgId },
    select: { orgSettings: true },
  });
  const resolved = await resolveCatalogChannelContext(orgId, orgRow?.orgSettings, {
    querySalesChannelId: req.salesChannelId,
    queryChannelSlug: req.catalogChannel,
    queryRegion: req.catalogRegion,
    designId,
  });
  const modules = collectModules(detail.state, req.spaceId);
  const internals = collectWardrobeInternals(detail.state, req.spaceId);
  const sweeps = [
    ...(detail.state.rooms ?? []),
    ...(detail.state.floors ?? []).flatMap((f) => f.rooms ?? []),
  ]
    .filter((r) => !req.spaceId || r.id === req.spaceId)
    .flatMap((r) => r.sweepSolids ?? []);
  const rows = aggregateRows([
    ...generateCutlist(modules, undefined, sweeps),
    ...wardrobeInternalsToCutlist(internals, modules),
  ]);

  const plusMaterialRates = await resolvePlusMaterialRates(orgId, designId, opts.plusToken);
  const mergedMaterialRates = {
    ...DEFAULT_RATES.materials,
    ...plusMaterialRates,
    ...(req.materials || {}),
  };

  const rates: PricingRates = {
    materials: mergedMaterialRates,
    edges: { ...DEFAULT_RATES.edges, ...(req.edges || {}) },
    defaultRate: DEFAULT_RATES.defaultRate,
    defaultEdgeRate: DEFAULT_RATES.defaultEdgeRate,
  };

  const catalog = await catalogPricingAddons(
    modules,
    resolved.channelSlug ?? req.catalogChannel,
    resolved.region ?? req.catalogRegion,
    req.catalogPriceField,
    resolved.channelId
  );
  const mergedAddons = [...(req.addons ?? []), ...catalog.addons];

  const baseCurrency = (req.currency?.trim() || resolved.salesChannel?.currencyCode || 'INR') as string;

  const summary = priceCutlist(rows, {
    rates,
    currency: baseCurrency,
    overheadPct: req.overheadPct ?? 0.1,
    marginPct: req.marginPct ?? 0.2,
    taxPct: req.taxPct ?? 0.18,
    ...(req.region !== undefined ? { region: req.region } : {}),
    ...(mergedAddons.length > 0 ? { addons: mergedAddons } : {}),
    ...(req.rules !== undefined ? { rules: req.rules } : {}),
    ...(req.ruleNodes !== undefined && req.ruleNodes.length > 0 ? { ruleNodes: req.ruleNodes } : {}),
    ...(req.fx ? { fx: req.fx } : DEFAULT_FX_TABLE ? { fx: DEFAULT_FX_TABLE } : {}),
    ...(req.displayCurrencies ? { displayCurrencies: req.displayCurrencies } : {}),
  });

  return {
    designId: detail.id,
    designName: detail.name,
    generatedAt: new Date().toISOString(),
    ...(resolved.salesChannel ? { salesChannel: resolved.salesChannel } : {}),
    rooms: detail.state.rooms
      .filter((r) => !req.spaceId || r.id === req.spaceId)
      .map((r) => ({
        id: r.id,
        name: (r as { name?: string }).name,
        moduleCount: r.modules.length,
      })),
    summary,
    rows,
    ...(catalog.provenance.length > 0 ? { catalogProvenance: catalog.provenance } : {}),
  };
}
