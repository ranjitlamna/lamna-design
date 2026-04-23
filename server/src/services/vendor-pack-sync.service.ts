/**
 * WS-P2-13 — vendor hardware pack sync (stub).
 *
 * Pulls vendor pack JSON from a remote feed, conditional-GETs against the
 * stored ETag, and upserts a new {@link VendorPackVersion} row when the
 * upstream payload changed. The worker that actually polls vendors is
 * intentionally minimal — production will swap `fetchVendorFeed` for a
 * vendor-specific adapter (Hettich, Häfele, Blum …) and run on a cron.
 *
 * The shipped behaviour (no `LAMNA_VENDOR_FEED_*` env vars set) is a
 * no-op summary so the route is safe to call in any environment.
 */
import { prisma } from '../db.js';
import { logOpsEvent, logOpsWarn } from './observability.service.js';
import { VENDOR_ADAPTERS, type VendorAdapter, type VendorPack } from './vendor-adapters.js';

export interface VendorPackSyncResult {
  vendor: string;
  packId: string;
  status: 'up-to-date' | 'updated' | 'not-configured' | 'error';
  newVersion?: string;
  /** Number of SKUs in the latest payload (handy for the admin UI summary). */
  skuCount?: number;
  error?: string;
}

/** Allow callers (cron, tests) to inject a custom adapter list. */
export async function syncVendorPacksForOrg(
  orgId: string,
  adapters: VendorAdapter[] = VENDOR_ADAPTERS
): Promise<VendorPackSyncResult[]> {
  const out: VendorPackSyncResult[] = [];
  if (adapters.length === 0) {
    return [{ vendor: '*', packId: '*', status: 'not-configured' }];
  }
  for (const adapter of adapters) {
    const { vendor, packId } = adapter;
    try {
      const last = await prisma.vendorPackVersion.findFirst({
        where: { orgId, vendor, packId },
        orderBy: { syncedAt: 'desc' },
        select: { etag: true, version: true },
      });
      const fresh: VendorPack | null = await adapter.fetch({ etag: last?.etag ?? null });
      if (!fresh) {
        out.push({ vendor, packId, status: 'up-to-date' });
        continue;
      }
      if (last && fresh.version === last.version) {
        out.push({
          vendor,
          packId,
          status: 'up-to-date',
          newVersion: fresh.version,
          skuCount: fresh.skus.length,
        });
        continue;
      }
      await prisma.$transaction([
        prisma.vendorPackVersion.updateMany({
          where: { orgId, vendor, packId, active: true },
          data: { active: false },
        }),
        prisma.vendorPackVersion.upsert({
          where: {
            orgId_vendor_packId_version: { orgId, vendor, packId, version: fresh.version },
          },
          create: {
            orgId,
            vendor,
            packId,
            version: fresh.version,
            etag: fresh.etag ?? null,
            payload: JSON.stringify(fresh),
            active: true,
          },
          update: {
            etag: fresh.etag ?? null,
            payload: JSON.stringify(fresh),
            active: true,
            syncedAt: new Date(),
          },
        }),
      ]);
      logOpsEvent('vendor_pack', 'synced', {
        orgId,
        vendor,
        packId,
        version: fresh.version,
        skuCount: fresh.skus.length,
      });
      out.push({
        vendor,
        packId,
        status: 'updated',
        newVersion: fresh.version,
        skuCount: fresh.skus.length,
      });
    } catch (err) {
      logOpsWarn('vendor_pack', 'sync_failed', {
        orgId,
        vendor,
        packId,
        error: (err as Error).message,
      });
      out.push({ vendor, packId, status: 'error', error: (err as Error).message });
    }
  }
  return out;
}
