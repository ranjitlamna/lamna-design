import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import path from 'node:path';
import fs from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { CatalogItemSchema, MetalDrawerProfileSchema, ModuleTypeSchema } from '@lamna/types';
import {
  BUILTIN_CATALOG,
  manufacturerMetalDrawers,
  mergeCatalogTaxonomy,
  categoryLabelsFromTaxonomy,
} from '@lamna/parametric';
import type { CatalogTaxonomyOverlay } from '@lamna/parametric';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { requireRole } from '../../middleware/auth.js';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../db.js';
import { env } from '../../config/env.js';
import { BadRequest, Forbidden, NotFound, PayloadTooLarge, Unauthorized, UnprocessableEntity } from '../../errors.js';
import * as audit from '../../services/audit.service.js';
import { parseOrgSettings } from '../../services/org-settings.service.js';
import {
  applyChannelContextToCatalogApiRows,
  resolveCatalogChannelContext,
} from '../../services/catalog-channel.service.js';
import { convertSketchupOrBlendToGlb } from '../../services/asset-convert.service.js';
import { normalizeCompressedFurnitureGlb, renderableFurnitureGlb } from '../../lib/compressed-furniture-glb.js';
import { catalogItemVisibleToUser, deriveCatalogScope } from '../../lib/catalogScope.js';
import { designContainsPersonalModel, personalModelFile, personalModelPrefix } from '../../lib/personal-model.js';

const router = Router();
router.get('/personal-models/:filename', asyncHandler(async (req, res) => {
  const user = req.user;
  if (!user) throw Unauthorized();
  const filename = req.params.filename!;
  if (!/^[a-f\d-]{36}\.glb$/i.test(filename)) throw NotFound();
  const modelUrl = personalModelPrefix + filename;
  const asset = await prisma.catalogItem.findFirst({where:{orgId:user.orgId, modelUrl}, select:{id:true, ownerUserId:true, promotedToOrgCatalog:true}});
  if (!asset) throw NotFound();
  if (user.id !== asset.ownerUserId && !asset.promotedToOrgCatalog) {
    if (typeof req.query.designId !== 'string') throw NotFound();
    const design = await prisma.design.findFirst({where:{id:req.query.designId, orgId:user.orgId},
      select:{currentVersion:{select:{state:true}}}});
    if (!design?.currentVersion || !designContainsPersonalModel(JSON.parse(design.currentVersion.state), asset.id, modelUrl)) throw NotFound();
  }
  res.set('Cache-Control','private, no-store').type('model/gltf-binary');
  res.sendFile(await renderableFurnitureGlb(personalModelFile(filename)), {dotfiles:'allow', cacheControl:false});
}));
const IdParam = z.object({ id: z.string().min(1).max(128) });

const CatalogDomainQuery = z.enum(['module', 'hardware', 'finish', 'core', 'shutter']);

const CATALOG_SCOPE_KEYS = ['default', 'org', 'personal', 'vendor'] as const;
type CatalogScopeKey = (typeof CATALOG_SCOPE_KEYS)[number];

const CatalogListQuery = z.object({
  channel: z.string().max(64).optional(),
  region: z.string().max(64).optional(),
  /** BI-C3 — explicit sales channel id (wins over `channel` slug when resolving). */
  salesChannelId: z.string().min(1).max(128).optional(),
  /** BI-C3 — when set, design then project sales-channel defaults apply before org defaults. */
  designId: z.string().min(1).max(128).optional(),
  /** When set, only DB rows in this domain are returned; built-ins are omitted except for `module`. */
  domain: CatalogDomainQuery.optional(),
  /** Admin-only: return every catalog row without channel/region filtering. */
  admin: z.enum(['all']).optional(),
  /** BI-C4 — comma-separated subset of `default,org,personal,vendor`; omit = all scopes. */
  scopes: z.string().max(120).optional(),
  /** X3 — optional branch filter; omit = org-wide. */
  businessUnitId: z.string().min(1).max(128).optional(),
});

function parseScopesQueryParam(raw: string | undefined): Set<CatalogScopeKey> | null {
  if (!raw?.trim()) return null;
  const parts = raw
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const allow = new Set<string>(CATALOG_SCOPE_KEYS);
  const out = new Set<CatalogScopeKey>();
  for (const p of parts) {
    if (allow.has(p)) out.add(p as CatalogScopeKey);
  }
  if (out.size === 0 || out.size === CATALOG_SCOPE_KEYS.length) return null;
  return out;
}

function filterCatalogItemsByScopes<T extends { scope?: CatalogScopeKey }>(
  items: T[],
  scopeSet: Set<CatalogScopeKey> | null
): T[] {
  if (!scopeSet) return items;
  return items.filter((it) => scopeSet.has(it.scope ?? 'default'));
}

const ROLE_RANK: Record<string, number> = {
  member: 0,
  production: 1,
  designer: 2,
  admin: 3,
  owner: 4,
};

function maxRoleRank(roles: string[] | undefined): number {
  return Math.max(0, ...(roles ?? ['member']).map((r) => ROLE_RANK[r] ?? 0));
}

const MatrixRowSchema = z.object({
  channel: z.string().min(1).max(64),
  region: z.string().max(64).optional(),
  /** Infurnia-style price field inside a channel (list, dealer, msp, …). */
  priceField: z.string().max(64).optional(),
  price: z.coerce.number().nonnegative().max(1e12),
});

const ChannelPriceMatrixSchema = z.array(MatrixRowSchema).max(100).optional();

const ChannelOverrideEntrySchema = z.object({
  channelId: z.string().min(1).max(128),
  priceMinor: z.number().int().min(0).max(1_000_000_000).optional(),
  visible: z.boolean().optional(),
});
const ChannelOverridesSchema = z.array(ChannelOverrideEntrySchema).max(50).optional();

const CatalogSubGroupLeafSchema = z.object({
  slug: z.string().min(1).max(64).regex(/^[a-z0-9][a-z0-9_-]*$/),
  label: z.string().min(1).max(120),
  order: z.coerce.number().int().min(0).max(10_000).optional(),
});

