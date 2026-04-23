import { Router } from 'express';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateParams } from '../../middleware/validate.js';
import { prisma } from '../../db.js';
import { Unauthorized, NotFound } from '../../errors.js';
import { parseOrgSettings } from '../../services/org-settings.service.js';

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
    const pins = parseOrgSettings(org?.orgSettings).pinnedVendorHardware;
    const packs = filterByPins(await loadAll(), pins);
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
    const pins = parseOrgSettings(org?.orgSettings).pinnedVendorHardware;
    const packs = filterByPins(await loadAll(), pins);
    res.json({ items: packs, pinned: !!(pins && pins.length > 0) });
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
    const pins = parseOrgSettings(org?.orgSettings).pinnedVendorHardware;
    const packs = filterByPins(await loadAll(), pins);
    const flat = packs.flatMap((p) =>
      p.items.map((it) => ({ ...it, vendor: p.vendor, packFile: p.file }))
    );
    res.json({ items: flat, pinned: !!(pins && pins.length > 0) });
  })
);

export default router;
