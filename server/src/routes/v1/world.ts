import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateQuery } from '../../middleware/validate.js';
import { BadRequest, Unauthorized } from '../../errors.js';
import { importPlotFromBuffer } from '../../services/world-import.service.js';
import { env } from '../../config/env.js';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 1 },
});

const PlotImportQuery = z.object({
  format: z.enum(['geojson', 'dxf']),
  /** GeoJSON only: `wgs84` (default) or raw site `mm` coordinates. */
  units: z.enum(['wgs84', 'mm']).optional(),
});

/**
 * POST /v1/world/plot-import — multipart `file` + query `format=geojson|dxf`.
 * Returns `{ polygon, centroid? }` in site-local mm for merging into `world.plotPolygon`.
 */
router.post(
  '/plot-import',
  validateQuery(PlotImportQuery),
  upload.single('file'),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const q = PlotImportQuery.parse(req.query);
    const file = req.file;
    if (!file?.buffer?.length) throw BadRequest('Missing multipart field `file`');

    try {
      const result = importPlotFromBuffer(file.buffer, q.format, q.units ?? 'wgs84');
      res.json(result);
    } catch (e) {
      throw BadRequest(e instanceof Error ? e.message : 'Plot import failed');
    }
  })
);

export default router;
