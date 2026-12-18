import { CutlistRowSchema, StockCoreSchema } from '@lamna/types';
import { CataloguePhotoIdSchema, CataloguePhotoSpanSchema, cataloguePhotoRegistration,
  registerCataloguePhotoSpan } from '../../services/catalogue-photo-span.js';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { prisma } from '../../db.js';
import { Unauthorized, BadRequest, Conflict, HttpError, NotFound } from '../../errors.js';
import { env } from '../../config/env.js';
import { requireRole } from '../../middleware/auth.js';
import { LAMINATE_SURFACE_MAPS, deleteCabinetSurfaceMap, findCabinetSurfaceMap, laminateSurfaceMapKey, saveCabinetSurfaceMap, validCabinetSurfaceMap } from '../../lib/cabinetSurfaceMap.js';
import * as audit from '../../services/audit.service.js';
import {
  LamnaPlusError,
  listLaminateCatalogue,
  readLaminateSwatch,
  listProjects,
  listSpacesForProject,
  listMaterialsForProject,
  listEdgeBandingMasters,
  listHardwareForProject,
  readHardwareSheet,
  createStockModule,
  attachCutlistArtifacts,
  mintDesignLabelBatch,
  listBoqSectionsForProject,
  fetchOemMachiningZip,
} from '../../services/lamnaplus-cutlist.service.js';
import { resolveStationFromLabelQr } from '../../services/label-station-resolve.service.js';
import {
  dispatchOrEnqueue,
  getStatus,
  retryFailed,
} from '../../services/lamnaplus-outbox.service.js';
import {
  getProjectQuoteContext,
  createPlusQuotation,
  updatePlusQuotation,
  listPlusPaymentLinks,
  createPlusPaymentLink,
} from '../../services/lamnaplus-quote.service.js';
import { resolveEffectiveLpProjectId } from '../../lib/lp-project-id.js';
import { stampReplaceImportIntent } from '../../services/cutlist-replace-intent.js';
import { renderTextureId, swatchExtension } from '../../services/render-catalogue-swatches.js';

const router = Router();

const ProjectIdQuery = z.object({
  lamnaPlusProjectId: z.coerce.number().int().min(1),
});

const ProjectIdParam = z.object({
  projectId: z.coerce.number().int().min(1),
});

const LaminateCatalogueQuery = z.object({
  id: z.coerce.number().int().positive().optional(),
  purpose: z.enum(['internal', 'external']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(24),
  search: z.string().trim().max(120).optional(),
});

const LaminateMapsParams = z.object({ id: z.coerce.number().int().safe().positive() });
const LaminateMapParams = LaminateMapsParams.extend({ kind: z.enum(LAMINATE_SURFACE_MAPS) });
const PhotoSpanBody = z.object({ photo: CataloguePhotoIdSchema, spanMm: CataloguePhotoSpanSchema });
const mapUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 1 } });

async function laminateMapStatus(orgId: string, id: number, photo: string) {
  const key = laminateSurfaceMapKey(id, photo);
  const [roughness, normal] = await Promise.all(LAMINATE_SURFACE_MAPS.map(kind => findCabinetSurfaceMap(orgId, key, kind)));
  return { photo, roughness: !!roughness, normal: !!normal };
}

async function currentLaminatePhoto(token: string, id: number) {
  const { bytes, type } = await readLaminateSwatch(token, id, 'render').catch(error => {
    if (error instanceof LamnaPlusError && error.status === 404) throw NotFound('The render photo is unavailable');
    throw new HttpError(502, 'CATALOGUE_UNAVAILABLE', 'Could not load the LamnaPlus render photo');
  });
  return renderTextureId(bytes, swatchExtension(type));
}

const UpsertMappingBody = z.object({
  lamnaPlusProjectId: z.coerce.number().int().min(1),
  lamnaMaterialName: z.string().min(1).max(120),
  lpMaterialId: z.coerce.number().int().min(1),
  lpEdgeBandingMasterId: z.coerce.number().int().min(1).optional(),
});

const DeleteMappingParam = z.object({
  id: z.string().min(1).max(128),
});

/** Wraps a route handler so LamnaPlus REST errors come back as the same HTTP
 * status the upstream returned, with the upstream body inlined for debugging. */
function withLpErrors<T>(p: Promise<T>): Promise<T> {
  return p.catch((err) => {
    if (err instanceof LamnaPlusError) {
      const e = new Error(err.message) as Error & { status: number; body: unknown };
      e.status = err.status >= 400 && err.status < 600 ? err.status : 502;
      e.body = err.body;
      throw e;
    }
    throw err;
  });
}

// ---------------------------------------------------------------------------
// LamnaPlus passthroughs (require the caller's JWT to be forwarded).
// ---------------------------------------------------------------------------

router.get(
  '/laminate-catalogue',
  validateQuery(LaminateCatalogueQuery),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user?.token) throw Unauthorized();
    const catalogue = await withLpErrors(listLaminateCatalogue(user.token, LaminateCatalogueQuery.parse(req.query)));
    res.set('Cache-Control', 'private, no-store').json(catalogue);
  })
);

