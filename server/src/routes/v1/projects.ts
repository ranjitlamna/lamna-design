import { Router } from 'express';
import { z } from 'zod';
import {
  CreateProjectRequestSchema,
  PaginationSchema,
  ProjectSettingsSchema,
  ProjectLaminateSchema,
} from '@lamna/types';
import { requireRole } from '../../middleware/auth.js';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import * as projects from '../../services/project.service.js';
import { BadRequest, Forbidden, Unauthorized } from '../../errors.js';
import { resolvePlusProfile } from '../../services/lamnaplus.service.js';
import { namedBoardCore, sheetDimensions } from '@lamna/parametric';
import { createMaterial, listMaterialsForProject, listEdgeBandingMasters, setLpProjectEdgeBand } from '../../services/lamnaplus-cutlist.service.js';
import { prisma } from '../../db.js';

const router = Router();

const IdParam = z.object({ id: z.string().min(1).max(128) });

const ProjectListQuery = PaginationSchema.extend({
  businessUnitId: z.string().min(1).max(128).optional(),
});

router.get(
  '/',
  validateQuery(ProjectListQuery),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const q = ProjectListQuery.parse(req.query);
    const result = await projects.listForOrg(user.orgId, q.cursor, q.limit, q.businessUnitId);
    res.json(result);
  })
);

router.post(
  '/',
  validateBody(CreateProjectRequestSchema),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = CreateProjectRequestSchema.parse(req.body);
    const project = await projects.create(user.orgId, user.id, body.name);
    res.status(201).json({
      id: project.id,
      orgId: project.orgId,
      name: project.name,
      createdAt: project.createdAt.toISOString(),
      updatedAt: project.updatedAt.toISOString(),
    });
  })
);

const PatchProjectSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  salesChannelId: z.union([z.string().min(1).max(128), z.null()]).optional(),
});

router.patch(
  '/:id',
  validateParams(IdParam),
  validateBody(PatchProjectSchema),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = PatchProjectSchema.parse(req.body);
    if (!body.name?.trim() && body.salesChannelId === undefined) {
      throw BadRequest('Provide name and/or salesChannelId');
    }
    let updated = await projects.getOrThrow(user.orgId, req.params.id!);
    if (body.name?.trim()) {
      updated = await projects.rename(user.orgId, user.id, req.params.id!, body.name.trim());
    }
    if (body.salesChannelId !== undefined) {
      updated = await projects.patchProjectSalesChannel(
        user.orgId,
        user.id,
        req.params.id!,
        body.salesChannelId
      );
    }
    res.json({
      id: updated.id,
      orgId: updated.orgId,
      name: updated.name,
      salesChannelId: updated.salesChannelId ?? null,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    });
  })
);

const requireOrgDesignAdmin = asyncHandler(async (req, _res, next) => {
  const user = req.user;
  if (!user) throw Unauthorized();
  if (user.roles.includes('admin') || user.roles.includes('owner')) return next();
  const profile = user.token ? await resolvePlusProfile(user.token) : null;
  if (profile?.orgId !== user.orgId || !profile.isOrgAdmin) throw Forbidden('Requires organization admin');
  next();
});

router.get('/organization/design-settings', requireOrgDesignAdmin, asyncHandler(async (req, res) => {
  if (!req.user) throw Unauthorized();
  res.json(await projects.getOrgDesignDefaults(req.user.orgId));
}));

router.put('/organization/design-settings', requireOrgDesignAdmin, validateBody(ProjectSettingsSchema), asyncHandler(async (req, res) => {
  if (!req.user) throw Unauthorized();
  res.json(await projects.saveOrgDesignDefaults(req.user.orgId, ProjectSettingsSchema.parse(req.body)));
}));

router.get('/:id/design-settings', validateParams(IdParam), asyncHandler(async (req, res) => {
  if (!req.user) throw Unauthorized();
  const project = await projects.ensureProjectForSettings(req.user.orgId, req.user.token, req.params.id!);
  res.json(ProjectSettingsSchema.parse(project?.designSettings ?? { rules: [], bands: [] }));
}));

