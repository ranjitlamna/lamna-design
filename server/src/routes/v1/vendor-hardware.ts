import { Router } from 'express';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import { requireRole } from '../../middleware/auth.js';
import { prisma } from '../../db.js';
import { BadRequest, Unauthorized, NotFound } from '../../errors.js';
import { mergeOrgSettings, parseOrgSettings } from '../../services/org-settings.service.js';

const router = Router();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// In dev: server/src/routes/v1 -> ../../../../integrations/vendor-hardware
// In prod (compiled to dist/...): same number of `..` jumps.
const VENDOR_DIR = path.resolve(__dirname, '../../../../integrations/vendor-hardware');

interface VendorPack {
  vendor: string;
  /** Source filename under integrations/vendor-hardware (Phase C pinning). */
  file?: string;
  updated?: string;
  items: Array<Record<string, unknown> & { sku: string; name: string; category?: string }>;
}

let cache: { ts: number; packs: VendorPack[] } | null = null;
const TTL_MS = 60 * 1000;

async function loadAll(): Promise<VendorPack[]> {
  if (cache && Date.now() - cache.ts < TTL_MS) return cache.packs;
  let entries: string[] = [];
  try {
    entries = await readdir(VENDOR_DIR);
  } catch {
    cache = { ts: Date.now(), packs: [] };
    return [];
  }
  const files = entries.filter((f) => f.endsWith('.json'));
  const packs: VendorPack[] = [];
  for (const f of files) {
    try {
      const raw = await readFile(path.join(VENDOR_DIR, f), 'utf8');
      const pack = JSON.parse(raw) as VendorPack;
      if (pack && Array.isArray(pack.items)) packs.push({ ...pack, file: f });
    } catch {
      // ignore malformed files; the README documents the schema
    }
  }
  cache = { ts: Date.now(), packs };
  return packs;
}

function filterByPins(
  packs: VendorPack[],
  pins: Array<{ vendor: string; file: string; updated?: string }> | undefined
): VendorPack[] {
  if (!pins || pins.length === 0) return packs;
  const want = new Set(pins.map((p) => `${p.vendor.toLowerCase()}|${p.file}`));
  const filtered = packs.filter((p) => {
    const key = `${String(p.vendor).toLowerCase()}|${p.file ?? ''}`;
    return want.has(key);
  });
  return filtered.length > 0 ? filtered : packs;
}

/** T-W11a — org-unsubscribed packs (hidden from flat catalog; JSON files remain on disk). */
function filterHidden(packs: VendorPack[], hiddenFiles: string[] | undefined): VendorPack[] {
  if (!hiddenFiles?.length) return packs;
  const hide = new Set(hiddenFiles);
  return packs.filter((p) => !p.file || !hide.has(p.file));
}

async function packsForOrg(orgSettings: string | null | undefined): Promise<VendorPack[]> {
  const s = parseOrgSettings(orgSettings);
  return filterHidden(filterByPins(await loadAll(), s.pinnedVendorHardware), s.hiddenVendorHardwarePackFiles);
}

/** BI-C2 — org-active {@link VendorPackVersion} rows override bundled JSON for the same `packFile`. */
async function mergeActiveDbPacks(orgId: string, packs: VendorPack[]): Promise<VendorPack[]> {
  const files = packs.map((p) => p.file).filter((f): f is string => !!f);
  if (files.length === 0) return packs;
  const actives = await prisma.vendorPackVersion.findMany({
    where: { orgId, active: true, packId: { in: files } },
  });
  const byPack = new Map(actives.map((r) => [r.packId, r]));
  return packs.map((p) => {
    if (!p.file) return p;
    const row = byPack.get(p.file);
    if (!row) return p;
    try {
      const parsed = JSON.parse(row.payload) as VendorPack;
      if (parsed && Array.isArray(parsed.items)) {
        return { ...parsed, file: p.file };
      }
    } catch {
      /* keep disk pack */
    }
    return p;
  });
}

async function packsForOrgWithDb(orgId: string, orgSettings: string | null | undefined): Promise<VendorPack[]> {
  const base = await packsForOrg(orgSettings);
  return mergeActiveDbPacks(orgId, base);
}

const PackIdParam = z.object({
  /** JSON filename under `integrations/vendor-hardware` (URL-encoded). */
  packId: z.string().min(1).max(240),
});

/**
 * WS-P1-07 — pinned pack introspection: returns one pack JSON by source file name.
 * Example: `GET /vendor-hardware/versions/hettich-drawers.json`
 */