router.get(
  '/laminate-catalogue/:id/swatch',
  validateParams(z.object({ id: z.coerce.number().int().positive() })),
  validateQuery(z.object({ rendition: z.enum(['catalogue', 'render']).optional() })),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user?.token) throw Unauthorized();
    const swatch = await readLaminateSwatch(user.token, Number(req.params.id), req.query.rendition === 'render' ? 'render' : 'catalogue');
    if (req.query.rendition === 'render') {
      const photo = renderTextureId(swatch.bytes, swatchExtension(swatch.type));
      const { spanMm, source } = await cataloguePhotoRegistration(user.orgId, photo);
      res.set('X-Lamna-Photo-Id', photo);
      if (spanMm) {
        res.set('X-Lamna-Photo-Span-Mm', spanMm.join(','));
        res.set('X-Lamna-Photo-Span-Source', source);
      }
      res.append('Access-Control-Expose-Headers', 'X-Lamna-Photo-Id, X-Lamna-Photo-Span-Mm, X-Lamna-Photo-Span-Source');
    }
    res.set('Cache-Control', 'private, no-store').type(swatch.type).send(swatch.bytes);
  })
);

router.put('/laminate-catalogue/:id/photo-span', requireRole('designer'), validateParams(LaminateMapsParams),
  validateBody(PhotoSpanBody), asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user?.token) throw Unauthorized();
    const { id } = LaminateMapsParams.parse(req.params);
    const { photo, spanMm } = PhotoSpanBody.parse(req.body);
    if (await currentLaminatePhoto(user.token, id) !== photo) {
      throw Conflict('The render photo changed. Reload it and measure the current crop.');
    }
    await registerCataloguePhotoSpan(user.orgId, photo, spanMm);
    res.set('Cache-Control', 'private, no-store').json({ photo, spanMm, source: 'measured' });
  }));

router.get('/laminate-catalogue/:id/surface-maps', requireRole('designer'), validateParams(LaminateMapsParams),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user?.token) throw Unauthorized();
    const { id } = LaminateMapsParams.parse(req.params);
    const photo = await currentLaminatePhoto(user.token, id);
    res.set('Cache-Control', 'private, no-store').json(await laminateMapStatus(user.orgId, id, photo));
  }));

router.post('/laminate-catalogue/:id/surface-maps/:kind', requireRole('designer'), validateParams(LaminateMapParams),
  mapUpload.single('file'), asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user?.token) throw Unauthorized();
    const { id, kind } = LaminateMapParams.parse(req.params);
    const bytes = req.file?.buffer;
    if (!bytes || !validCabinetSurfaceMap(bytes, kind)) {
      throw BadRequest(`Upload a valid ${kind === 'normal' ? 'RGB or RGBA ' : ''}PNG up to 4096 × 4096 pixels`);
    }
    const photo = await currentLaminatePhoto(user.token, id);
    if (req.body.photo !== photo) throw Conflict('The render photo changed. Reopen the finish and align the map to the new photo.');
    await saveCabinetSurfaceMap(user.orgId, laminateSurfaceMapKey(id, photo), kind, bytes);
    await audit.record({ orgId: user.orgId, actorId: user.id, action: `laminate.${kind}.upload`, subjectType: 'LaminateMaster', subjectId: String(id) });
    res.json(await laminateMapStatus(user.orgId, id, photo));
  }));

router.delete('/laminate-catalogue/:id/surface-maps/:kind', requireRole('designer'), validateParams(LaminateMapParams),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user?.token) throw Unauthorized();
    const { id, kind } = LaminateMapParams.parse(req.params);
    const photo = await currentLaminatePhoto(user.token, id);
    if (req.query.photo !== photo) throw Conflict('The render photo changed. Reopen the finish to see its current maps.');
    await deleteCabinetSurfaceMap(user.orgId, laminateSurfaceMapKey(id, photo), kind);
    await audit.record({ orgId: user.orgId, actorId: user.id, action: `laminate.${kind}.delete`, subjectType: 'LaminateMaster', subjectId: String(id) });
    res.json(await laminateMapStatus(user.orgId, id, photo));
  }));

router.get(
  '/projects',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user?.token) throw Unauthorized();
    const projects = await withLpErrors(listProjects(user.token));
    res.json({ items: projects });
  })
);

router.get(
  '/projects/:projectId/spaces',
  validateParams(ProjectIdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user?.token) throw Unauthorized();
    const spaces = await withLpErrors(
      listSpacesForProject(user.token, Number(req.params.projectId))
    );
    res.json({ items: spaces });
  })
);

router.get(
  '/projects/:projectId/materials',
  validateParams(ProjectIdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user?.token) throw Unauthorized();
    const mats = await withLpErrors(
      listMaterialsForProject(user.token, Number(req.params.projectId))
    );
    res.json({ items: mats });
  })
);

