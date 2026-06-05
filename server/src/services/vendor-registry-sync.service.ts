import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { prisma } from '../db.js';
import { env } from '../config/env.js';
import { logOpsEvent, logOpsWarn } from './observability.service.js';
import {
  decodeRegistryPublicKey,
  manifestToDiskPackJson,
  verifySignedRegistryEnvelope,
} from './vendor-registry-manifest.service.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const VENDOR_DIR = path.resolve(__dirname, '../../../../integrations/vendor-hardware');

export type VendorRegistrySyncRow = {
  packFile: string;
  status: 'skipped' | 'ok' | 'error';
  version?: string;
  error?: string;
};

function resolvePackUrl(packFile: string, orgPackUrls: Record<string, string>): string | null {
  const fromOrg = orgPackUrls[packFile];
  if (fromOrg?.trim()) return fromOrg.trim();
  const fromEnv = env.vendorRegistryPackUrls[packFile];
  if (fromEnv?.trim()) return fromEnv.trim();
  const base = env.VENDOR_REGISTRY_URL?.trim();
  if (!base) return null;
  const b = base.endsWith('/') ? base.slice(0, -1) : base;
  return `${b}/${encodeURIComponent(packFile)}`;
}

function publicKeyForPack(packFile: string): Uint8Array | null {
  const per = env.vendorRegistryPublicKeys[packFile]?.trim();
  try {
    if (per) return decodeRegistryPublicKey(per);
    const def = env.VENDOR_REGISTRY_ED25519_PUBLIC_KEY?.trim();
    if (def) return decodeRegistryPublicKey(def);
  } catch {
    return null;
  }
  return null;
}

async function listPackFiles(): Promise<string[]> {
  let entries: string[] = [];
  try {
    entries = await readdir(VENDOR_DIR);
  } catch {
    return [];
  }
  return entries.filter((f) => f.endsWith('.json'));
}

export async function getVendorRegistryAdminStatus(orgId: string): Promise<{
  packs: Array<{
    packFile: string;
    vendor: string;
    bundledUpdated: string | null;
    registry: { version: string; checkedAt: string; lastError: string | null } | null;
    orgActive: { version: string; id: string } | null;
    updateAvailable: boolean;
  }>;
}> {
  const files = await listPackFiles();
  const caches = await prisma.vendorRegistryManifestCache.findMany({
    where: { packFile: { in: files } },
  });
  const cacheBy = new Map(caches.map((c) => [c.packFile, c]));
  const actives = await prisma.vendorPackVersion.findMany({
    where: { orgId, active: true, packId: { in: files } },
    select: { id: true, packId: true, version: true },
  });
  const activeBy = new Map(actives.map((r) => [r.packId, r]));

  const packs: Array<{
    packFile: string;
    vendor: string;
    bundledUpdated: string | null;
    registry: { version: string; checkedAt: string; lastError: string | null } | null;
    orgActive: { version: string; id: string } | null;
    updateAvailable: boolean;
  }> = [];

  for (const packFile of files) {
    let vendor = '';
    let bundledUpdated: string | null = null;
    try {
      const raw = await readFile(path.join(VENDOR_DIR, packFile), 'utf8');
      const j = JSON.parse(raw) as { vendor?: string; updated?: string };
      vendor = typeof j.vendor === 'string' ? j.vendor : '';
      bundledUpdated = typeof j.updated === 'string' ? j.updated : null;
    } catch {
      vendor = '';
    }
    const c = cacheBy.get(packFile);
    const registry = c
      ? {
          version: c.version,
          checkedAt: c.checkedAt.toISOString(),
          lastError: c.lastError,
        }
      : null;
    const orgA = activeBy.get(packFile);
    const orgActive = orgA ? { version: orgA.version, id: orgA.id } : null;
    const updateAvailable = Boolean(
      c && !c.lastError && c.version !== '-' && (!orgActive || orgActive.version !== c.version)
    );
    packs.push({
      packFile,
      vendor,
      bundledUpdated,
      registry,
      orgActive,
      updateAvailable,
    });
  }
  return { packs };
}

