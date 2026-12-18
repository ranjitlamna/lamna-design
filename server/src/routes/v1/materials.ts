import { Router } from 'express';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import { prisma } from '../../db.js';
import { Unauthorized, NotFound, BadRequest, PayloadTooLarge } from '../../errors.js';
import { requireRole } from '../../middleware/auth.js';
import * as audit from '../../services/audit.service.js';
import { env } from '../../config/env.js';
import {
  findMaterialAlbedoUrl,
  materialAlbedoFs,
  sniffImageExt,
  type AlbedoExt,
} from '../../lib/materialAlbedo.js';
import { CABINET_MAPS, deleteCabinetSurfaceMap, findCabinetSurfaceMap, saveCabinetSurfaceMap, validCabinetSurfaceMap } from '../../lib/cabinetSurfaceMap.js';

const router = Router();
const IdParam = z.object({ id: z.string().min(1).max(128) });

const BoardSizeSchema = z.object({
  length: z.number().positive().max(100_000),
  width: z.number().positive().max(100_000),
  qty: z.number().int().positive().max(10_000).optional(),
});

const CreateMaterialSchema = z.object({
  name: z.string().min(1).max(120),
  edgebandingNotation: z.string().max(32).optional(),
  pricePerSqm: z.number().nonnegative().optional(),
  grainDirection: z.enum(['length', 'width', 'none']).optional(),
  boardSizes: z.array(BoardSizeSchema).max(20).optional(),
});

const PatchMaterialSchema = CreateMaterialSchema.partial().extend({
  name: z.string().min(1).max(120).optional(),
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 1 },
});

type MaterialRow = {
  id: string;
  name: string;
  edgebandingNotation: string | null;
  pricePerSqm: number | null;
  grainDirection: string | null;
  boardSizes?: string | null;
};

function parseBoardSizes(raw: string | null | undefined) {
  if (!raw) return undefined;
  try {
    const parsed = z.array(BoardSizeSchema).safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

async function serializeMaterial(orgId: string, m: MaterialRow) {
  const [albedo, roughness, normal, metalness] = await Promise.all([findMaterialAlbedoUrl(orgId, m.id),
    ...CABINET_MAPS.map(kind => findCabinetSurfaceMap(orgId, m.id, kind))]);
  const boardSizes = parseBoardSizes(m.boardSizes);
  return {
    id: m.id,
    name: m.name,
    edgebandingNotation: m.edgebandingNotation ?? undefined,
    pricePerSqm: m.pricePerSqm ?? undefined,
    grainDirection: (m.grainDirection ?? undefined) as 'length' | 'width' | 'none' | undefined,
    ...(boardSizes ? { boardSizes } : {}),
    ...(albedo ? { pbr: { albedo } } : {}),
    ...(roughness ? { cabinetRoughness: roughness.url } : {}),
    ...(normal ? { cabinetNormal: normal.url } : {}),
    ...(metalness ? { cabinetMetalness: metalness.url } : {}),
  };
}

async function unlinkAlbedoFiles(orgId: string, materialId: string) {
  for (const ext of ['jpg', 'png'] as const) {
    try {
      await fs.unlink(materialAlbedoFs(orgId, materialId, ext));
    } catch {
      /* missing */
    }
  }
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const items = await prisma.material.findMany({
      where: { orgId: user.orgId },
      orderBy: { name: 'asc' },
    });
    res.json({
      items: await Promise.all(items.map((m) => serializeMaterial(user.orgId, m))),
    });
  })
);

router.post(
  '/',
  requireRole('admin'),
  validateBody(CreateMaterialSchema),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const body = CreateMaterialSchema.parse(req.body);
    const created = await prisma.material.create({
      data: {
        name: body.name,
        edgebandingNotation: body.edgebandingNotation,
        pricePerSqm: body.pricePerSqm,
        grainDirection: body.grainDirection,
        orgId: user.orgId,
        boardSizes: body.boardSizes ? JSON.stringify(body.boardSizes) : undefined,
      },
    });
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'material.create',
      subjectType: 'Material',
      subjectId: created.id,
    });
    res.status(201).json(await serializeMaterial(user.orgId, created));
  })
);