// ---------------------------------------------------------------------------
// Labels (ADR-0001 / Phase 0.5) — LamnaPlus mints panelUuids + QR payloads and
// owns the scan lifecycle; Design renders the PDF from the returned payloads.
// ---------------------------------------------------------------------------

const LabelBatchBody = z.object({
  designId: z.string().min(1).max(128),
  projectName: z.string().max(200).optional(),
  clientRevision: z.number().int().nonnegative().optional(),
  versionId: z.string().max(128).optional(),
  panels: z
    .array(
      z.object({
        panel: z.string().min(1).max(120),
        copyIndex: z.number().int().min(1).max(100_000),
        lengthMm: z.number().positive().max(100_000),
        widthMm: z.number().positive().max(100_000),
        thickMm: z.number().positive().max(1000),
        material: z.string().max(120),
        partNumber: z.string().max(60).optional(),
        space: z.string().max(120).optional(),
        module: z.string().max(120).optional(),
        info: z.string().max(500).optional(),
        boardId: z.string().max(32).optional(),
      })
    )
    .min(1)
    .max(5000),
});

router.post(
  '/labels/design-batch',
  validateBody(LabelBatchBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user?.token) throw Unauthorized();
    const body = LabelBatchBody.parse(req.body);

    const design = await prisma.design.findFirst({
      where: { id: body.designId, orgId: user.orgId },
      select: { id: true, name: true, lamnaPlusProjectId: true },
    });
    if (!design) throw BadRequest('Design not found');
    const lpProjectId = Number(design.lamnaPlusProjectId);
    if (!design.lamnaPlusProjectId || !Number.isInteger(lpProjectId) || lpProjectId < 1) {
      throw BadRequest(
        'Design is not linked to a LamnaPlus project — link it first (Production panel) to mint scannable labels.'
      );
    }

    const minted = await withLpErrors(
      mintDesignLabelBatch(user.token, {
        lamnaPlusProjectId: lpProjectId,
        projectName: body.projectName ?? design.name ?? undefined,
        designId: design.id,
        clientRevision: body.clientRevision,
        versionId: body.versionId,
        panels: body.panels,
      })
    );
    res.json({ panels: minted });
  })
);

const ResolveStationLabelBody = z.object({
  qrRaw: z.string().min(1).max(8000),
});

router.post(
  '/labels/resolve-station',
  validateBody(ResolveStationLabelBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const { qrRaw } = ResolveStationLabelBody.parse(req.body);
    const result = await resolveStationFromLabelQr(user.orgId, qrRaw, user.token);
    res.json(result);
  })
);

router.get(
  '/projects/:projectId/boq-sections',
  validateParams(ProjectIdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user?.token) throw Unauthorized();
    const sections = await withLpErrors(
      listBoqSectionsForProject(user.token, Number(req.params.projectId))
    );
    res.json({ items: sections });
  })
);

// ---------------------------------------------------------------------------
// Quote reconciliation (ADR-0001 / Phase 0.7) — both quote engines stay, but a
// design publishes to ONE LamnaPlus Quotation (the customer-facing number).
// Payment links (Razorpay) are owned by LamnaPlus and proxied here.
// ---------------------------------------------------------------------------

const QuotePublishBody = z.object({
  designId: z.string().min(1).max(128),
  /** Saved QuoteRevision.revision to publish. */
  revision: z.coerce.number().int().min(1),
});

router.post(
  '/quotes/publish',
  validateBody(QuotePublishBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user?.token) throw Unauthorized();
    const body = QuotePublishBody.parse(req.body);

    const design = await prisma.design.findFirst({
      where: { id: body.designId, orgId: user.orgId },
      select: { id: true, name: true, lamnaPlusProjectId: true, lamnaPlusQuotationId: true },
    });
    if (!design) throw BadRequest('Design not found');
    const lpProjectId = Number(design.lamnaPlusProjectId);
    if (!design.lamnaPlusProjectId || !Number.isInteger(lpProjectId) || lpProjectId < 1) {
      throw BadRequest('Design is not linked to a LamnaPlus project — link it first (Production panel).');
    }

    const rev = await prisma.quoteRevision.findFirst({
      where: { designId: design.id, orgId: user.orgId, revision: body.revision },
      select: { revision: true, payload: true, label: true },
    });
    if (!rev) throw BadRequest(`Quote revision ${body.revision} not found`);
    let total = 0;
    let currency = 'INR';
    try {
      const p = JSON.parse(rev.payload) as { quote?: { summary?: { total?: number; currency?: string } } };
      total = Number(p?.quote?.summary?.total ?? 0);
      currency = String(p?.quote?.summary?.currency ?? 'INR');
    } catch {
      throw BadRequest('Saved revision payload is unreadable');
    }
    if (!Number.isFinite(total) || total <= 0) {
      throw BadRequest('Revision has no positive total to publish');
    }
    if (currency !== 'INR') {
      // LamnaPlus quotations + Razorpay links are INR-only today. Refuse rather
      // than silently mislabel an amount in a different currency.
      throw BadRequest(`LamnaPlus quotations are INR-only (revision is ${currency})`);
    }

    const quotationName = `${design.name} — Design rev ${rev.revision}`;
    let quotationId = Number(design.lamnaPlusQuotationId);
    let action: 'created' | 'updated';
    if (Number.isInteger(quotationId) && quotationId >= 1) {
      await withLpErrors(updatePlusQuotation(user.token, quotationId, { quotationName, grandTotal: total }));
      action = 'updated';
    } else {
      const ctx = await withLpErrors(getProjectQuoteContext(user.token, lpProjectId));
      quotationId = await withLpErrors(
        createPlusQuotation(user.token, {
          quotationName,
          grandTotal: total,
          clientPropertyId: ctx.clientPropertyId,
          clientName: ctx.clientName,
          clientEmail: ctx.clientEmail,
          clientContact: ctx.clientContact,
        })
      );
      await prisma.design.update({
        where: { id: design.id },
        data: { lamnaPlusQuotationId: String(quotationId) },
      });
      action = 'created';
    }
    res.json({ quotationId, action, total, revision: rev.revision });
  })
);