const CatalogCategoryLeafSchema = z.object({
  slug: z.string().min(1).max(64).regex(/^[a-z0-9][a-z0-9_-]*$/),
  label: z.string().min(1).max(120),
  groups: z.array(CatalogSubGroupLeafSchema).max(40).optional(),
});

const CatalogSectionSchema = z.object({
  slug: z.string().min(1).max(64).regex(/^[a-z0-9][a-z0-9_-]*$/),
  label: z.string().min(1).max(120),
  icon: z.string().max(64).optional(),
  categories: z.array(CatalogCategoryLeafSchema).min(1).max(120),
});

const CatalogGroupSchema = z.object({
  slug: z.string().min(1).max(64).regex(/^[a-z0-9][a-z0-9_-]*$/),
  label: z.string().min(1).max(120),
  icon: z.string().max(64).optional(),
  catalogDomain: CatalogDomainQuery.optional(),
  sections: z.array(CatalogSectionSchema).min(1).max(40),
});

/** No `.strict()` — tolerate unknown keys in DB JSON so GET merge does not silently drop overlays. */
const PutCatalogTaxonomySchema = z.object({
  appendGroups: z.array(CatalogGroupSchema).max(24).optional(),
  extendGroups: z
    .array(
      z.object({
        groupSlug: z.string().min(1).max(64),
        appendSections: z.array(CatalogSectionSchema).min(1).max(20),
      })
    )
    .max(32)
    .optional(),
});

const GLOBAL_CATALOG_SETTINGS_ID = 'default';

const HiddenBuiltInsArraySchema = z.array(z.string().min(1).max(128)).max(2000);

function parseHiddenBuiltIns(raw: string | null | undefined): string[] {
  if (!raw?.trim()) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    const r = HiddenBuiltInsArraySchema.safeParse(v);
    return r.success ? Array.from(new Set(r.data)) : [];
  } catch {
    return [];
  }
}

function parseCatalogTaxonomyJson(raw: string | null | undefined): CatalogTaxonomyOverlay | null {
  if (!raw?.trim()) return null;
  try {
    const v = JSON.parse(raw) as unknown;
    const r = PutCatalogTaxonomySchema.safeParse(v);
    return r.success ? (r.data as CatalogTaxonomyOverlay) : null;
  } catch {
    return null;
  }
}

function stringifyPriceMatrix(
  rows: z.infer<typeof ChannelPriceMatrixSchema> | undefined
): string | null {
  if (!rows || rows.length === 0) return null;
  const norm = rows.map((r) => ({
    channel: r.channel,
    region: r.region?.trim() ?? '',
    ...(r.priceField?.trim() ? { priceField: r.priceField.trim() } : {}),
    price: r.price,
  }));
  return JSON.stringify(norm);
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024 },
});

const PlacementDefaultsInner = z
  .object({
    defaultFaceFinish: z
      .object({
        front: z.string().max(120).optional(),
        back: z.string().max(120).optional(),
        left: z.string().max(120).optional(),
        right: z.string().max(120).optional(),
        top: z.string().max(120).optional(),
        bottom: z.string().max(120).optional(),
      })
      .partial()
      .optional(),
    defaultEdgeBands: z
      .object({
        front: z.string().max(64).optional(),
        back: z.string().max(64).optional(),
        left: z.string().max(64).optional(),
        right: z.string().max(64).optional(),
      })
      .partial()
      .optional(),
    decorKind: CatalogItemSchema.shape.decorKind,
    supplierVariants: CatalogItemSchema.shape.supplierVariants,
    supplierSupportGrid: CatalogItemSchema.shape.supplierSupportGrid,
    defaultDrawerHeight: CatalogItemSchema.shape.defaultDrawerHeight,
    purchasingStatus: z.enum(['qualified', 'unresolved', 'retired']).optional(),
  })
  .strict();

const CreateCatalogItemSchema = z.object({
  name: z.string().min(1).max(200),
  type: ModuleTypeSchema,
  domain: CatalogDomainQuery.optional(),
  brandId: z.string().min(1).max(128).optional(),
  skuCode: z.string().max(80).optional(),
  description: z.string().max(8000).optional(),
  catalogGroupSlug: z.string().max(64).optional(),
  sortOrder: z.coerce.number().int().min(0).max(1_000_000).optional(),
  defaultWidth: z.coerce.number().int().positive().max(100_000),
  defaultHeight: z.coerce.number().int().positive().max(100_000),
  defaultDepth: z.coerce.number().int().positive().max(100_000),
  defaultThick: z.coerce.number().int().positive().max(1000),
  defaultShelves: z.coerce.number().int().min(0).max(50).default(0),
  defaultDrawers: z.coerce.number().int().min(0).max(50).default(0),
  /** Optional JSON string `{ defaultFaceFinish?, defaultEdgeBands? }` for drop-time merge. */
  placementDefaults: z.string().max(4000).optional(),
  catalogChannels: z.array(z.string().max(64)).max(50).optional(),
  catalogRegions: z.array(z.string().max(64)).max(50).optional(),
  listPrice: z.coerce.number().nonnegative().max(1e12).optional(),
  channelPriceMatrix: ChannelPriceMatrixSchema.optional(),
  channelOverrides: ChannelOverridesSchema.optional(),
  category: z.string().max(60).optional(),
  subCategory: z.string().max(80).optional(),
});

/** Same as create, but CSV/API bulk may send `brandSlug` instead of `brandId`. */
const BulkCatalogItemSchema = CreateCatalogItemSchema.omit({ brandId: true }).extend({
  brandSlug: z.string().max(64).optional(),
});

const BulkCatalogBodySchema = z.object({
  items: z.array(BulkCatalogItemSchema).min(1).max(300),
});

const PatchCatalogItemSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  domain: CatalogDomainQuery.optional().nullable(),
  brandId: z.string().min(1).max(128).optional().nullable(),
  skuCode: z.string().max(80).optional().nullable(),
  description: z.string().max(8000).optional().nullable(),
  catalogGroupSlug: z.string().max(64).optional().nullable(),
  sortOrder: z.coerce.number().int().min(0).max(1_000_000).optional().nullable(),
  category: z.string().max(60).optional().nullable(),
  subCategory: z.string().max(80).optional().nullable(),
  catalogChannels: z.array(z.string().max(64)).max(50).optional().nullable(),
  catalogRegions: z.array(z.string().max(64)).max(50).optional().nullable(),
  listPrice: z.coerce.number().nonnegative().max(1e12).optional().nullable(),
  channelPriceMatrix: ChannelPriceMatrixSchema.optional().nullable(),
  channelOverrides: ChannelOverridesSchema.optional().nullable(),
  /** BI-C4 — admin only: widen a personal custom-module SKU to org scope. */
  promotedToOrgCatalog: z.boolean().optional(),
  /** `qualified` clears the block. `unresolved` and `retired` refuse a new placement. */
  purchasingStatus: z.enum(['qualified', 'unresolved', 'retired']).nullable().optional(),
});

function validateFurnitureGlb(bytes: Buffer) {
  try {
    if (bytes.toString('ascii', 0, 4) !== 'glTF' || bytes.readUInt32LE(4) !== 2 ||
        bytes.readUInt32LE(8) !== bytes.length || bytes.readUInt32LE(16) !== 0x4e4f534a) throw Error();
    const end = 20 + bytes.readUInt32LE(12);
    if (end > bytes.length || end - 20 > 32 * 1024 * 1024) throw Error();
    const doc = JSON.parse(bytes.toString('utf8', 20, end));
    if (!doc.meshes?.length || doc.skins?.length || doc.animations?.length || doc.cameras?.length ||
      doc.extensionsUsed?.includes('KHR_lights_punctual') ||
      [...(doc.buffers ?? []), ...(doc.images ?? [])].some(asset => asset.uri && !asset.uri.startsWith('data:'))) throw Error();
    const variants = doc.extensions?.KHR_materials_variants?.variants?.map((v: { name: string }) => v.name);
    return CatalogItemSchema.shape.supplierVariants.parse(variants);
  } catch {
    throw BadRequest('Furniture requires a static GLB with embedded geometry and textures. Remove lights, cameras, rigs and external files before uploading.');
  }
}

function parsePlacementDefaultsJson(raw: string | undefined): string | null {
  if (!raw?.trim()) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    throw BadRequest('placementDefaults must be valid JSON');
  }
  const r = PlacementDefaultsInner.safeParse(parsed);
  if (!r.success) {
    throw BadRequest('placementDefaults: invalid shape (expect defaultFaceFinish / defaultEdgeBands partials)');
  }
  const ff = r.data.defaultFaceFinish;
  const eb = r.data.defaultEdgeBands;
  const hasFf = ff && Object.keys(ff).length > 0;
  const hasEb = eb && Object.keys(eb).length > 0;
  const purchasingStatus = r.data.purchasingStatus && r.data.purchasingStatus !== 'qualified'
    ? r.data.purchasingStatus
    : undefined;
  if (!hasFf && !hasEb && !purchasingStatus && !r.data.decorKind && r.data.defaultDrawerHeight === undefined) return null;
  return JSON.stringify({
    ...(r.data.defaultDrawerHeight !== undefined && { defaultDrawerHeight: r.data.defaultDrawerHeight }),
    ...(r.data.decorKind && { decorKind: r.data.decorKind }),
    ...(r.data.decorKind === 'sofa' && r.data.supplierSupportGrid && { supplierSupportGrid: r.data.supplierSupportGrid }),
    ...(hasFf ? { defaultFaceFinish: ff } : {}),
    ...(hasEb ? { defaultEdgeBands: eb } : {}),
    ...(purchasingStatus ? { purchasingStatus } : {}),
  });
}

function withPurchasingStatus(raw: string | null, status: 'qualified' | 'unresolved' | 'retired' | null): string | null {
  let parsed: unknown = {};
  if (raw) {
    try {
      parsed = JSON.parse(raw) as unknown;
    } catch {
      parsed = {};
    }
  }
  const current = PlacementDefaultsInner.safeParse(parsed);
  const base = current.success ? { ...current.data } : {};
  if (status === null || status === 'qualified') delete base.purchasingStatus;
  else base.purchasingStatus = status;
  return parsePlacementDefaultsJson(JSON.stringify(base));
}

function stringifyJsonArray(arr: string[] | undefined): string | null {
  if (!arr || arr.length === 0) return null;
  return JSON.stringify(arr);
}

function parseJsonStringArray(raw: string | null | undefined): string[] | undefined {
  if (!raw?.trim()) return undefined;
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return undefined;
    return v.filter((x): x is string => typeof x === 'string');
  } catch {
    return undefined;
  }
}

function parsePriceMatrix(
  raw: string | null | undefined
): Array<{ channel: string; region: string; price: number; priceField?: string }> {
  if (!raw?.trim()) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return [];
    const r = ChannelPriceMatrixSchema.safeParse(v);
    if (!r.success || !r.data) return [];
    return r.data.map((row) => ({
      channel: row.channel,
      region: row.region?.trim() ?? '',
      ...(row.priceField?.trim() ? { priceField: row.priceField.trim() } : {}),
      price: row.price,
    }));
  } catch {
    return [];
  }
}

