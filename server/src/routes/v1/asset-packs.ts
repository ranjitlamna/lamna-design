import { Router } from 'express';
import { z } from 'zod';
import { ASSET_PACKS, findAssetPack } from '@lamna/parametric';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateParams } from '../../middleware/validate.js';
import { Unauthorized, NotFound } from '../../errors.js';
import { requireRole } from '../../middleware/auth.js';
import { prisma } from '../../db.js';
import { mergeOrgSettings, parseOrgSettings } from '../../services/org-settings.service.js';
import { findListedAssetPack, listAllAssetPacks, fetchSignedAssetPackManifest, remoteManifestPackIds } from '../../services/asset-pack-registry.service.js';
import { BadRequest } from '../../errors.js';

const router = Router();
router.use(requireRole('designer'));

const PackIdParam = z.object({ id: z.string().min(1).max(128) });

async function readSubscriptions(orgId: string): Promise<string[]> {
  const org = await prisma.org.findUnique({ where: { id: orgId }, select: { orgSettings: true } });
  return parseOrgSettings(org?.orgSettings).subscribedAssetPackIds ?? [];
}

async function writeSubscriptions(orgId: string, ids: string[]): Promise<string[]> {
  const org = await prisma.org.findUnique({ where: { id: orgId }, select: { orgSettings: true } });
  const merged = mergeOrgSettings(org?.orgSettings, { subscribedAssetPackIds: ids });
  await prisma.org.update({ where: { id: orgId }, data: { orgSettings: merged } });
  return ids;
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    if (!req.user) throw Unauthorized();
    const subscribed = await readSubscriptions(req.user.orgId);
    const all = await listAllAssetPacks();
    const remoteManifest = await remoteManifestPackIds();
    res.json({
      items: all.map((p) => ({
        id: p.id,
        name: p.name,
        vendor: p.vendor,
        description: p.description,
        category: p.category,
        itemCount: p.items.length,
        approxSizeMb: p.approxSizeMb,
        subscribed: subscribed.includes(p.id),
        source: ASSET_PACKS.some((b) => b.id === p.id) ? 'builtin' : 'registry',
        hasRemoteManifest: remoteManifest.has(p.id),
      })),
    });
  })
);

router.get(
  '/subscriptions',
  asyncHandler(async (req, res) => {
    if (!req.user) throw Unauthorized();
    const subscribed = await readSubscriptions(req.user.orgId);
    res.json({ subscribed });
  })
);

router.post(
  '/:id/subscribe',
  validateParams(PackIdParam),
  asyncHandler(async (req, res) => {
    if (!req.user) throw Unauthorized();
    const { id } = PackIdParam.parse(req.params);
    const all = await listAllAssetPacks();
    if (!findListedAssetPack(id, all)) throw NotFound(`Asset pack not found: ${id}`);
    const cur = await readSubscriptions(req.user.orgId);
    const next = cur.includes(id) ? cur : [...cur, id];
    await writeSubscriptions(req.user.orgId, next);
    res.json({ ok: true, subscribed: next });
  })
);

router.delete(
  '/:id/subscribe',
  validateParams(PackIdParam),
  asyncHandler(async (req, res) => {
    if (!req.user) throw Unauthorized();
    const { id } = PackIdParam.parse(req.params);
    const cur = await readSubscriptions(req.user.orgId);
    const next = cur.filter((x) => x !== id);
    await writeSubscriptions(req.user.orgId, next);
    res.json({ ok: true, subscribed: next });
  })
);

/** Fetch verified remote manifest for a registry pack (signed when key configured). */
router.get(
  '/:id/manifest',
  validateParams(PackIdParam),
  asyncHandler(async (req, res) => {
    if (!req.user) throw Unauthorized();
    const { id } = PackIdParam.parse(req.params);
    const all = await listAllAssetPacks();
    if (!findListedAssetPack(id, all)) throw NotFound(`Asset pack not found: ${id}`);
    if (ASSET_PACKS.some((b) => b.id === id)) {
      const pack = findAssetPack(id)!;
      res.json({
        schemaVersion: 1,
        packId: pack.id,
        name: pack.name,
        vendor: pack.vendor,
        source: 'builtin',
        items: pack.items,
      });
      return;
    }
    try {
      const manifest = await fetchSignedAssetPackManifest(id);
      res.json({ ...manifest, source: 'remote', verified: true });
    } catch (err) {
      throw BadRequest((err as Error).message);
    }
  })
);

export default router;
