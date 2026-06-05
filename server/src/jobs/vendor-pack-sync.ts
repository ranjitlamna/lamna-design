/**
 * BI-C2 — cron / one-shot job: refresh the global signed vendor registry cache.
 *
 * Run:
 *   npm run vendor-pack-registry:sync
 * (from `server/` workspace) or `tsx src/jobs/vendor-pack-sync.ts`.
 */
import { pathToFileURL } from 'node:url';
import { prisma } from '../db.js';
import { env } from '../config/env.js';
import { logger } from '../logger.js';
import { syncVendorRegistryCaches } from '../services/vendor-registry-sync.service.js';

export async function runVendorRegistrySyncJob(): Promise<void> {
  if (!env.VENDOR_REGISTRY_URL?.trim() && Object.keys(env.vendorRegistryPackUrls).length === 0) {
    logger.info('vendor registry sync skipped (no VENDOR_REGISTRY_URL or VENDOR_REGISTRY_PACK_URLS)');
    return;
  }
  const rows = await syncVendorRegistryCaches();
  logger.info({ rows }, 'vendor registry cache sync finished');
}

async function main() {
  try {
    await runVendorRegistrySyncJob();
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}

const isMain =
  typeof process.argv[1] === 'string' && import.meta.url === pathToFileURL(process.argv[1]!).href;
if (isMain) {
  main().catch((err) => {
    // eslint-disable-next-line no-console
    console.error(err);
    process.exit(1);
  });
}