function catalogItemMatchesChannelRegion(
  row: { catalogChannels: string | null; catalogRegions: string | null },
  channel: string | undefined,
  region: string | undefined
): boolean {
  const ch = parseJsonStringArray(row.catalogChannels ?? undefined);
  const rg = parseJsonStringArray(row.catalogRegions ?? undefined);
  if (ch && ch.length > 0) {
    if (!channel || !ch.includes(channel)) return false;
  }
  if (rg && rg.length > 0) {
    if (!region || !rg.includes(region)) return false;
  }
  return true;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function catalogRowToApi(row: any) {
  const {
    placementDefaults: rawDefaults,
    moduleParametersJson: rawModParams,
    publishedCutlistJson: rawPubCut,
    publishedPanelsRawJson: rawPubRaw,
    orgId: _orgId,
    createdAt: _c,
    updatedAt: _u,
    catalogChannels: rawCh,
    catalogRegions: rawRg,
    catalogPriceMatrix: rawMx,
    brand: brandJoin,
    promotedToOrgCatalog: rawPromoted,
    ...rest
  } = row;
  const out: Record<string, unknown> = { ...rest };
  if (brandJoin && typeof brandJoin === 'object') {
    out.brand = { id: brandJoin.id, slug: brandJoin.slug, name: brandJoin.name };
  }
  const ch = parseJsonStringArray(rawCh ?? undefined);
  const rg = parseJsonStringArray(rawRg ?? undefined);
  if (ch && ch.length > 0) out.catalogChannels = ch;
  if (rg && rg.length > 0) out.catalogRegions = rg;
  const mx = parsePriceMatrix(rawMx ?? undefined);
  if (mx.length > 0) out.channelPriceMatrix = mx;
  if (rawDefaults && typeof rawDefaults === 'string') {
    try {
      const parsed = JSON.parse(rawDefaults) as unknown;
      const r = PlacementDefaultsInner.safeParse(parsed);
      if (r.success) {
        if (r.data.defaultFaceFinish && Object.keys(r.data.defaultFaceFinish).length > 0) {
          out.defaultFaceFinish = r.data.defaultFaceFinish;
        }
        if (r.data.defaultEdgeBands && Object.keys(r.data.defaultEdgeBands).length > 0) {
          out.defaultEdgeBands = r.data.defaultEdgeBands;
        }
        if (r.data.defaultDrawerHeight !== undefined) out.defaultDrawerHeight = r.data.defaultDrawerHeight;
        if (r.data.supplierVariants) out.supplierVariants = r.data.supplierVariants;
        if (r.data.decorKind) out.decorKind = r.data.decorKind;
        if (r.data.decorKind === 'sofa' && r.data.supplierSupportGrid) out.supplierSupportGrid = r.data.supplierSupportGrid;
        if (r.data.purchasingStatus) out.purchasingStatus = r.data.purchasingStatus;
      }
    } catch {
      // ignore corrupt JSON
    }
  }
  if (rawModParams && typeof rawModParams === 'string') {
    try {
      const parsed = JSON.parse(rawModParams) as unknown;
      if (Array.isArray(parsed) && parsed.length > 0) out.moduleParameters = parsed;
    } catch {
      // ignore
    }
  }
  if (rawPubCut && typeof rawPubCut === 'string') {
    try {
      const parsed = JSON.parse(rawPubCut) as unknown;
      if (Array.isArray(parsed) && parsed.length > 0) out.publishedCustomCutlist = parsed;
    } catch {
      // ignore
    }
  }
  if (rawPubRaw && typeof rawPubRaw === 'string') {
    try {
      const parsed = JSON.parse(rawPubRaw) as unknown;
      if (Array.isArray(parsed) && parsed.length > 0) out.publishedCustomPanelsRaw = parsed;
    } catch {
      // ignore
    }
  }
  delete out.moduleParametersJson;
  delete out.publishedCutlistJson;
  delete out.publishedPanelsRawJson;
  const scope = deriveCatalogScope({
    orgId: row.orgId ?? null,
    customModuleId: row.customModuleId ?? null,
    promotedToOrgCatalog: Boolean(rawPromoted),
    ownerUserId: row.ownerUserId ?? null,
  });
  if (!out.category && row.customModuleId) out.category = 'custom-cabinets';
  out.scope = scope;
  out.promotedToOrgCatalog = Boolean(rawPromoted);
  return out;
}

// Profile rows are shared platform catalogue hardware, with no org or channel binding.
const METAL_PROFILE_GROUP = 'metal-drawer-profile';

function requireHardwareCatalogPublisher(userId: string) {
  if (!env.HARDWARE_CATALOG_PUBLISHER_IDS.split(',').some(id => id.trim() === userId)) {
    throw Forbidden('Shared hardware can only be published by an authorized developer.');
  }
}
router.get('/metal-drawer-profiles', asyncHandler(async (req, res) => {
  if (!req.user) throw Unauthorized();
  const rows = await prisma.catalogItem.findMany({
    where: { orgId: null, domain: 'hardware', catalogGroupSlug: METAL_PROFILE_GROUP },
    select: { id: true, placementDefaults: true }, orderBy: { name: 'asc' },
  });
  res.json({ items: rows.flatMap(row => {
    try {
      const parsed = MetalDrawerProfileSchema.safeParse(JSON.parse(row.placementDefaults ?? '{}').metalDrawerProfile);
      return parsed.success ? [{ id: row.id, profile: parsed.data }] : [];
    } catch { return []; }
  }) });
}));

router.post('/metal-drawer-profiles', requireRole('designer'), validateBody(MetalDrawerProfileSchema),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const profile = MetalDrawerProfileSchema.parse(req.body);
    requireHardwareCatalogPublisher(user.id);
    const keyFor = (brand: string, sku: string) => brand.normalize('NFKD').replace(/\p{M}/gu, '')
      .toLowerCase().replace(/\s+/g, ' ') + ':' + sku.normalize('NFKC').toUpperCase().replace(/\s+/g, '');
    const code = keyFor(profile.brand, profile.sku);
    if (manufacturerMetalDrawers.some(entry => keyFor(entry.profile.brand, entry.profile.sku) === code)) {
      res.status(409).json({ error: 'This article already has a manufacturer profile in Lamna Design.' });
      return;
    }
    const id = 'metal-profile-' + createHash('sha256').update(code).digest('hex').slice(0, 32);
    // First submission remains immutable so existing designs can keep their exact source data.
    const inserted = await prisma.catalogItem.createMany({ data: [{
      id, orgId: null, domain: 'hardware', type: 'base', category: 'hw-slide', catalogGroupSlug: METAL_PROFILE_GROUP,
      name: profile.brand + ' ' + profile.name, skuCode: profile.sku, description: profile.source,
      defaultWidth: Math.ceil(profile.clearWidth), defaultHeight: Math.ceil(profile.clearHeight),
      defaultDepth: Math.ceil(profile.depth), defaultThick: Math.ceil(profile.thickness),
      placementDefaults: JSON.stringify({ metalDrawerProfile: profile }),
    }], skipDuplicates: true });
    if (!inserted.count) { res.status(409).json({ error: 'This brand and article already has a shared metal drawer profile.' }); return; }
    await audit.record({ orgId: user.orgId, actorId: user.id, action: 'global.metalDrawerProfile.create',
      subjectType: 'CatalogItem', subjectId: id, meta: { brand: profile.brand, sku: profile.sku } });
    res.status(201).json({ id, profile });
  })
);