const QuoteLinksQuery = z.object({ designId: z.string().min(1).max(128) });

/** Resolve a design (org-scoped) to its mapped Plus quotation id, or 400. */
async function requireMappedQuotation(orgId: string, designId: string): Promise<number> {
  const design = await prisma.design.findFirst({
    where: { id: designId, orgId },
    select: { lamnaPlusQuotationId: true },
  });
  if (!design) throw BadRequest('Design not found');
  const qid = Number(design.lamnaPlusQuotationId);
  if (!design.lamnaPlusQuotationId || !Number.isInteger(qid) || qid < 1) {
    throw BadRequest('Quote not published to LamnaPlus yet — publish a revision first.');
  }
  return qid;
}

router.get(
  '/quotes/payment-links',
  validateQuery(QuoteLinksQuery),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user?.token) throw Unauthorized();
    const q = QuoteLinksQuery.parse(req.query);
    const quotationId = await requireMappedQuotation(user.orgId, q.designId);
    const items = await withLpErrors(listPlusPaymentLinks(user.token, quotationId));
    res.json({ quotationId, items });
  })
);

const CreateLinkBody = z.object({
  designId: z.string().min(1).max(128),
  /** Rupees. Omit to use the quotation's grand total. */
  amount: z.number().positive().max(1_000_000_000).optional(),
  description: z.string().max(255).optional(),
  notes: z.string().max(500).optional(),
});

router.post(
  '/quotes/payment-links',
  validateBody(CreateLinkBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user?.token) throw Unauthorized();
    const body = CreateLinkBody.parse(req.body);
    const quotationId = await requireMappedQuotation(user.orgId, body.designId);
    const link = await withLpErrors(
      createPlusPaymentLink(user.token, quotationId, {
        amount: body.amount,
        description: body.description,
        notes: body.notes,
      })
    );
    res.status(201).json(link);
  })
);

// ---------------------------------------------------------------------------
// Material mappings — stored locally, scoped per (org, lpProjectId).
// ---------------------------------------------------------------------------

router.get(
  '/material-mappings',
  validateQuery(ProjectIdQuery),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const lp = ProjectIdQuery.parse(req.query);
    // Cast for prisma client type lag (table added via prisma db push).
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const items = await (prisma as any).lamnaPlusMaterialMap.findMany({
      where: {
        orgId: user.orgId,
        lamnaPlusProjectId: String(lp.lamnaPlusProjectId),
      },
      orderBy: { lamnaMaterialName: 'asc' },
    });
    res.json({ items });
  })
);

router.put(
  '/material-mappings',
  validateBody(UpsertMappingBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = UpsertMappingBody.parse(req.body);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const row = await (prisma as any).lamnaPlusMaterialMap.upsert({
      where: {
        orgId_lamnaPlusProjectId_lamnaMaterialName: {
          orgId: user.orgId,
          lamnaPlusProjectId: String(body.lamnaPlusProjectId),
          lamnaMaterialName: body.lamnaMaterialName,
        },
      },
      update: {
        lpMaterialId: String(body.lpMaterialId),
        lpEdgeBandingMasterId: body.lpEdgeBandingMasterId
          ? String(body.lpEdgeBandingMasterId)
          : null,
      },
      create: {
        orgId: user.orgId,
        lamnaPlusProjectId: String(body.lamnaPlusProjectId),
        lamnaMaterialName: body.lamnaMaterialName,
        lpMaterialId: String(body.lpMaterialId),
        lpEdgeBandingMasterId: body.lpEdgeBandingMasterId
          ? String(body.lpEdgeBandingMasterId)
          : null,
      },
    });
    res.json(row);
  })
);