/**
 * Fetches signed manifests for each bundled pack file, verifies Ed25519, and
 * upserts {@link VendorRegistryManifestCache}. Skips packs with no resolved URL.
 *
 * @param orgPackUrls optional per-pack URLs from org settings (merged over env).
 */
export async function syncVendorRegistryCaches(orgPackUrls?: Record<string, string>): Promise<
  VendorRegistrySyncRow[]
> {
  const orgUrls = orgPackUrls ?? {};
  const files = await listPackFiles();
  const out: VendorRegistrySyncRow[] = [];
  for (const packFile of files) {
    const url = resolvePackUrl(packFile, orgUrls);
    if (!url) {
      out.push({ packFile, status: 'skipped' });
      continue;
    }
    const pub = publicKeyForPack(packFile);
    if (!pub) {
      const err = 'No Ed25519 public key configured (VENDOR_REGISTRY_ED25519_PUBLIC_KEY or VENDOR_REGISTRY_PUBLIC_KEYS)';
      out.push({ packFile, status: 'error', error: err });
      logOpsWarn('vendor_pack', 'registry_sync_skipped_no_key', { packFile });
      continue;
    }
    try {
      const res = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(60_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as unknown;
      const manifest = await verifySignedRegistryEnvelope(json, packFile, pub);
      const payload = manifestToDiskPackJson(manifest);
      const etag = res.headers.get('etag');
      await prisma.vendorRegistryManifestCache.upsert({
        where: { packFile },
        create: {
          packFile,
          version: manifest.version,
          etag,
          payload,
          lastError: null,
        },
        update: {
          version: manifest.version,
          etag,
          payload,
          lastError: null,
          checkedAt: new Date(),
        },
      });
      logOpsEvent('vendor_pack', 'registry_cache_updated', {
        packFile,
        version: manifest.version,
      });
      out.push({ packFile, status: 'ok', version: manifest.version });
    } catch (err) {
      const message = (err as Error).message;
      logOpsWarn('vendor_pack', 'registry_sync_failed', { packFile, error: message });
      const existing = await prisma.vendorRegistryManifestCache.findUnique({ where: { packFile } });
      if (existing) {
        await prisma.vendorRegistryManifestCache.update({
          where: { packFile },
          data: { lastError: message, checkedAt: new Date() },
        });
      }
      out.push({ packFile, status: 'error', error: message });
    }
  }
  return out;
}

export async function pullVendorRegistryPackToOrg(
  orgId: string,
  packFile: string
): Promise<{ version: string; vendor: string }> {
  const row = await prisma.vendorRegistryManifestCache.findUnique({ where: { packFile } });
  if (!row) throw new Error('Unknown pack file');
  let vendor = 'vendor';
  try {
    const p = JSON.parse(row.payload) as { vendor?: string; items?: unknown[] };
    if (typeof p.vendor === 'string' && p.vendor) vendor = p.vendor;
    if (!Array.isArray(p.items)) throw new Error('Cached payload has no items array');
  } catch (e) {
    const msg = (e as Error).message || 'Invalid cached payload';
    throw new Error(msg);
  }

  await prisma.$transaction([
    prisma.vendorPackVersion.updateMany({
      where: { orgId, packId: packFile, active: true },
      data: { active: false },
    }),
    prisma.vendorPackVersion.upsert({
      where: {
        orgId_vendor_packId_version: {
          orgId,
          vendor,
          packId: packFile,
          version: row.version,
        },
      },
      create: {
        orgId,
        vendor,
        packId: packFile,
        version: row.version,
        etag: row.etag,
        payload: row.payload,
        active: true,
      },
      update: {
        etag: row.etag,
        payload: row.payload,
        active: true,
        syncedAt: new Date(),
      },
    }),
  ]);
  return { version: row.version, vendor };
}
