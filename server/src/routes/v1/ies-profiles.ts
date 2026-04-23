/**
 * IES profile management (Phase 11 — r5).
 *
 * The Blender renderer reads `.ies` files from `server/scripts/ies/` keyed
 * by the preset slug declared in {@link IES_PRESETS}. This route lets an
 * admin upload / replace those files at runtime so we don't have to redeploy
 * just to enable a new luminaire.
 *
 * Upload is intentionally simple: validate the key against `IES_PRESETS`,
 * spot-check the body for an IES header, and write to disk. The render
 * worker re-reads the directory on every job, so no restart is needed.
 */
import { Router } from 'express';
import multer from 'multer';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/error-handler.js';
import { validateParams } from '../../middleware/validate.js';
import { requireRole } from '../../middleware/auth.js';
import { Unauthorized, BadRequest, NotFound } from '../../errors.js';
import * as audit from '../../services/audit.service.js';
import { IES_PRESETS, IES_PRESET_KEYS, type IesPresetKey } from '../../services/blender-renderer.js';

const router = Router();

const IES_DIR = path.resolve(process.cwd(), 'scripts', 'ies');

const KeyParam = z.object({
  key: z.enum(IES_PRESET_KEYS as [IesPresetKey, ...IesPresetKey[]]),
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 1024 * 1024 }, // 1 MB — IES files are small text
});

interface ProfileRow {
  key: IesPresetKey;
  label: string;
  beamDeg: number;
  filename: string | null;
  installed: boolean;
  size: number | null;
  updatedAt: string | null;
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    if (!req.user) throw Unauthorized();
    const items: ProfileRow[] = await Promise.all(
      IES_PRESET_KEYS.map(async (key) => {
        const def = IES_PRESETS[key];
        if (!def.file) {
          return {
            key,
            label: def.label,
            beamDeg: def.beamDeg,
            filename: null,
            installed: false,
            size: null,
            updatedAt: null,
          };
        }
        const full = path.join(IES_DIR, def.file);
        try {
          const stat = await fs.stat(full);
          return {
            key,
            label: def.label,
            beamDeg: def.beamDeg,
            filename: def.file,
            installed: true,
            size: stat.size,
            updatedAt: stat.mtime.toISOString(),
          };
        } catch {
          return {
            key,
            label: def.label,
            beamDeg: def.beamDeg,
            filename: def.file,
            installed: false,
            size: null,
            updatedAt: null,
          };
        }
      })
    );
    res.json({ items, dir: IES_DIR });
  })
);

router.put(
  '/:key',
  requireRole('admin'),
  validateParams(KeyParam),
  upload.single('file'),
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const { key } = KeyParam.parse(req.params);
    const def = IES_PRESETS[key];
    if (!def.file) throw BadRequest(`Preset "${key}" does not accept an IES file (omni light).`);
    const f = (req as unknown as { file?: { buffer: Buffer; size: number; originalname: string } }).file;
    if (!f) throw BadRequest('Missing "file" field with the .ies upload.');

    const head = f.buffer.slice(0, 64).toString('latin1');
    if (!head.includes('IESNA')) {
      throw BadRequest('File does not look like an IES profile (missing IESNA header).');
    }

    await fs.mkdir(IES_DIR, { recursive: true });
    const dest = path.join(IES_DIR, def.file);
    await fs.writeFile(dest, f.buffer);

    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'ies.upload',
      subjectType: 'IesProfile',
      subjectId: key,
      meta: { size: f.size, originalName: f.originalname },
    });

    res.json({ key, filename: def.file, size: f.size, updatedAt: new Date().toISOString() });
  })
);

router.delete(
  '/:key',
  requireRole('admin'),
  validateParams(KeyParam),
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const { key } = KeyParam.parse(req.params);
    const def = IES_PRESETS[key];
    if (!def.file) throw BadRequest(`Preset "${key}" has no file to remove.`);
    const target = path.join(IES_DIR, def.file);
    try {
      await fs.unlink(target);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') throw NotFound('Profile not installed');
      throw err;
    }
    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'ies.delete',
      subjectType: 'IesProfile',
      subjectId: key,
    });
    res.json({ key, removed: true });
  })
);

export default router;
