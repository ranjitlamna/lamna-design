import { Router } from 'express';
import multer from 'multer';
import path from 'node:path';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { dxfToSpace, emitDxf, InvalidDrawingOpening, parseDxf } from '@lamna/dwg';
import { resolveWorkscopeRooms } from '@lamna/parametric';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateParams } from '../../middleware/validate.js';
import { BadRequest, PayloadTooLarge, Unauthorized } from '../../errors.js';
import * as designs from '../../services/design.service.js';
import { env } from '../../config/env.js';
import * as dwgExport from '../../services/dwg-export.service.js';
import { dwgBufferToSpace } from '../../services/dwg-import.service.js';

const router = Router();
const IdParam = z.object({ id: z.string().min(1).max(128) });

const ExportDisplayQuery = z.object({
  displayLengthUnit: z.enum(['mm', 'cm', 'm', 'ft-in']).optional(),
  /** `aia` — A-WALL / A-DOOR / … ; default `lamna` — LMN_* layers */
  layerConvention: z.enum(['lamna', 'aia']).optional(),
});

function exportDxf(...args: Parameters<typeof emitDxf>) {
  try {
    return emitDxf(...args);
  } catch (error) {
    if (error instanceof InvalidDrawingOpening) throw BadRequest(error.message);
    throw error;
  }
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024 },
});

/**
 * Stream a Lamna design as a R12 ASCII DXF. The download is keyed off
 * the design's friendly name so it lands on disk as `<name>.dxf`. We
 * deliberately serve `application/dxf` (with `image/vnd.dxf` as the
 * second-best alternative) so downstream CAD tools recognise it
 * without needing a hint.
 */
router.get(
  '/:id/dxf',
  validateParams(IdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const detail = await designs.getDetail(user.orgId, req.params.id!);
    const q = ExportDisplayQuery.parse(req.query);
    const text = exportDxf(detail.state, {
      rooms: resolveWorkscopeRooms(detail.state),
      displayLengthUnit: q.displayLengthUnit,
      layerConvention: q.layerConvention,
    });
    const safe = (detail.name || 'design').replace(/[^a-z0-9-_]+/gi, '_').slice(0, 80);
    res.setHeader('Content-Type', 'application/dxf');
    res.setHeader('Content-Disposition', `attachment; filename="${safe}.dxf"`);
    res.send(text);
  })
);

/**
 * Native DWG export when `DWG_EXPORT_ODA_CMD` is configured; otherwise **503**
 * JSON with a DXF fallback path (T-W9b).
 */
router.get(
  '/:id/dwg',
  validateParams(IdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const detail = await designs.getDetail(user.orgId, req.params.id!);
    const q = ExportDisplayQuery.parse(req.query);
    const text = exportDxf(detail.state, {
      rooms: resolveWorkscopeRooms(detail.state),
      displayLengthUnit: q.displayLengthUnit,
      layerConvention: q.layerConvention,
    });
    const safe = (detail.name || 'design').replace(/[^a-z0-9-_]+/gi, '_').slice(0, 80);
    const result = await dwgExport.tryExportDwgFromDxfText(text, safe);
    if (result.ok) {
      res.setHeader('Content-Type', 'application/acad');
      res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
      res.send(result.buffer);
      return;
    }
    res.status(503).json({
      code: result.code,
      message: result.message,
      dxfPath: `/designs/${req.params.id}/dxf`,
    });
  })
);

/**
 * Import an **ASCII DXF** file as a new room appended to the target design.
 * (Binary **DWG** as a *tracing underlay* is handled by `POST /tracing/dwg`.)
 *
 * **Panel BOM:** TEXT or MTEXT on layer `LAMNA_PANEL_MANIFEST` may carry a
 * JSON manifest (`{ "module": { x,y,width,depth,height,... }, "panels": [...] }`)
 * using `PanelDefinition` shapes from `@lamna/types`. When present, the importer creates
 * one `custom` module with `customPanels` instead of generic cabinet boxes.
 *
 * The caller controls write conflicts via the standard `If-Match` header so
 * concurrent edits don't get clobbered. We never blindly replace the
 * existing rooms — DXF imports are additive and reversible via the
 * design's normal version history.
 */
