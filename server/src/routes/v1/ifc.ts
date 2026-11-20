/**
 * IFC export route (Phase 12 — 2026-05-07).
 *
 * `GET /api/v1/designs/:id/export.ifc` returns an `IFC4` STEP file built
 * from the design's current state. The exporter lives in
 * `@lamna/parametric/ifcExport`; it covers walls + slab + storey hierarchy
 * which is enough for a Revit / ArchiCAD round-trip sanity check.
 */
import { Router } from 'express';
import { z } from 'zod';
import multer from 'multer';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateParams } from '../../middleware/validate.js';
import { Unauthorized, BadRequest } from '../../errors.js';
import * as designs from '../../services/design.service.js';
import { designToIfc, importIfc } from '@lamna/parametric';
import { exportDesignBlend, blenderEnabled } from '../../services/blender-renderer.js';
import { findFirstBakedGlbPath, readGlbFileIfExists } from '../../services/ar-share-assets.service.js';
import { createReadStream } from 'node:fs';
import { stat, unlink } from 'node:fs/promises';

const router = Router({ mergeParams: true });

const IdParam = z.object({ id: z.string().min(1).max(128) });
const VersionIfParam = z.object({ id: z.string().min(1).max(128), versionId: z.string().min(1).max(128) });

const ExportDisplayQuery = z.object({
  displayLengthUnit: z.enum(['mm', 'cm', 'm', 'ft-in']).optional(),
});

router.get(
  '/:id/export.ifc',
  validateParams(IdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const detail = await designs.getDetail(user.orgId, req.params.id!);
    const q = ExportDisplayQuery.parse(req.query);
    const ifc = designToIfc(detail.state, detail.name, {
      displayLengthUnit: q.displayLengthUnit,
    });
    res.setHeader('Content-Type', 'application/x-step');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${detail.name.replace(/[^\w.-]+/g, '_')}.ifc"`
    );
    res.send(ifc);
  })
);

/**
 * BI-X4 — export IFC from a **pinned** `DesignVersion` (BIM pull links / round-trip).
 */
router.get(
  '/:id/versions/:versionId/export.ifc',
  validateParams(VersionIfParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const snap = await designs.getVersionSnapshot(
      user.orgId,
      req.params.id!,
      req.params.versionId!
    );
    const q = ExportDisplayQuery.parse(req.query);
    const ifc = designToIfc(snap.state, snap.name, {
      displayLengthUnit: q.displayLengthUnit,
    });
    res.setHeader('Content-Type', 'application/x-step');
    res.setHeader('ETag', `W/"ver-${snap.versionId}"`);
    res.setHeader('Cache-Control', 'private, max-age=60');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${snap.name.replace(/[^\w.-]+/g, '_')}-r${snap.revision}.ifc"`
    );
    res.send(ifc);
  })
);

/**
 * BI-X4 deepen — pinned GLB from baked room view (requires prior bake).
 */
router.get(
  '/:id/versions/:versionId/export.glb',
  validateParams(VersionIfParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const snap = await designs.getVersionSnapshot(
      user.orgId,
      req.params.id!,
      req.params.versionId!
    );
    const glbPath = findFirstBakedGlbPath(snap.state);
    if (!glbPath) {
      res.status(404).json({
        error: 'No baked GLB on this version — run POST /designs/:id/bake/:roomId first',
      });
      return;
    }
    const buf = await readGlbFileIfExists(glbPath);
    if (!buf) {
      res.status(404).json({ error: 'Baked GLB file missing on disk' });
      return;
    }
    res.setHeader('Content-Type', 'model/gltf-binary');
    res.setHeader('ETag', `W/"ver-glb-${snap.versionId}"`);
    res.setHeader('Cache-Control', 'private, max-age=60');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${snap.name.replace(/[^\w.-]+/g, '_')}-r${snap.revision}.glb"`
    );
    res.send(buf);
  })
);

/**
 * `.blend` export — closes Infurnia's "designs persist forever, downloadable
 * as .blend" parity gap. Requires `BLENDER_PATH` to be configured; returns
 * 503 otherwise so the client can show a helpful tooltip.
 */
router.get(
  '/:id/export.blend',
  validateParams(IdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    if (!blenderEnabled()) {
      res.status(503).json({
        error: 'Blender not configured on server (set BLENDER_PATH)',
      });
      return;
    }
    const detail = await designs.getDetail(user.orgId, req.params.id!);
    const { outputPath } = await exportDesignBlend({
      designId: detail.id,
      designName: detail.name,
    });
    const s = await stat(outputPath);
    res.setHeader('Content-Type', 'application/x-blender');
    res.setHeader('Content-Length', String(s.size));
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${detail.name.replace(/[^\w.-]+/g, '_')}.blend"`
    );
    const stream = createReadStream(outputPath);
    stream.pipe(res);
    stream.on('close', () => {
      void unlink(outputPath).catch(() => undefined);
    });
  })
);

/**
 * WS-D-30 phase 2 — IFC import. Accepts a STEP-21 IFC4 file (≤ 50 MB),
 * runs the in-process `importIfc` mapper, and merges the resulting walls
 * / doors / windows / furnishing modules into the design's first floor +
 * first room. Returns the import summary including any unmapped entities.
 *
 * `?dryRun=1` parses the file and returns the mapping without persisting,
 * so the UI can show a preview before the user commits.
 */
const ifcUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
});

function parseIfMatch(header: string | undefined): number | undefined {
  if (!header) return undefined;
  const m = header.match(/(?:W\/)?"?(\d+)"?/);
  return m && m[1] ? Number(m[1]) : undefined;
}

router.post(
  '/:id/ifc-import',
  validateParams(IdParam),
  ifcUpload.single('file'),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const f = req.file;
    if (!f) throw BadRequest('Missing multipart field "file"');
    const text = f.buffer.toString('utf8');
    if (!/^ISO-10303-21/.test(text.trim())) {
      throw BadRequest('Not a STEP-21 IFC file (missing ISO-10303-21 header)');
    }
    const mapped = importIfc(text);
    const summary = {
      walls: mapped.walls.length,
      doors: mapped.doors.length,
      windows: mapped.windows.length,
      modules: mapped.modules.length,
      slabs: mapped.slabs.length,
      unmapped: mapped.unmapped.length,
      source: mapped.source ?? null,
    };
    if (req.query.dryRun === '1' || req.query.dryRun === 'true') {
      res.json({ ok: true, dryRun: true, summary, mapped });
      return;
    }
    const detail = await designs.getDetail(user.orgId, req.params.id!);
    const ifMatch = req.header('if-match');
    const expectedRevision = parseIfMatch(ifMatch) ?? detail.currentRevision;
    const state = detail.state as {
      floors?: Array<{
        rooms?: Array<{
          walls?: unknown[];
          doors?: unknown[];
          windows?: unknown[];
          modules?: unknown[];
        }>;
      }>;
    };
    const room = state.floors?.[0]?.rooms?.[0];
    if (!room) {
      throw BadRequest('Design has no floor/room to merge into — create one first.');
    }
    room.walls = [...(room.walls ?? []), ...mapped.walls];
    room.doors = [...(room.doors ?? []), ...mapped.doors];
    room.windows = [...(room.windows ?? []), ...mapped.windows];
    room.modules = [...(room.modules ?? []), ...mapped.modules];
    const updated = await designs.update(user.orgId, user.id, detail.id, {
      state: state as never,
      expectedRevision,
      message: 'ifc-import',
    });
    res
      .setHeader('ETag', `W/"${updated.currentRevision}"`)
      .status(201)
      .json({ ok: true, summary, design: updated });
  })
);

export default router;