router.delete(
  '/material-mappings/:id',
  validateParams(DeleteMappingParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const row = await (prisma as any).lamnaPlusMaterialMap.findFirst({
      where: { id: req.params.id, orgId: user.orgId },
    });
    if (!row) throw BadRequest('Mapping not found');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (prisma as any).lamnaPlusMaterialMap.delete({ where: { id: row.id } });
    res.status(204).end();
  })
);

// ---------------------------------------------------------------------------
// Edge banding masters (read-through to LP).
// ---------------------------------------------------------------------------

router.get(
  '/projects/:projectId/edge-banding-masters',
  validateParams(ProjectIdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user?.token) throw Unauthorized();
    const items = await withLpErrors(
      listEdgeBandingMasters(user.token, Number(req.params.projectId), req.query.projectScoped === 'true')
    );
    res.json({ items });
  })
);

// ---------------------------------------------------------------------------
// Live-sync spine: spaces / space-items / cutlist-replace / material-create.
// All four go through `dispatchOrEnqueue` so a transient LP failure becomes a
// queued retry instead of a user-visible error.
// ---------------------------------------------------------------------------

const SpaceCreateBody = z.object({
  designId: z.string().min(1).max(128),
  lamnaPlusProjectId: z.coerce.number().int().min(1),
  roomId: z.string().min(1).max(128),
  floorId: z.string().min(1).max(128).default('ground'),
  /** Already-composed display name e.g. "2nd Floor Master Bedroom". */
  name: z.string().min(1).max(200),
  spaceMasterId: z.coerce.number().int().min(1).optional(),
});

router.post(
  '/spaces',
  validateBody(SpaceCreateBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user?.token) throw Unauthorized();
    const body = SpaceCreateBody.parse(req.body);
    const out = await dispatchOrEnqueue({
      orgId: user.orgId,
      designId: body.designId,
      kind: 'space.create',
      payload: {
        designId: body.designId,
        lpProjectId: body.lamnaPlusProjectId,
        roomId: body.roomId,
        floorId: body.floorId,
        name: body.name,
        spaceMasterId: body.spaceMasterId ?? null,
      },
      token: user.token,
    });
    res.json(out);
  })
);

const SpaceRenameBody = z.object({
  designId: z.string().min(1).max(128),
  lpSpaceId: z.coerce.number().int().min(1),
  name: z.string().min(1).max(200),
});

router.put(
  '/spaces/:lpSpaceId',
  validateBody(SpaceRenameBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user?.token) throw Unauthorized();
    const body = SpaceRenameBody.parse(req.body);
    const out = await dispatchOrEnqueue({
      orgId: user.orgId,
      designId: body.designId,
      kind: 'space.rename',
      payload: { lpSpaceId: body.lpSpaceId, name: body.name },
      token: user.token,
    });
    // Refresh the cached nameKey so future diffs are correct.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (prisma as any).lamnaPlusSpaceLink.updateMany({
      where: { designId: body.designId, lpSpaceId: String(body.lpSpaceId) },
      data: { nameKey: body.name },
    });
    res.json(out);
  })
);

const SpaceDeleteBody = z.object({
  designId: z.string().min(1).max(128),
});

router.delete(
  '/spaces/:lpSpaceId',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user?.token) throw Unauthorized();
    const lpSpaceId = Number(req.params.lpSpaceId);
    const designId = String((req.query.designId ?? req.body?.designId) || '');
    if (!designId) throw BadRequest('designId required');
    SpaceDeleteBody.parse({ designId });
    const out = await dispatchOrEnqueue({
      orgId: user.orgId,
      designId,
      kind: 'space.delete',
      payload: { lpSpaceId, designId },
      token: user.token,
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (prisma as any).lamnaPlusSpaceLink.deleteMany({
      where: { designId, lpSpaceId: String(lpSpaceId) },
    });
    res.json(out);
  })
);

const SpaceItemCreateBody = z.object({
  designId: z.string().min(1).max(128),
  roomId: z.string().min(1).max(128),
  moduleId: z.string().min(1).max(128),
  lpSpaceId: z.coerce.number().int().min(1),
  name: z.string().min(1).max(200),
  description: z.string().max(500).optional(),
});

router.post(
  '/space-items',
  validateBody(SpaceItemCreateBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user?.token) throw Unauthorized();
    const body = SpaceItemCreateBody.parse(req.body);
    const out = await dispatchOrEnqueue({
      orgId: user.orgId,
      designId: body.designId,
      kind: 'spaceItem.create',
      payload: body,
      token: user.token,
    });
    res.json(out);
  })
);

const SpaceItemUpdateBody = z.object({
  designId: z.string().min(1).max(128),
  lpSpaceItemId: z.coerce.number().int().min(1),
  name: z.string().min(1).max(200),
});