router.get(
  '/taxonomy',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const row = await prisma.globalCatalogSettings.findUnique({
      where: { id: GLOBAL_CATALOG_SETTINGS_ID },
      select: { catalogTaxonomy: true },
    });
    const overlay = parseCatalogTaxonomyJson(row?.catalogTaxonomy ?? undefined);
    const taxonomy = mergeCatalogTaxonomy(overlay);
    const categoryLabels = categoryLabelsFromTaxonomy(taxonomy);
    res.json({ overlay, taxonomy, categoryLabels });
  })
);

router.put(
  '/taxonomy',
  requireRole('designer'),
  validateBody(PutCatalogTaxonomySchema),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = PutCatalogTaxonomySchema.parse(req.body);
    const hasAny =
      (body.appendGroups && body.appendGroups.length > 0) ||
      (body.extendGroups && body.extendGroups.length > 0);
    const json = hasAny ? JSON.stringify(body) : null;
    await prisma.globalCatalogSettings.upsert({
      where: { id: GLOBAL_CATALOG_SETTINGS_ID },
      create: { id: GLOBAL_CATALOG_SETTINGS_ID, catalogTaxonomy: json },
      update: { catalogTaxonomy: json },
    });
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'global.catalogTaxonomy.update',
      subjectType: 'GlobalCatalogSettings',
      subjectId: GLOBAL_CATALOG_SETTINGS_ID,
      meta: { hasAppend: Boolean(body.appendGroups?.length), hasExtend: Boolean(body.extendGroups?.length) },
    });
    const taxonomy = mergeCatalogTaxonomy(hasAny ? (body as CatalogTaxonomyOverlay) : null);
    res.json({
      overlay: hasAny ? (body as CatalogTaxonomyOverlay) : null,
      taxonomy,
      categoryLabels: categoryLabelsFromTaxonomy(taxonomy),
    });
  })
);

router.get(
  '/sales-channels',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const rows = await prisma.salesChannel.findMany({
      where: { orgId: user.orgId },
      orderBy: [{ name: 'asc' }],
    });
    res.json({
      items: rows.map((r) => ({
        id: r.id,
        orgId: r.orgId,
        name: r.name,
        regionCode: r.regionCode,
        currencyCode: r.currencyCode,
        slug: r.slug,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      })),
    });
  })
);

router.get(
  '/',
  validateQuery(CatalogListQuery),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const q = CatalogListQuery.parse(req.query);
    const org = await prisma.org.findUnique({
      where: { id: user.orgId },
      select: { orgSettings: true },
    });
    const adminAll = q.admin === 'all';
    if (adminAll && maxRoleRank(user.roles) < 3) {
      throw Forbidden('admin=all requires admin role');
    }
    const ctx = await resolveCatalogChannelContext(user.orgId, org?.orgSettings, {
      querySalesChannelId: q.salesChannelId,
      queryChannelSlug: q.channel,
      queryRegion: q.region,
      designId: q.designId,
    });
    const scopeSet = parseScopesQueryParam(q.scopes);
    const channel = ctx.channelSlug;
    const region = ctx.region;
    const domainFilter = q.domain;
    /** Global SKUs (`orgId` null) plus this org’s published rows — never another org’s private catalog. */
    const catalogWhere = {
      ...(domainFilter ? { domain: domainFilter } : {}),
      OR: [{ orgId: null }, { orgId: user.orgId }],
    };
    const items = await prisma.catalogItem.findMany({
      where: catalogWhere,
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: { brand: { select: { id: true, slug: true, name: true } } },
    });
    const channelFiltered = adminAll
      ? items
      : items.filter((row) => (row.orgId === null && row.domain === 'hardware') ||
        catalogItemMatchesChannelRegion(row, channel, region));
    const buFiltered = q.businessUnitId
      ? channelFiltered.filter((row) => !row.businessUnitId || row.businessUnitId === q.businessUnitId)
      : channelFiltered;
    const filtered = adminAll
      ? buFiltered
      : buFiltered.filter((row) => catalogItemVisibleToUser(row, user.id));
    // Built-in catalogue is **open** — every org sees the same ~470+ cabinets
    // / decor / appliance entries without seeding the DB. DB-backed SKUs are
    // platform-global (`orgId` null); they win on id collision vs built-ins when
    // the same `built-in:*` id is reused.
    let orgPayload = filtered.map((row) => catalogRowToApi(row)) as Record<string, unknown>[];
    orgPayload = applyChannelContextToCatalogApiRows(orgPayload, ctx);
    for (const row of orgPayload) {
      delete row.channelOverrides;
    }
    const haveIds = new Set<string>(
      orgPayload.map((r) => (r as { id?: string }).id ?? '').filter(Boolean)
    );
    // Apply the platform-wide hidden-builtins list (admin can request `?admin=all` to see everything).
    const settingsRow = await prisma.globalCatalogSettings.findUnique({
      where: { id: GLOBAL_CATALOG_SETTINGS_ID },
      select: { hiddenBuiltIns: true },
    });
    const hidden = adminAll ? new Set<string>() : new Set(parseHiddenBuiltIns(settingsRow?.hiddenBuiltIns));
    const builtins = BUILTIN_CATALOG
      .filter((item) => !domainFilter || (item.domain ?? 'module') === domainFilter)
      .filter((item) => !haveIds.has(item.id ?? '') && !hidden.has(item.id ?? ''))
      .map((item) => ({
        ...item,
        builtIn: true as const,
        domain: item.domain ?? 'module',
        scope: 'default' as const,
      }));
    const merged = filterCatalogItemsByScopes([...orgPayload, ...builtins], scopeSet);
    res.json({
      items: merged,
      filter: {
        channel: channel ?? null,
        region: region ?? null,
        salesChannel: ctx.salesChannel,
        adminAll,
        domain: domainFilter ?? null,
        scopes: scopeSet ? [...scopeSet] : null,
        businessUnitId: q.businessUnitId ?? null,
      },
    });
  })
);