router.get(
  '/versions/:packId',
  validateParams(PackIdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const { packId: rawPack } = PackIdParam.parse(req.params);
    const file = decodeURIComponent(rawPack).replace(/[/\\]/g, '');
    if (!file.endsWith('.json')) throw NotFound('Pack not found');
    const org = await prisma.org.findUnique({
      where: { id: user.orgId },
      select: { orgSettings: true },
    });
    const packs = await packsForOrgWithDb(user.orgId, org?.orgSettings);
    const hit = packs.find((p) => p.file === file);
    if (!hit) throw NotFound('Pack not found');
    res.setHeader('Cache-Control', 'private, max-age=60');
    res.json(hit);
  })
);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const org = await prisma.org.findUnique({
      where: { id: user.orgId },
      select: { orgSettings: true },
    });
    const s = parseOrgSettings(org?.orgSettings);
    const packs = await packsForOrgWithDb(user.orgId, org?.orgSettings);
    res.json({ items: packs, pinned: !!(s.pinnedVendorHardware && s.pinnedVendorHardware.length > 0) });
  })
);

router.get(
  '/flat',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const org = await prisma.org.findUnique({
      where: { id: user.orgId },
      select: { orgSettings: true },
    });
    const s = parseOrgSettings(org?.orgSettings);
    const packs = await packsForOrgWithDb(user.orgId, org?.orgSettings);
    const flat = packs.flatMap((p) =>
      p.items.map((it) => ({ ...it, vendor: p.vendor, packFile: p.file }))
    );
    res.json({ items: flat, pinned: !!(s.pinnedVendorHardware && s.pinnedVendorHardware.length > 0) });
  })
);

const PackVisibilityBody = z.object({
  packFile: z.string().min(1).max(240).regex(/^[a-zA-Z0-9._-]+\.json$/),
  /** When false, the pack is added to `hiddenVendorHardwarePackFiles` (non-destructive hide). */
  subscribed: z.boolean(),
});

/**
 * T-W11a — toggle org visibility for one vendor JSON pack (drives `GET …/flat` → `useCatalog({ domain: 'hardware' })`).
 */
router.post(
  '/pack-visibility',
  requireRole('designer'),
  validateBody(PackVisibilityBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = PackVisibilityBody.parse(req.body);
    const all = await loadAll();
    if (!all.some((p) => p.file === body.packFile)) throw BadRequest('Unknown vendor pack file');
    const org = await prisma.org.findUnique({
      where: { id: user.orgId },
      select: { orgSettings: true },
    });
    const cur = parseOrgSettings(org?.orgSettings);
    const prev = [...(cur.hiddenVendorHardwarePackFiles ?? [])];
    let hidden = prev;
    if (body.subscribed) {
      hidden = hidden.filter((f) => f !== body.packFile);
    } else if (!hidden.includes(body.packFile)) {
      hidden = [...hidden, body.packFile];
    }
    const merged = mergeOrgSettings(org?.orgSettings, { hiddenVendorHardwarePackFiles: hidden });
    await prisma.org.update({ where: { id: user.orgId }, data: { orgSettings: merged } });
    res.json({ ok: true, hiddenVendorHardwarePackFiles: hidden });
  })
);

/** Lightweight pack list for the workspace Vendor store panel (counts + subscribe state). */
router.get(
  '/store-summary',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const org = await prisma.org.findUnique({
      where: { id: user.orgId },
      select: { orgSettings: true },
    });
    const s = parseOrgSettings(org?.orgSettings);
    const hidden = new Set(s.hiddenVendorHardwarePackFiles ?? []);
    const pins = s.pinnedVendorHardware;
    const basePacks = filterByPins(await loadAll(), pins);
    const packs = await mergeActiveDbPacks(user.orgId, basePacks);
    const files = packs.map((p) => p.file).filter((f): f is string => !!f);
    const [caches, actives] = await Promise.all([
      files.length
        ? prisma.vendorRegistryManifestCache.findMany({ where: { packFile: { in: files } } })
        : Promise.resolve([]),
      files.length
        ? prisma.vendorPackVersion.findMany({
            where: { orgId: user.orgId, active: true, packId: { in: files } },
            select: { packId: true, version: true },
          })
        : Promise.resolve([]),
    ]);
    const cMap = new Map(caches.map((c) => [c.packFile, c]));
    const aMap = new Map(actives.map((a) => [a.packId, a.version]));
    res.setHeader('Cache-Control', 'private, max-age=30');
    res.json({
      packs: packs.map((p) => {
        const f = p.file;
        const c = f ? cMap.get(f) : undefined;
        const applied = f ? aMap.get(f) : undefined;
        const remoteOk = Boolean(c && !c.lastError && c.version !== '-');
        const updateAvailable = Boolean(remoteOk && c && applied !== c.version);
        return {
          file: p.file,
          vendor: p.vendor,
          itemCount: p.items.length,
          updated: p.updated ?? null,
          subscribed: p.file ? !hidden.has(p.file) : true,
          registryRemoteVersion: remoteOk && c ? c.version : null,
          orgAppliedVersion: applied ?? null,
          updateAvailable,
        };
      }),
      pinned: !!(pins && pins.length > 0),
    });
  })
);

export default router;