router.put('/:id/design-settings', requireRole('designer'), validateParams(IdParam), validateBody(ProjectSettingsSchema), asyncHandler(async (req, res) => {
  if (!req.user) throw Unauthorized();
  const project = await projects.ensureProjectForSettings(req.user.orgId, req.user.token, req.params.id!);
  const settings = ProjectSettingsSchema.parse(req.body);
  const oldSettings = ProjectSettingsSchema.parse(project.designSettings ?? { rules: [], bands: [] });
  for (const band of oldSettings.bands) {
    const next = settings.bands.find(item => item.code === band.code);
    if (next && next.laminate.id !== band.laminate.id) throw BadRequest('An existing edge-band code cannot be reassigned');
    if (!next) settings.bands.push(band);
  }
  const result = await prisma.project.updateMany({
    where: { id: project.id, updatedAt: project.updatedAt },
    data: { designSettings: ProjectSettingsSchema.parse(settings) },
  });
  if (!result.count) throw BadRequest('Project settings changed. Refresh and try again');
  res.json(settings);
}));

const EdgeBandBody = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{1,24}$/),
  laminate: ProjectLaminateSchema,
});

router.post('/:id/design-settings/bands', requireRole('designer'), validateParams(IdParam), validateBody(EdgeBandBody), asyncHandler(async (req, res) => {
  if (!req.user) throw Unauthorized();
  const project = await projects.getOrThrow(req.user.orgId, req.params.id!);
  const band = EdgeBandBody.parse(req.body);
  const settings = ProjectSettingsSchema.parse(project.designSettings ?? { rules: [], bands: [] });
  const existing = settings.bands.find(item => item.code === band.code);
  if (existing && existing.laminate.id !== band.laminate.id) throw BadRequest('That code is linked to another laminate in this project');
  if (!existing) {
    settings.bands.push(band);
    const result = await prisma.project.updateMany({
      where: { id: project.id, updatedAt: project.updatedAt },
      data: { designSettings: ProjectSettingsSchema.parse(settings) },
    });
    if (!result.count) throw BadRequest('Project settings changed. Refresh and try again');
  }
  res.json(settings);
}));

router.get('/:id/design-settings/factory-tapes', validateParams(IdParam), asyncHandler(async (req, res) => {
  if (!req.user?.token) throw Unauthorized();
  const project = await projects.ensureProjectForSettings(req.user.orgId, req.user.token, req.params.id!);
  const lpId = Number(project?.lamnaPlusProjectId ?? req.params.id);
  if (!Number.isSafeInteger(lpId) || lpId < 1) throw BadRequest('Link the LamnaPlus project first');
  const [tapes, mappings] = await Promise.all([
    listEdgeBandingMasters(req.user.token, lpId), listEdgeBandingMasters(req.user.token, lpId, true),
  ]);
  res.json({ tapes, mappings });
}));

router.put('/:id/design-settings/factory-tapes', requireRole('designer'), validateParams(IdParam), asyncHandler(async (req, res) => {
  if (!req.user?.token) throw Unauthorized();
  const project = await projects.getOrThrow(req.user.orgId, req.params.id!);
  const lpId = Number(project.lamnaPlusProjectId);
  if (!Number.isSafeInteger(lpId) || lpId < 1) throw BadRequest('Link the LamnaPlus project first');
  const body = z.object({ code: EdgeBandBody.shape.code, masterId: z.number().int().positive() }).safeParse(req.body);
  if (!body.success) throw BadRequest('Choose a project code and a factory tape');
  const settings = ProjectSettingsSchema.parse(project.designSettings ?? { rules: [], bands: [] });
  if (!settings.bands.some(band => band.code === body.data.code)) throw BadRequest('Save the laminate code before mapping factory tape');
  res.json(await setLpProjectEdgeBand(req.user.token, lpId, body.data.code, body.data.masterId));
}));