router.get(
  '/hidden-builtins',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const row = await prisma.globalCatalogSettings.findUnique({
      where: { id: GLOBAL_CATALOG_SETTINGS_ID },
      select: { hiddenBuiltIns: true },
    });
    res.json({ ids: parseHiddenBuiltIns(row?.hiddenBuiltIns) });
  })
);

router.put(
  '/hidden-builtins',
  requireRole('designer'),
  validateBody(z.object({ ids: HiddenBuiltInsArraySchema })),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const ids = Array.from(new Set((req.body as { ids: string[] }).ids));
    const json = ids.length > 0 ? JSON.stringify(ids) : null;
    await prisma.globalCatalogSettings.upsert({
      where: { id: GLOBAL_CATALOG_SETTINGS_ID },
      create: { id: GLOBAL_CATALOG_SETTINGS_ID, hiddenBuiltIns: json },
      update: { hiddenBuiltIns: json },
    });
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'global.catalogHiddenBuiltIns.update',
      subjectType: 'GlobalCatalogSettings',
      subjectId: GLOBAL_CATALOG_SETTINGS_ID,
      meta: { count: ids.length },
    });
    res.json({ ids });
  })
);

const BrandIdParam = z.object({ brandId: z.string().min(1).max(128) });

function slugifyBrandName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

const BrandCreateSchema = z.object({
  name: z.string().min(1).max(120),
  slug: z.string().min(1).max(64).regex(/^[a-z0-9][a-z0-9_-]*$/).optional(),
  logoUrl: z.string().url().max(2000).optional(),
});

const BrandPatchSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  slug: z.string().min(1).max(64).regex(/^[a-z0-9][a-z0-9_-]*$/).optional(),
  logoUrl: z.string().url().max(2000).optional().nullable(),
});

router.get(
  '/brands',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const rows = await prisma.catalogBrand.findMany({ orderBy: { name: 'asc' } });
    res.json({ items: rows });
  })
);

router.post(
  '/brands',
  requireRole('designer'),
  validateBody(BrandCreateSchema),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = BrandCreateSchema.parse(req.body);
    const slug = body.slug?.trim() || slugifyBrandName(body.name);
    if (!slug) throw BadRequest('Invalid brand slug');
    const created = await prisma.catalogBrand.create({
      data: { name: body.name.trim(), slug, ...(body.logoUrl ? { logoUrl: body.logoUrl } : {}) },
    });
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'catalog.brand.create',
      subjectType: 'CatalogBrand',
      subjectId: created.id,
      meta: { slug: created.slug },
    });
    res.status(201).json(created);
  })
);

router.patch(
  '/brands/:brandId',
  requireRole('designer'),
  validateParams(BrandIdParam),
  validateBody(BrandPatchSchema),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const { brandId } = BrandIdParam.parse(req.params);
    const body = BrandPatchSchema.parse(req.body);
    const existing = await prisma.catalogBrand.findUnique({ where: { id: brandId } });
    if (!existing) throw NotFound('Brand not found');
    const updated = await prisma.catalogBrand.update({
      where: { id: brandId },
      data: {
        ...(body.name !== undefined ? { name: body.name.trim() } : {}),
        ...(body.slug !== undefined ? { slug: body.slug.trim() } : {}),
        ...(body.logoUrl !== undefined ? { logoUrl: body.logoUrl } : {}),
      },
    });
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'catalog.brand.update',
      subjectType: 'CatalogBrand',
      subjectId: updated.id,
    });
    res.json(updated);
  })
);

router.delete(
  '/brands/:brandId',
  requireRole('designer'),
  validateParams(BrandIdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const { brandId } = BrandIdParam.parse(req.params);
    const existing = await prisma.catalogBrand.findUnique({ where: { id: brandId } });
    if (!existing) throw NotFound('Brand not found');
    const inUse = await prisma.catalogItem.count({ where: { brandId } });
    if (inUse > 0) throw BadRequest('Cannot delete brand while catalog items reference it');
    await prisma.catalogBrand.delete({ where: { id: brandId } });
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'catalog.brand.delete',
      subjectType: 'CatalogBrand',
      subjectId: brandId,
    });
    res.status(204).end();
  })
);