router.put(
  '/space-items/:lpSpaceItemId',
  validateBody(SpaceItemUpdateBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user?.token) throw Unauthorized();
    const body = SpaceItemUpdateBody.parse(req.body);
    const out = await dispatchOrEnqueue({
      orgId: user.orgId,
      designId: body.designId,
      kind: 'spaceItem.rename',
      payload: { lpSpaceItemId: body.lpSpaceItemId, name: body.name },
      token: user.token,
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (prisma as any).lamnaPlusModuleLink.updateMany({
      where: { designId: body.designId, lpSpaceItemId: String(body.lpSpaceItemId) },
      data: { nameKey: body.name },
    });
    res.json(out);
  })
);

router.delete(
  '/space-items/:lpSpaceItemId',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user?.token) throw Unauthorized();
    const lpSpaceItemId = Number(req.params.lpSpaceItemId);
    const designId = String((req.query.designId ?? req.body?.designId) || '');
    if (!designId) throw BadRequest('designId required');
    const out = await dispatchOrEnqueue({
      orgId: user.orgId,
      designId,
      kind: 'spaceItem.delete',
      payload: { lpSpaceItemId, designId },
      token: user.token,
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (prisma as any).lamnaPlusModuleLink.deleteMany({
      where: { designId, lpSpaceItemId: String(lpSpaceItemId) },
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (prisma as any).lamnaPlusCutlistLink.deleteMany({
      where: { designId, lpSpaceItemId: String(lpSpaceItemId) },
    });
    res.json(out);
  })
);

const PanelInputSchema = z.object({
  panel_type: z.string().min(1).max(64),
  num_copies: z.number().int().min(1).max(10_000),
  description: z.string().max(500).optional(),
  panel: z.object({
    material_id: z.coerce.number().int().min(1),
    length: z.number().positive(),
    width: z.number().positive(),
    thickness: z.number().positive(),
    uom: z.literal('mm').optional(),
  }),
  top_edge_banding: z.unknown().optional(),
  right_edge_banding: z.unknown().optional(),
  bottom_edge_banding: z.unknown().optional(),
  left_edge_banding: z.unknown().optional(),
  machining: z.unknown().optional(),
  machining_status: z.string().max(40).optional(),
  importGroupId: z.string().max(200).optional(),
  importIntent: z.record(z.unknown()).optional(),
});

const CutlistReplaceBody = z.object({
  designId: z.string().min(1).max(128),
  moduleId: z.string().min(1).max(128),
  lamnaPlusProjectId: z.coerce.number().int().min(1),
  lpSpaceId: z.coerce.number().int().min(1),
  lpSpaceItemId: z.coerce.number().int().min(1),
  contentHash: z.string().min(1).max(128),
  /** Saved design revision these panels belong to. Draft 0 is rejected. */
  revision: z.number().int().min(1),
  panels: z.array(PanelInputSchema).max(500),
});

router.post(
  '/cutlist/replace',
  validateBody(CutlistReplaceBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user?.token) throw Unauthorized();
    const body = CutlistReplaceBody.parse(req.body);

    // Skip-when-unchanged guard: if the existing link has the same hash, no-op.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const existing = await (prisma as any).lamnaPlusCutlistLink.findFirst({
      where: { designId: body.designId, moduleId: body.moduleId },
      select: { contentHash: true, lpCutlistIds: true },
    });
    if (existing?.contentHash === body.contentHash) {
      res.json({ succeeded: true, skipped: true, reason: 'unchanged' });
      return;
    }

    const issuedRows = await prisma.workOrder.findMany({
      where: { orgId: user.orgId, designId: body.designId, factoryJobId: { not: null } },
      select: { pinnedDesignRevision: true },
    });
    const issuedRevisions = [
      ...new Set(
        issuedRows
          .map((row) => row.pinnedDesignRevision)
          .filter((revision): revision is number => typeof revision === 'number'),
      ),
    ];
    if (issuedRevisions.includes(body.revision)) {
      res.status(409).json({
        succeeded: false,
        skipped: true,
        reason: 'issued',
        pinnedDesignRevision: body.revision,
      });
      return;
    }
    const preserveRevisions = issuedRevisions.length > 0 ? issuedRevisions : undefined;

    const out = await dispatchOrEnqueue({
      orgId: user.orgId,
      designId: body.designId,
      kind: 'cutlist.replace',
      payload: {
        designId: body.designId,
        moduleId: body.moduleId,
        lpProjectId: body.lamnaPlusProjectId,
        lpSpaceId: body.lpSpaceId,
        lpSpaceItemId: body.lpSpaceItemId,
        contentHash: body.contentHash,
        ...(preserveRevisions ? { preserveRevisions } : {}),
        panels: body.panels.map((p) => ({
          ...p,
          importGroupId: p.importGroupId ?? `lamna-design:${body.designId}:${body.moduleId}`,
          importIntent: stampReplaceImportIntent(body, p),
        })),
      },
      token: user.token,
    });
    res.json(out);
  })
);