router.post(
  '/:id/albedo',
  validateParams(IdParam),
  upload.single('file'),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const existing = await prisma.material.findFirst({
      where: { id: req.params.id, orgId: user.orgId },
    });
    if (!existing) throw NotFound('Material not found');
    const file = req.file;
    if (!file?.buffer?.length) throw BadRequest('Missing image file (field: file)');
    if (file.size > env.MAX_UPLOAD_MB * 1024 * 1024) throw PayloadTooLarge();
    const ext = sniffImageExt(file.buffer);
    if (!ext) throw BadRequest('Albedo must be JPEG or PNG');
    await unlinkAlbedoFiles(user.orgId, existing.id);
    const dest = materialAlbedoFs(user.orgId, existing.id, ext as AlbedoExt);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(dest, file.buffer);
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'material.albedo.upload',
      subjectType: 'Material',
      subjectId: existing.id,
    });
    res.json(await serializeMaterial(user.orgId, existing));
  })
);

for (const kind of CABINET_MAPS) {
  const endpoint = `/:id/cabinet-${kind}`;
  router.post(endpoint, validateParams(IdParam), upload.single('file'), asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const material = await prisma.material.findFirst({ where: { id: req.params.id, orgId: user.orgId } });
    if (!material) throw NotFound('Material not found');
    const bytes = req.file?.buffer;
    if (!bytes?.length) throw BadRequest(`Missing ${kind} image (field: file)`);
    if (!validCabinetSurfaceMap(bytes, kind)) {
      throw BadRequest(`Cabinet ${kind} requires a valid ${kind === 'normal' ? 'RGB or RGBA ' : ''}PNG up to 4096 × 4096 pixels`);
    }
    await saveCabinetSurfaceMap(user.orgId, material.id, kind, bytes);
    await audit.record({ orgId: user.orgId, actorId: user.id, action: `material.cabinet-${kind}.upload`, subjectType: 'Material', subjectId: material.id });
    res.json(await serializeMaterial(user.orgId, material));
  }));

  router.delete(endpoint, validateParams(IdParam), asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const material = await prisma.material.findFirst({ where: { id: req.params.id, orgId: user.orgId } });
    if (!material) throw NotFound('Material not found');
    await deleteCabinetSurfaceMap(user.orgId, material.id, kind);
    await audit.record({ orgId: user.orgId, actorId: user.id, action: `material.cabinet-${kind}.delete`, subjectType: 'Material', subjectId: material.id });
    res.json(await serializeMaterial(user.orgId, material));
  }));
}

router.patch(
  '/:id',
  requireRole('admin'),
  validateParams(IdParam),
  validateBody(PatchMaterialSchema),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const existing = await prisma.material.findFirst({
      where: { id: req.params.id, orgId: user.orgId },
    });
    if (!existing) throw NotFound('Material not found');
    const body = PatchMaterialSchema.parse(req.body);
    const updated = await prisma.material.update({
      where: { id: existing.id },
      data: {
        ...(body.name != null ? { name: body.name } : {}),
        ...(body.edgebandingNotation !== undefined ? { edgebandingNotation: body.edgebandingNotation } : {}),
        ...(body.pricePerSqm !== undefined ? { pricePerSqm: body.pricePerSqm } : {}),
        ...(body.grainDirection !== undefined ? { grainDirection: body.grainDirection } : {}),
        ...(body.boardSizes !== undefined
          ? { boardSizes: body.boardSizes ? JSON.stringify(body.boardSizes) : null }
          : {}),
      },
    });
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'material.patch',
      subjectType: 'Material',
      subjectId: updated.id,
    });
    res.json(await serializeMaterial(user.orgId, updated));
  })
);

router.delete(
  '/:id',
  requireRole('admin'),
  validateParams(IdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const existing = await prisma.material.findFirst({
      where: { id: req.params.id, orgId: user.orgId },
    });
    if (!existing) throw NotFound('Material not found');
    await unlinkAlbedoFiles(user.orgId, existing.id);
    await Promise.all(CABINET_MAPS.map(kind => deleteCabinetSurfaceMap(user.orgId, existing.id, kind)));
    await prisma.material.delete({ where: { id: existing.id } });
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'material.delete',
      subjectType: 'Material',
      subjectId: existing.id,
    });
    res.status(204).end();
  })
);

export default router;