router.post(
  '/bulk',
  requireRole('designer'),
  validateBody(BulkCatalogBodySchema),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const { items } = BulkCatalogBodySchema.parse(req.body);
    if (items.some(item => item.domain === 'hardware')) requireHardwareCatalogPublisher(user.id);
    const brands = await prisma.catalogBrand.findMany({ select: { id: true, slug: true } });
    const slugToId = new Map(brands.map((b) => [b.slug.toLowerCase(), b.id]));

    const rowErrors: { row: number; message: string }[] = [];
    const normalized: z.infer<typeof CreateCatalogItemSchema>[] = [];
    for (let i = 0; i < items.length; i++) {
      const raw = items[i]!;
      const { brandSlug, ...rest } = raw;
      let brandId: string | undefined;
      if (brandSlug?.trim()) {
        const id = slugToId.get(brandSlug.trim().toLowerCase());
        if (!id) {
          rowErrors.push({ row: i + 1, message: `Unknown brand slug: ${brandSlug}` });
          continue;
        }
        brandId = id;
      }
      const candidate = { ...rest, ...(brandId ? { brandId } : {}) };
      const parsed = CreateCatalogItemSchema.safeParse(candidate);
      if (!parsed.success) {
        rowErrors.push({
          row: i + 1,
          message: parsed.error.flatten().formErrors.join('; ') || 'Invalid row',
        });
        continue;
      }
      normalized.push(parsed.data);
    }
    if (rowErrors.length) {
      res.status(422).json({
        error: {
          code: 'BULK_VALIDATION',
          message: 'One or more rows failed validation',
          details: rowErrors,
        },
      });
      return;
    }

    const rows = await prisma.$transaction(
      normalized.map((body) => {
        const placementDefaults = parsePlacementDefaultsJson(body.placementDefaults);
        const catalogChannels = stringifyJsonArray(body.catalogChannels);
        const catalogRegions = stringifyJsonArray(body.catalogRegions);
        const catalogPriceMatrix = stringifyPriceMatrix(body.channelPriceMatrix);
        return prisma.catalogItem.create({
          data: {
            orgId: null,
            ownerUserId: user.id,
            name: body.name,
            type: body.type,
            domain: body.domain ?? 'module',
            ...(body.brandId ? { brandId: body.brandId } : {}),
            ...(body.skuCode?.trim() ? { skuCode: body.skuCode.trim() } : {}),
            ...(body.description?.trim() ? { description: body.description.trim() } : {}),
            ...(body.catalogGroupSlug?.trim() ? { catalogGroupSlug: body.catalogGroupSlug.trim() } : {}),
            ...(body.sortOrder !== undefined ? { sortOrder: body.sortOrder } : {}),
            defaultWidth: body.defaultWidth,
            defaultHeight: body.defaultHeight,
            defaultDepth: body.defaultDepth,
            defaultThick: body.defaultThick,
            defaultShelves: body.defaultShelves,
            defaultDrawers: body.defaultDrawers,
            placementDefaults,
            catalogChannels,
            catalogRegions,
            catalogPriceMatrix,
            ...(body.listPrice !== undefined ? { listPrice: body.listPrice } : {}),
            ...(body.category !== undefined ? { category: body.category } : {}),
            ...(body.subCategory !== undefined ? { subCategory: body.subCategory } : {}),
          },
        });
      })
    );

    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'catalog.bulk_create',
      subjectType: 'CatalogItem',
      subjectId: 'bulk',
      meta: { count: rows.length },
    });
    res.status(201).json({ created: rows.length, ids: rows.map((r) => r.id) });
  })
);

router.post(
  ['/', '/personal-model'],
  requireRole('designer'),
  upload.single('model'),
  validateBody(CreateCatalogItemSchema),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = CreateCatalogItemSchema.parse(req.body);
    const personalModel = req.path.startsWith('/personal-model');
    if (personalModel && (!req.file || path.extname(req.file.originalname).toLowerCase() !== '.glb')) {
      throw BadRequest('Choose a self-contained GLB for your personal model.');
    }
    if (body.domain === 'hardware') requireHardwareCatalogPublisher(user.id);
    if (body.brandId) {
      const b = await prisma.catalogBrand.findUnique({ where: { id: body.brandId } });
      if (!b) throw BadRequest('Unknown brandId');
    }
    let placementDefaults = parsePlacementDefaultsJson(body.placementDefaults);
    const catalogChannels = stringifyJsonArray(body.catalogChannels);
    const catalogRegions = stringifyJsonArray(body.catalogRegions);
    const catalogPriceMatrix = stringifyPriceMatrix(body.channelPriceMatrix);

    let modelUrl: string | undefined;
    if (req.file) {
      if (req.file.size > env.MAX_UPLOAD_MB * 1024 * 1024) throw PayloadTooLarge();
      const ext = path.extname(req.file.originalname).toLowerCase();
      const furniture = placementDefaults && JSON.parse(placementDefaults).decorKind;
      let modelBytes = req.file.buffer;
      if (furniture && ext === '.gltf') throw BadRequest('Export furniture as a self-contained GLB.');
      if ((furniture || personalModel) && ext === '.glb') {
        const supplierVariants = validateFurnitureGlb(req.file.buffer);
        try {
          modelBytes = await normalizeCompressedFurnitureGlb(modelBytes);
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Could not decode the model.';
          throw UnprocessableEntity(message);
        }
        if (supplierVariants?.length) placementDefaults = JSON.stringify({ ...JSON.parse(placementDefaults!), supplierVariants });
      }
      if (ext === '.skp' || ext === '.blend' || ext === '.obj' || ext === '.fbx') {
        try {
          const out = await convertSketchupOrBlendToGlb(req.file.buffer, req.file.originalname);
          modelUrl = out.modelUrl;
        } catch (e) {
          const msg = e instanceof Error ? e.message : 'Could not convert model';
          throw UnprocessableEntity(msg);
        }
      } else if (ext === '.glb' || ext === '.gltf') {
        const id = randomUUID();
        const safeName = `${id}${ext || '.glb'}`;
        const dir = personalModel ? path.dirname(personalModelFile(safeName)) : path.resolve(env.UPLOAD_DIR);
        await fs.mkdir(dir, { recursive: true });
        await fs.writeFile(path.join(dir, safeName), modelBytes);
        modelUrl = personalModel ? personalModelPrefix + safeName : `/uploads/${safeName}`;
      } else {
        throw BadRequest('Only .glb, .gltf, .obj, .fbx, .skp, or .blend models are allowed');
      }
    }

    const created = await prisma.catalogItem.create({
      data: {
        orgId: personalModel ? user.orgId : null,
        ownerUserId: user.id,
        name: body.name,
        type: body.type,
        domain: body.domain ?? 'module',
        ...(body.brandId ? { brandId: body.brandId } : {}),
        ...(body.skuCode?.trim() ? { skuCode: body.skuCode.trim() } : {}),
        ...(body.description?.trim() ? { description: body.description.trim() } : {}),
        ...(body.catalogGroupSlug?.trim() ? { catalogGroupSlug: body.catalogGroupSlug.trim() } : {}),
        ...(body.sortOrder !== undefined ? { sortOrder: body.sortOrder } : {}),
        defaultWidth: body.defaultWidth,
        defaultHeight: body.defaultHeight,
        defaultDepth: body.defaultDepth,
        defaultThick: body.defaultThick,
        defaultShelves: body.defaultShelves,
        defaultDrawers: body.defaultDrawers,
        modelUrl,
        placementDefaults,
        catalogChannels,
        catalogRegions,
        catalogPriceMatrix,
        ...(body.channelOverrides !== undefined && body.channelOverrides.length
          ? { channelOverrides: body.channelOverrides as unknown as Prisma.InputJsonValue }
          : {}),
        ...(body.listPrice !== undefined ? { listPrice: body.listPrice } : {}),
        ...(body.category !== undefined ? { category: body.category } : {}),
        ...(body.subCategory !== undefined ? { subCategory: body.subCategory } : {}),
      },
    });
    const createdWithBrand = await prisma.catalogItem.findUnique({
      where: { id: created.id },
      include: { brand: { select: { id: true, slug: true, name: true } } },
    });
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'catalog.create',
      subjectType: 'CatalogItem',
      subjectId: created.id,
    });
    res.status(201).json(catalogRowToApi(createdWithBrand ?? created));
  })
);