const MaterialEnsureBody = z.object({
  lamnaPlusProjectId: z.coerce.number().int().min(1),
  materialNames: z.array(z.string().min(1).max(200)).min(1).max(200).optional(),
  stock: z.array(z.object({ material: z.string().min(1).max(200), thick: z.number().positive().finite(), stockCore: StockCoreSchema.optional(), panelMaterials: CutlistRowSchema.shape.panelMaterials })).min(1).max(200).optional(),
}).refine(v => Boolean(v.stock || v.materialNames), 'Specify the material stock to resolve');

router.post(
  '/materials/ensure',
  validateBody(MaterialEnsureBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user?.token) throw Unauthorized();
    const body = MaterialEnsureBody.parse(req.body);
    const { ensureMaterialsForCutlist } = await import('../../services/lp-material-sync.service.js');
    const stock = body.stock ?? body.materialNames!.map(material => ({ material, thick: 18, stockCore: undefined, panelMaterials: undefined }));
    const rows = stock.map(({ material, thick, stockCore, panelMaterials }) => ({
      stockCore,
      panelMaterials,
      panel: 'ensure',
      copies: 1,
      thick,
      width: 1,
      length: 1,
      material,
      f: '0',
      b: '0',
      l: '0',
      r: '0',
      info: '',
    }));
    const result = await ensureMaterialsForCutlist(user.token, body.lamnaPlusProjectId, rows, {
      orgId: user.orgId,
    });
    res.json({
      created: result.created,
      stillMissing: result.stillMissing,
      materialCount: result.index.size,
    });
  })
);

const MaterialCreateBody = z.object({
  lamnaPlusProjectId: z.coerce.number().int().min(1),
  /** Legacy single-line name — parsed when composite fields omitted. */
  name: z.string().min(1).max(200).optional(),
  laminateName: z.string().min(1).max(120).optional(),
  innerLaminateName: z.string().min(1).max(120).optional(),
  woodType: StockCoreSchema.or(z.enum(['PLY', 'PB', 'BLOCKBOARD', 'PARTICLE'])).optional(),
  thickness: z.coerce.number().positive().optional(),
  sheetSizeMm: z.object({ width: z.number().finite().positive(), length: z.number().finite().positive() }).optional(),
  hasGrain: z.boolean().optional(),
  edgeBandingMasterId: z.coerce.number().int().min(1).optional(),
  category: z.enum(['laminate', 'inner', 'wood', 'edge_band', 'other']).optional(),
}).refine(
  (b) =>
    (b.laminateName && b.woodType) ||
    (b.name && b.name.trim().length > 0),
  { message: 'Provide laminateName + woodType, or name' }
);

router.post(
  '/materials',
  validateBody(MaterialCreateBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user?.token) throw Unauthorized();
    const body = MaterialCreateBody.parse(req.body);
    const out = await dispatchOrEnqueue({
      orgId: user.orgId,
      kind: 'material.create',
      payload: {
        lpProjectId: body.lamnaPlusProjectId,
        name: body.name,
        laminateName: body.laminateName,
        innerLaminateName: body.innerLaminateName,
        woodType: body.woodType,
        thickness: body.thickness,
        boardSize: body.sheetSizeMm && `${body.sheetSizeMm.width}X${body.sheetSizeMm.length}`,
        hasGrain: body.hasGrain,
        edgeBandingMasterId: body.edgeBandingMasterId,
        category: body.category,
      },
      token: user.token,
    });
    res.json(out);
  })
);

// ---------------------------------------------------------------------------
// Hardware passthrough — LP's hinges/runners/handles catalog.
// ---------------------------------------------------------------------------

router.get('/hardware-sheet', asyncHandler(async (req, res) => {
  if (!req.user?.token) throw Unauthorized();
  const path = String(req.query.path ?? '');
  const file = await withLpErrors(readHardwareSheet(req.user.token, path));
  res.set('Cache-Control', 'private, no-store').attachment(path.split('/').pop()!).send(file);
}));

router.get(
  '/projects/:projectId/hardware',
  validateParams(ProjectIdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user?.token) throw Unauthorized();
    const items = await withLpErrors(
      listHardwareForProject(user.token, Number(req.params.projectId))
    );
    res.json({ items });
  })
);

// ---------------------------------------------------------------------------
// Stock modules — promote a local CatalogItem to LamnaPlus's org-wide library.
// ---------------------------------------------------------------------------

const StockModulePromoteBody = z.object({
  catalogItemId: z.string().min(1).max(128),
  lamnaPlusProjectId: z.coerce.number().int().min(1),
  category: z.string().max(60).optional(),
  description: z.string().max(2000).optional(),
});

router.post(
  '/stock-modules/promote',
  validateBody(StockModulePromoteBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user?.token) throw Unauthorized();
    const body = StockModulePromoteBody.parse(req.body);
    const item = await prisma.catalogItem.findFirst({
      where: { id: body.catalogItemId },
    });
    if (!item) throw BadRequest('Catalog item not found');
    const created = await withLpErrors(
      createStockModule(user.token, {
        project_id: body.lamnaPlusProjectId,
        name: item.name,
        width: item.defaultWidth,
        height: item.defaultHeight,
        depth: item.defaultDepth,
        model_url: item.modelUrl ?? undefined,
        category: body.category,
        description: body.description,
      })
    );
    res.json({ stockModule: created, catalogItemId: item.id });
  })
);

