import { Router } from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/error-handler.js';
import { env } from '../../config/env.js';
import { BadRequest, PayloadTooLarge, Unauthorized, UnprocessableEntity } from '../../errors.js';
import {
  convertDwgUpload,
  convertDxfUpload,
  renderDwgTracingView,
  viewSlug,
} from '../../services/dwg-tracing.service.js';

const router = Router();

const ALLOWED_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
]);
const ALLOWED_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.pdf']);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024 },
});

const DwgRenderBody = z.object({
  assetId: z.string().uuid(),
  visibleLayers: z.array(z.string().max(256)).max(600),
});

/**
 * Upload a tracing reference (floor-plan scan, photo, or PDF page) for the
 * BackgroundLayer. Returns the public URL plus the natural pixel size when
 * known so the client can seed a sensible scale before manual calibration.
 */
router.post(
  '/upload',
  upload.single('file'),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    if (!req.file) throw BadRequest('Missing "file" form field');
    if (req.file.size > env.MAX_UPLOAD_MB * 1024 * 1024) throw PayloadTooLarge();
    const ext = path.extname(req.file.originalname).toLowerCase();
    if (!ALLOWED_EXT.has(ext) && !ALLOWED_MIME.has(req.file.mimetype)) {
      throw BadRequest('Only PNG, JPG, WebP and PDF files are allowed');
    }
    const id = randomUUID();
    const safeName = `trace-${id}${ext || '.png'}`;
    const dir = path.resolve(env.UPLOAD_DIR, 'tracing');
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, safeName), req.file.buffer);
    res.status(201).json({
      url: `/uploads/tracing/${safeName}`,
      mime: req.file.mimetype,
      bytes: req.file.size,
    });
  })
);

/**
 * Upload a `.dwg` as a tracing underlay: opens via `@node-projects/acad-ts`,
 * writes sidecar ASCII DXF + SVG view, returns layer list for UI toggles.
 */
router.post(
  '/dwg',
  upload.single('file'),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    if (!req.file) throw BadRequest('Missing "file" form field');
    if (req.file.size > env.MAX_UPLOAD_MB * 1024 * 1024) throw PayloadTooLarge();
    const ext = path.extname(req.file.originalname).toLowerCase();
    if (ext !== '.dwg') {
      throw BadRequest('Expected a .dwg file');
    }
    const assetId = randomUUID();
    try {
      const out = await convertDwgUpload(req.file.buffer, assetId);
      res.status(201).json({
        assetId,
        url: out.rasterUrl,
        mime: out.rasterMime,
        vectorDxfUrl: out.vectorDxfUrl,
        layers: out.layerNames,
        ...(out.sourcePixelWidth && out.sourcePixelHeight
          ? { sourcePixelWidth: out.sourcePixelWidth, sourcePixelHeight: out.sourcePixelHeight }
          : {}),
        bytes: req.file.size,
        dxfFallbackHint:
          'If a future DWG fails to open here, use Save As ASCII DXF in CAD and import via Design → DXF import, or export PNG/JPEG for tracing.',
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      const code = err instanceof Error ? (err as Error & { code?: string }).code : undefined;
      if (code === 'DWG_OPEN_FAILED' || msg.startsWith('DWG_OPEN_FAILED')) {
        throw UnprocessableEntity(
          'This DWG could not be read on the server. Save as ASCII DXF from your CAD tool and use Design → DXF import, or upload PNG/JPEG/WebP for image tracing.',
          { technical: msg }
        );
      }
      throw err;
    }
  })
);

/**
 * Upload an ASCII `.dxf` as a tracing underlay: parses via `@lamna/dwg`,
 * writes sidecar DXF + SVG view, returns layer list for UI toggles.
 */
router.post(
  '/dxf',
  upload.single('file'),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    if (!req.file) throw BadRequest('Missing "file" form field');
    if (req.file.size > env.MAX_UPLOAD_MB * 1024 * 1024) throw PayloadTooLarge();
    const ext = path.extname(req.file.originalname).toLowerCase();
    if (ext !== '.dxf') {
      throw BadRequest('Expected a .dxf file');
    }
    const assetId = randomUUID();
    try {
      const out = await convertDxfUpload(req.file.buffer, assetId);
      res.status(201).json({
        assetId,
        url: out.rasterUrl,
        mime: out.rasterMime,
        vectorDxfUrl: out.vectorDxfUrl,
        layers: out.layerNames,
        ...(out.sourcePixelWidth && out.sourcePixelHeight
          ? { sourcePixelWidth: out.sourcePixelWidth, sourcePixelHeight: out.sourcePixelHeight }
          : {}),
        bytes: req.file.size,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      const code = err instanceof Error ? (err as Error & { code?: string }).code : undefined;
      if (code === 'DXF_PARSE_FAILED' || msg.startsWith('DXF_PARSE_FAILED')) {
        throw UnprocessableEntity(
          'This DXF could not be parsed. Re-save as ASCII DXF from your CAD tool, or upload PNG/JPEG for image tracing.',
          { technical: msg }
        );
      }
      throw err;
    }
  })
);

/**
 * Re-render the SVG underlay with a subset of DWG layers visible (writes a
 * hashed view file under `/uploads/tracing/`).
 */
router.post(
  '/dwg-render',
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const parsed = DwgRenderBody.safeParse(req.body);
    if (!parsed.success) {
      throw BadRequest('Invalid body', parsed.error.flatten());
    }
    const { assetId, visibleLayers } = parsed.data;
    const { bytes, mime } = await renderDwgTracingView(assetId, visibleLayers);
    const slug = viewSlug(visibleLayers);
    const name = `trace-${assetId}-view-${slug}.svg`;
    const dir = path.resolve(env.UPLOAD_DIR, 'tracing');
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, name), bytes);
    res.status(201).json({
      url: `/uploads/tracing/${name}`,
      mime,
    });
  })
);

export default router;
