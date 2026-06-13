/**
 * Asset import endpoints for `.skp` (SketchUp) and `.blend` (Blender).
 *
 * The route just queues a conversion job — the heavy lifting happens in the
 * Blender worker (see `server/scripts/blender-convert.py` via `render-worker.ts`). The
 * worker:
 *
 *  - For `.skp` files: invokes the open-source `OpenSketchUp` add-on or
 *    Blender's built-in `bpy.ops.import_scene.skp` via the SketchUp SDK
 *    wrapper, then exports a clean `.glb` to `/uploads/imports/<id>.glb`.
 *  - For `.blend` files: opens the file headlessly with `--python` and
 *    exports the active scene's mesh objects to `.glb`.
 *
 * The endpoint returns a job id; the client polls
 * `GET /imports/:jobId` until status flips to `done`. On success the job
 * row carries the resulting `glbUrl` plus any decoded thumbnails.
 *
 * SECURITY: We accept a max file size of 50 MB and we never execute the
 * uploaded file's Python (Blender's `--python` is invoked with our own
 * trusted converter script). `.skp` files are read-only from Blender's
 * point of view.
 */
import { Router } from 'express';
import { z } from 'zod';
import multer from 'multer';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateParams } from '../../middleware/validate.js';
import { Unauthorized } from '../../errors.js';
import { prisma } from '../../db.js';
import path from 'node:path';
import { writeFile, mkdir } from 'node:fs/promises';
import { newId } from '@lamna/parametric';
import { enqueueConvert } from '../../services/render-queue.service.js';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
});

const IdParam = z.object({ jobId: z.string().min(1).max(128) });

const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads', 'imports');

router.post(
  '/',
  upload.single('file'),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    const f = req.file;
    if (!f) {
      res.status(400).json({ error: 'No file uploaded (expected multipart field "file")' });
      return;
    }
    const lower = f.originalname.toLowerCase();
    let kind: 'skp' | 'blend' | 'gltf' | 'ifc';
    if (lower.endsWith('.skp')) kind = 'skp';
    else if (lower.endsWith('.blend')) kind = 'blend';
    else if (lower.endsWith('.glb') || lower.endsWith('.gltf')) kind = 'gltf';
    else if (lower.endsWith('.ifc')) kind = 'ifc';
    else {
      res.status(400).json({ error: 'Unsupported file (.skp / .blend / .glb / .ifc only)' });
      return;
    }

    const jobId = newId('imp');
    await mkdir(UPLOAD_DIR, { recursive: true });
    const dest = path.join(UPLOAD_DIR, `${jobId}-${path.basename(lower)}`);
    await writeFile(dest, f.buffer);

    // Persist the job row. The Blender worker polls `RenderJob` for
    // `kind = 'import_*'` and runs the converter; we reuse that table to
    // keep the queue surface tiny.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const job = await (prisma as any).renderJob.create({
      data: {
        id: jobId,
        orgId: user.orgId,
        designId: req.body?.designId ?? '',
        kind: `import_${kind}`,
        status: kind === 'gltf' ? 'done' : 'queued',
        outputUrl: kind === 'gltf' ? `/uploads/imports/${path.basename(dest)}` : null,
      },
      select: { id: true, kind: true, status: true, outputUrl: true, createdAt: true },
    });

    if (kind === 'skp' || kind === 'blend' || kind === 'ifc') {
      await enqueueConvert({
        jobId,
        designId: req.body?.designId,
        kind: `import_${kind}` as 'import_skp' | 'import_blend' | 'import_ifc',
        inputPath: dest,
        outputBasename: `${jobId}.glb`,
      });
    }

    res.status(202).json({
      jobId: job.id,
      kind: job.kind,
      status: job.status,
      outputUrl: job.outputUrl,
      message:
        kind === 'gltf'
          ? 'Imported directly (.glb / .gltf is converter-free).'
          : `Queued ${kind.toUpperCase()} → glTF conversion. Poll GET /imports/${job.id} for status.`,
    });
  })
);

router.get(
  '/:jobId',
  validateParams(IdParam),
  asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw Unauthorized();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const job = await (prisma as any).renderJob.findFirst({
      where: { id: req.params.jobId, orgId: user.orgId },
      select: { id: true, kind: true, status: true, outputUrl: true, error: true, updatedAt: true },
    });
    if (!job) {
      res.status(404).json({ error: 'Job not found' });
      return;
    }
    res.json(job);
  })
);

export default router;