// ---------------------------------------------------------------------------
// Optimizer / labels / CNC bundle artifact sync into LamnaPlus.
// ---------------------------------------------------------------------------

const ArtifactSyncBody = z.object({
  cutlistId: z.coerce.number().int().min(1),
  artifacts: z
    .array(
      z.object({
        kind: z.string().min(1).max(60),
        url: z.string().url().max(2048),
        filename: z.string().max(200).optional(),
      })
    )
    .min(1)
    .max(50),
});

router.post(
  '/cutlists/artifacts',
  validateBody(ArtifactSyncBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user?.token) throw Unauthorized();
    const body = ArtifactSyncBody.parse(req.body);
    await withLpErrors(attachCutlistArtifacts(user.token, body.cutlistId, body.artifacts));
    res.json({ ok: true, count: body.artifacts.length });
  })
);

// ---------------------------------------------------------------------------
// Sync status / per-design link inspector.
// ---------------------------------------------------------------------------

router.get(
  '/sync/status',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const status = await getStatus(user.orgId);
    res.json(status);
  })
);

router.post(
  '/sync/retry-failed',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const r = await retryFailed(user.orgId);
    res.json(r);
  })
);

const DesignIdParam = z.object({ designId: z.string().min(1).max(128) });

router.get(
  '/designs/:designId/links',
  validateParams(DesignIdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const designId = req.params.designId!;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const [spaceLinks, moduleLinks, cutlistLinks, design] = await Promise.all([
      (prisma as any).lamnaPlusSpaceLink.findMany({
        where: { designId, orgId: user.orgId },
      }),
      (prisma as any).lamnaPlusModuleLink.findMany({
        where: { designId, orgId: user.orgId },
      }),
      (prisma as any).lamnaPlusCutlistLink.findMany({
        where: { designId, orgId: user.orgId },
      }),
      (prisma as any).design.findFirst({
        where: { id: designId, orgId: user.orgId },
        select: {
          id: true,
          projectId: true,
          lamnaPlusProjectId: true,
          lamnaPlusLastSyncAt: true,
          project: { select: { lamnaPlusProjectId: true } },
        },
      }),
    ]);
    const resolvedLp = design
      ? resolveEffectiveLpProjectId({
          designLpProjectId: design.lamnaPlusProjectId,
          projectLpProjectId: design.project?.lamnaPlusProjectId,
          designProjectId: design.projectId,
        })
      : null;
    res.json({
      design: design
        ? {
            id: design.id,
            lamnaPlusProjectId: resolvedLp != null ? String(resolvedLp) : design.lamnaPlusProjectId,
            lamnaPlusLastSyncAt: design.lamnaPlusLastSyncAt,
          }
        : null,
      spaceLinks,
      moduleLinks,
      cutlistLinks,
    });
  })
);

// ---------------------------------------------------------------------------
// Design-level project linkage (replaces the project-scoped variant on
// `/projects/:id/lamnaplus-link` for designs created without a local Project).
// ---------------------------------------------------------------------------

const DesignLinkBody = z.object({
  lamnaPlusProjectId: z.union([z.coerce.number().int().min(1), z.null()]),
});

router.put(
  '/designs/:designId/project-link',
  validateParams(DesignIdParam),
  validateBody(DesignLinkBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = DesignLinkBody.parse(req.body);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const design = await (prisma as any).design.findFirst({
      where: { id: req.params.designId!, orgId: user.orgId },
    });
    if (!design) {
      res.status(404).json({ error: 'Design not found' });
      return;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const nextLp = body.lamnaPlusProjectId == null ? null : String(body.lamnaPlusProjectId);
    const updated = await (prisma as any).design.update({
      where: { id: design.id },
      data: {
        lamnaPlusProjectId: nextLp,
      },
      select: { id: true, projectId: true, lamnaPlusProjectId: true },
    });
    if (updated.projectId && nextLp != null) {
      await (prisma as any).project.updateMany({
        where: { id: updated.projectId, orgId: user.orgId },
        data: { lamnaPlusProjectId: nextLp },
      });
    }
    res.json({ id: updated.id, lamnaPlusProjectId: updated.lamnaPlusProjectId });
  })
);

const OemZipQuery = z.object({
  format: z.enum(['ban', 'tcn', 'xxl']),
});

router.get(
  '/projects/:projectId/machining-zip',
  validateParams(ProjectIdParam),
  validateQuery(OemZipQuery),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user?.token) throw Unauthorized();
    const { projectId } = ProjectIdParam.parse(req.params);
    const { format } = OemZipQuery.parse(req.query);
    const zip = await withLpErrors(fetchOemMachiningZip(user.token, projectId, format));
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${zip.filename.replace(/"/g, '')}"`);
    res.send(zip.bytes);
  }),
);

export default router;