router.post(
  '/:id/dxf-import',
  validateParams(IdParam),
  upload.single('file'),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    if (!req.file) throw BadRequest('Missing "file" form field');
    if (req.file.size > env.MAX_UPLOAD_MB * 1024 * 1024) throw PayloadTooLarge();
    const text = req.file.buffer.toString('utf8');
    if (!/SECTION/i.test(text) || !/ENTITIES/i.test(text)) {
      throw BadRequest('File does not look like an ASCII DXF (missing ENTITIES section)');
    }
    const parsed = parseDxf(text);
    if (
      parsed.walls.length === 0 &&
      parsed.modules.length === 0 &&
      parsed.dimensionHints.length === 0 &&
      parsed.hatchLoops.length === 0
    ) {
      throw BadRequest(
        'DXF contained no walls, cabinets, dimensions, or hatches on a recognised layer'
      );
    }
    const space = dxfToSpace(text, {
      name: (req.body?.roomName as string | undefined)?.trim() || `Imported ${new Date().toISOString().slice(0, 10)}`,
      idFactory: () => `dxf-${randomUUID()}`,
    });

    const detail = await designs.getDetail(user.orgId, req.params.id!);
    const ifMatch = req.header('if-match');
    const expectedRevision = parseIfMatch(ifMatch) ?? detail.currentRevision;
    const nextState = {
      ...detail.state,
      rooms: [...detail.state.rooms, space],
    };
    const updated = await designs.update(user.orgId, user.id, req.params.id!, {
      state: nextState,
      expectedRevision,
      message: `DXF import: ${space.walls.length} walls, ${space.modules.length} module(s), ${space.dimensions?.length ?? 0} dim(s), ${space.drafts?.length ?? 0} draft(s)`,
    });
    res.setHeader('ETag', `W/"${updated.currentRevision}"`).status(201).json({
      design: updated,
      summary: {
        walls: space.walls.length,
        modules: space.modules.length,
        dimensions: space.dimensions?.length ?? 0,
        drafts: space.drafts?.length ?? 0,
        layers: parsed.layers,
        roomId: space.id,
      },
    });
  })
);

/**
 * Import a **binary DWG** as a new room: server opens via `@node-projects/acad-ts`,
 * converts to ASCII DXF, then runs the same geometry path as `dxf-import`.
 */
router.post(
  '/:id/dwg-import',
  validateParams(IdParam),
  upload.single('file'),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    if (!req.file) throw BadRequest('Missing "file" form field');
    if (req.file.size > env.MAX_UPLOAD_MB * 1024 * 1024) throw PayloadTooLarge();
    const ext = path.extname(req.file.originalname || '').toLowerCase();
    if (ext !== '.dwg') throw BadRequest('Expected a .dwg file');

    let space;
    let parsed;
    try {
      ({ space, parsed } = dwgBufferToSpace(req.file.buffer, {
        name: (req.body?.roomName as string | undefined)?.trim() || `Imported ${new Date().toISOString().slice(0, 10)}`,
        idFactory: () => `dwg-${randomUUID()}`,
      }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.startsWith('DWG_OPEN_FAILED')) {
        throw BadRequest(
          'This DWG could not be read on the server. Save as ASCII DXF and use DXF import instead.'
        );
      }
      throw BadRequest(msg);
    }

    const detail = await designs.getDetail(user.orgId, req.params.id!);
    const ifMatch = req.header('if-match');
    const expectedRevision = parseIfMatch(ifMatch) ?? detail.currentRevision;
    const nextState = {
      ...detail.state,
      rooms: [...detail.state.rooms, space],
    };
    const updated = await designs.update(user.orgId, user.id, req.params.id!, {
      state: nextState,
      expectedRevision,
      message: `DWG import: ${space.walls.length} walls, ${space.modules.length} module(s), ${space.dimensions?.length ?? 0} dim(s), ${space.drafts?.length ?? 0} draft(s)`,
    });
    res.setHeader('ETag', `W/"${updated.currentRevision}"`).status(201).json({
      design: updated,
      summary: {
        walls: space.walls.length,
        modules: space.modules.length,
        dimensions: space.dimensions?.length ?? 0,
        drafts: space.drafts?.length ?? 0,
        layers: parsed.layers,
        roomId: space.id,
        source: 'dwg',
      },
    });
  })
);

function parseIfMatch(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const m = value.match(/^W?\/?"?(\d+)"?$/);
  return m ? Number(m[1]) : undefined;
}

export default router;
