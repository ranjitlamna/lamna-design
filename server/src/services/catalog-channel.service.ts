import { prisma } from '../db.js';
import { parseOrgSettings } from './org-settings.service.js';

export type ChannelOverrideEntry = {
  channelId: string;
  priceMinor?: number;
  visible?: boolean;
};

export type ResolvedCatalogChannel = {
  channelId: string | null;
  /** Slug for legacy `catalogPriceMatrix` / `?channel=` matching. */
  channelSlug: string | undefined;
  region: string | undefined;
  salesChannel: {
    id: string;
    name: string;
    slug: string;
    regionCode: string;
    currencyCode: string;
  } | null;
};

export function parseChannelOverrides(raw: unknown): ChannelOverrideEntry[] {
  if (raw == null) return [];
  if (!Array.isArray(raw)) return [];
  const out: ChannelOverrideEntry[] = [];
  for (const x of raw) {
    if (!x || typeof x !== 'object') continue;
    const o = x as Record<string, unknown>;
    if (typeof o.channelId !== 'string' || !o.channelId.trim()) continue;
    const e: ChannelOverrideEntry = { channelId: o.channelId.trim() };
    if (typeof o.priceMinor === 'number' && Number.isFinite(o.priceMinor)) e.priceMinor = o.priceMinor;
    if (typeof o.visible === 'boolean') e.visible = o.visible;
    out.push(e);
  }
  return out;
}

/**
 * Resolves the active sales channel for `GET /catalog` and quote pricing.
 * Priority: explicit query `salesChannelId` → design → project → `channel` slug
 * (query or org default) → optional DB row by slug.
 */
export async function resolveCatalogChannelContext(
  orgId: string,
  orgSettingsRaw: string | null | undefined,
  opts: {
    querySalesChannelId?: string;
    queryChannelSlug?: string;
    queryRegion?: string;
    designId?: string | null;
  }
): Promise<ResolvedCatalogChannel> {
  const settings = parseOrgSettings(orgSettingsRaw);
  const fallbackSlug = (opts.queryChannelSlug ?? settings.defaultCatalogChannel)?.trim() || undefined;
  const fallbackRegion =
    (opts.queryRegion ?? settings.defaultCatalogRegion)?.trim() || undefined;

  let designChannelId: string | null = null;
  let projectChannelId: string | null = null;
  if (opts.designId?.trim()) {
    const d = await prisma.design.findFirst({
      where: { id: opts.designId.trim(), orgId },
      select: {
        salesChannelId: true,
        projectId: true,
        project: { select: { salesChannelId: true } },
      },
    });
    if (d) {
      designChannelId = d.salesChannelId ?? null;
      projectChannelId = d.project?.salesChannelId ?? null;
    }
  }

  const preferredId =
    (opts.querySalesChannelId?.trim() || null) ?? designChannelId ?? projectChannelId;

  if (preferredId) {
    const row = await prisma.salesChannel.findFirst({
      where: { id: preferredId, orgId },
    });
    if (row) {
      return {
        channelId: row.id,
        channelSlug: row.slug,
        region: (opts.queryRegion ?? row.regionCode)?.trim() || row.regionCode,
        salesChannel: {
          id: row.id,
          name: row.name,
          slug: row.slug,
          regionCode: row.regionCode,
          currencyCode: row.currencyCode,
        },
      };
    }
  }

  if (fallbackSlug) {
    const row = await prisma.salesChannel.findFirst({
      where: { orgId, slug: fallbackSlug },
    });
    if (row) {
      return {
        channelId: row.id,
        channelSlug: row.slug,
        region: (opts.queryRegion ?? row.regionCode)?.trim() || row.regionCode,
        salesChannel: {
          id: row.id,
          name: row.name,
          slug: row.slug,
          regionCode: row.regionCode,
          currencyCode: row.currencyCode,
        },
      };
    }
  }

  return {
    channelId: null,
    channelSlug: fallbackSlug,
    region: fallbackRegion,
    salesChannel: null,
  };
}

/** Apply BI-C3 overrides + visibility; drops items with `visible: false`. */
export function applyChannelContextToCatalogApiRows(
  items: Record<string, unknown>[],
  ctx: ResolvedCatalogChannel
): Record<string, unknown>[] {
  const cid = ctx.channelId;
  if (!cid) return items;

  const next: Record<string, unknown>[] = [];
  for (const raw of items) {
    const overrides = parseChannelOverrides(raw.channelOverrides);
    const hit = overrides.find((o) => o.channelId === cid);
    if (hit && hit.visible === false) continue;

    const copy = { ...raw };
    if (hit?.priceMinor != null && Number.isFinite(hit.priceMinor)) {
      copy.listPrice = Math.round(Number(hit.priceMinor)) / 100;
    }
    next.push(copy);
  }
  return next;
}
