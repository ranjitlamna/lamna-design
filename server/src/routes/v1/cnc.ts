import { Router } from 'express';
import { z } from 'zod';
import { CutlistRowSchema } from '@lamna/types';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateBody } from '../../middleware/validate.js';
import { BadRequest, Forbidden, Unauthorized } from '../../errors.js';
import { requireRole } from '../../middleware/auth.js';
import {
  buildCncBundleText,
  normalizeBundleFormats,
  parseCncExportFormats,
} from '../../services/cnc/cnc-bundle.service.js';
import { env } from '../../config/env.js';
import { isCncBundleFormat, CNC_BUNDLE_FORMATS } from '@lamna/parametric';

const router = Router();

const BundleBodySchema = z.object({
  rows: z.array(CutlistRowSchema).min(1).max(5000),
  /** Subset of enabled formats; omit to use server default from `CNC_EXPORT_FORMATS`. */
  formats: z.array(z.string()).max(12).optional(),
  project: z.string().max(200).optional(),
  author: z.string().max(120).optional(),
  designId: z.string().max(128).optional(),
  designRevision: z.coerce.number().int().min(0).optional(),
  designVersionId: z.string().max(128).optional(),
});

router.get(
  '/formats',
  asyncHandler(async (req, res) => {
    if (!req.user) throw Unauthorized();
    const enabled = parseCncExportFormats();
    res.json({
      enabled,
      all: [...CNC_BUNDLE_FORMATS],
      labels: Object.fromEntries(
        [...CNC_BUNDLE_FORMATS].map((id) => [id, id === 'csv' ? 'Machine CAM CSV' : id.toUpperCase()])
      ),
    });
  })
);

router.post(
  '/bundle',
  requireRole('production'),
  validateBody(BundleBodySchema),
  asyncHandler(async (req, res) => {
    if (!req.user) throw Unauthorized();
    const body = BundleBodySchema.parse(req.body);
    const allowed = parseCncExportFormats();
    if (!allowed.length) {
      throw Forbidden(
        'CNC bundle export is disabled. Set CNC_EXPORT_FORMATS in the server environment (e.g. mpr,cix,pgmx,csv or *).'
      );
    }
    const requested = body.formats?.filter(isCncBundleFormat);
    const formats = normalizeBundleFormats(requested, allowed);
    if (!formats.length) {
      throw BadRequest(
        'No valid formats after applying server policy. Choose formats from GET /cnc/formats → enabled.'
      );
    }
    const bundle = buildCncBundleText(body.rows, formats, {
      project: body.project,
      author: body.author ?? req.user.id ?? 'lamna',
      pgmxFull: env.LAMNA_FF_PGMX_FULL,
      designId: body.designId,
      designRevision: body.designRevision,
      designVersionId: body.designVersionId,
    });
    res.json({ bundle, formatsUsed: formats });
  })
);

export default router;