const BoardSpec = z.object({
  outerId: z.coerce.number().int().positive(), innerId: z.coerce.number().int().positive().optional(),
  core: z.string().trim().min(1).max(120), thickness: z.coerce.number().positive().max(100),
});
const SetupBoard = BoardSpec.extend({
  width: z.number().int().positive().max(10000), length: z.number().int().positive().max(10000),
  hasGrain: z.boolean(), code: EdgeBandBody.shape.code,
});

async function boardSetupProject(orgId: string, id: string) {
  const project = await projects.getOrThrow(orgId, id);
  const lpId = Number(project.lamnaPlusProjectId);
  if (!Number.isSafeInteger(lpId) || lpId < 1) throw BadRequest('Link a LamnaPlus project first');
  return { lpId, settings: project.designSettings };
}

router.get('/:id/design-settings/factory-board', validateParams(IdParam), validateQuery(BoardSpec), asyncHandler(async (req, res) => {
  if (!req.user?.token) throw Unauthorized();
  const { lpId } = await boardSetupProject(req.user.orgId, req.params.id!);
  const spec = BoardSpec.parse(req.query);
  const core = namedBoardCore(spec.core);
  if (!core) throw BadRequest('Choose a core matching a LamnaPlus grade');
  const boards = (await listMaterialsForProject(req.user.token, lpId)).filter(board =>
    board.laminateMasterId === spec.outerId && (board.innerLaminateMasterId ?? null) === (spec.innerId ?? null) &&
    board.woodType === core && board.thickness === spec.thickness && sheetDimensions(board.boardSize));
  res.json({ boards });
}));

router.post('/:id/design-settings/factory-board', requireRole('designer'), validateParams(IdParam), validateBody(SetupBoard), asyncHandler(async (req, res) => {
  if (!req.user?.token) throw Unauthorized();
  const { lpId, settings } = await boardSetupProject(req.user.orgId, req.params.id!);
  const spec = SetupBoard.parse(req.body);
  const core = namedBoardCore(spec.core);
  if (!core) throw BadRequest('Choose a core matching a LamnaPlus grade');
  const bands = ProjectSettingsSchema.parse(settings ?? { rules: [], bands: [] }).bands;
  if (!bands.some(band => band.code === spec.code && [spec.outerId, spec.innerId].includes(band.laminate.id))) {
    throw BadRequest('Link the edge-band code to this panel’s inner or outer laminate');
  }
  const tapes = (await listEdgeBandingMasters(req.user.token, lpId, true)).filter(tape => tape.notation?.toUpperCase() === spec.code);
  if (tapes.length !== 1) throw BadRequest('Map the project code to exactly one physical tape before registering board stock');
  const board = await createMaterial(req.user.token, {
    project_id: lpId, catalogue_laminate_id: spec.outerId, laminate_name: '', require_unique_spec: true,
    inner_laminate_id: spec.innerId, wood_type: core, coreThicknessMm: spec.thickness,
    boardSize: [spec.width, spec.length].join('X'), hasGrain: spec.hasGrain ? 'yes' : 'no',
    edge_banding_master_id: tapes[0]!.id,
  });
  res.json(board);
}));

const LinkBody = z.object({
  lamnaPlusProjectId: z
    .union([z.coerce.number().int().min(1), z.null()])
    .optional(),
});

router.put(
  '/:id/lamnaplus-link',
  validateParams(IdParam),
  validateBody(LinkBody),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = LinkBody.parse(req.body);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const project = await (prisma as any).project.findFirst({
      where: { id: req.params.id!, orgId: user.orgId },
    });
    if (!project) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const updated = await (prisma as any).project.update({
      where: { id: project.id },
      data: {
        lamnaPlusProjectId:
          body.lamnaPlusProjectId == null ? null : String(body.lamnaPlusProjectId),
      },
      select: { id: true, name: true, lamnaPlusProjectId: true },
    });
    res.json(updated);
  })
);

router.delete(
  '/:id',
  validateParams(IdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    await projects.remove(user.orgId, user.id, req.params.id!);
    res.status(204).end();
  })
);

export default router;