router.patch(
  '/:id',
  requireRole('designer'),
  validateParams(IdParam),
  validateBody(PatchCatalogItemSchema),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = PatchCatalogItemSchema.parse(req.body);
    const existing = await prisma.catalogItem.findFirst({
      where: { id: req.params.id },
    });
    if (!existing) throw NotFound('Catalog item not found');
    if (existing.orgId && existing.orgId !== user.orgId) throw NotFound('Catalog item not found');
    if (existing.modelUrl?.startsWith(personalModelPrefix) && existing.ownerUserId !== user.id && maxRoleRank(user.roles) < 3) {
      throw Forbidden('Only the owner or an organization admin can edit a personal model.');
    }
    if (existing.orgId === null && (existing.domain === 'hardware' || body.domain === 'hardware')) {
      requireHardwareCatalogPublisher(user.id);
    }
    if (existing.id.startsWith('metal-profile-') || body.catalogGroupSlug === METAL_PROFILE_GROUP)
      throw Forbidden('Use the shared drawer profile workflow for this hardware.');
    if (body.brandId) {
      const b = await prisma.catalogBrand.findUnique({ where: { id: body.brandId } });
      if (!b) throw BadRequest('Unknown brandId');
    }
    const data: Record<string, unknown> = {};
    if (body.name !== undefined) data.name = body.name;
    if (body.domain !== undefined) data.domain = body.domain;
    if (body.brandId !== undefined) data.brandId = body.brandId;
    if (body.skuCode !== undefined) data.skuCode = body.skuCode;
    if (body.description !== undefined) data.description = body.description;
    if (body.catalogGroupSlug !== undefined) data.catalogGroupSlug = body.catalogGroupSlug;
    if (body.sortOrder !== undefined) data.sortOrder = body.sortOrder;
    if (body.catalogChannels !== undefined) {
      data.catalogChannels =
        body.catalogChannels === null || body.catalogChannels.length === 0
          ? null
          : JSON.stringify(body.catalogChannels);
    }
    if (body.catalogRegions !== undefined) {
      data.catalogRegions =
        body.catalogRegions === null || body.catalogRegions.length === 0
          ? null
          : JSON.stringify(body.catalogRegions);
    }
    if (body.listPrice !== undefined) {
      data.listPrice = body.listPrice;
    }
    if (body.category !== undefined) {
      data.category = body.category;
    }
    if (body.subCategory !== undefined) {
      data.subCategory = body.subCategory;
    }
    if (body.channelPriceMatrix !== undefined) {
      data.catalogPriceMatrix =
        body.channelPriceMatrix === null || body.channelPriceMatrix.length === 0
          ? null
          : stringifyPriceMatrix(body.channelPriceMatrix);
    }
    if (body.channelOverrides !== undefined) {
      data.channelOverrides =
        body.channelOverrides === null || body.channelOverrides.length === 0
          ? null
          : (body.channelOverrides as unknown as Prisma.InputJsonValue);
    }
    if (body.purchasingStatus !== undefined) {
      if (maxRoleRank(user.roles) < 3) throw Forbidden('purchasingStatus requires admin');
      data.placementDefaults = withPurchasingStatus(existing.placementDefaults, body.purchasingStatus);
    }
    if (body.promotedToOrgCatalog !== undefined) {
      if (maxRoleRank(user.roles) < 3) throw Forbidden('promotedToOrgCatalog requires admin');
      if (!existing.customModuleId) throw BadRequest('Only custom-module catalog SKUs can be promoted');
      if (!existing.orgId || existing.orgId !== user.orgId) throw BadRequest('Catalog item is not org-owned');
      data.promotedToOrgCatalog = body.promotedToOrgCatalog;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const updated = await prisma.catalogItem.update({ where: { id: existing.id }, data: data as any });
    const withBrand = await prisma.catalogItem.findUnique({
      where: { id: updated.id },
      include: { brand: { select: { id: true, slug: true, name: true } } },
    });
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'catalog.update',
      subjectType: 'CatalogItem',
      subjectId: updated.id,
      meta: { fields: Object.keys(data) },
    });
    res.json(catalogRowToApi(withBrand ?? updated));
  })
);

router.delete(
  '/:id',
  requireRole('designer'),
  validateParams(IdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const existing = await prisma.catalogItem.findFirst({
      where: { id: req.params.id },
    });
    if (!existing) throw NotFound('Catalog item not found');
    if (existing.orgId && existing.orgId !== user.orgId) throw NotFound('Catalog item not found');
    if (existing.orgId === null && existing.domain === 'hardware') requireHardwareCatalogPublisher(user.id);
    if (existing.modelUrl?.startsWith(personalModelPrefix) && existing.ownerUserId !== user.id && maxRoleRank(user.roles) < 3) {
      throw Forbidden('Only the owner or an organization admin can delete a personal model.');
    }
    if (existing.id.startsWith('metal-profile-')) throw Forbidden('Shared drawer profiles are immutable.');
    await prisma.catalogItem.delete({ where: { id: existing.id } });
    res.status(204).end();
  })
);

export default router;
