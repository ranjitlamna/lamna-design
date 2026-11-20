import path from 'node:path';
import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { env } from '../config/env.js';
import { logger } from '../logger.js';
import { blenderConvertEnabled, convertWithBlender } from './blender-convert.js';

export type CatalogModelSourceExt = '.skp' | '.blend' | '.obj' | '.fbx';

/**
 * Convert `.skp` / `.blend` / `.obj` / `.fbx` uploads to `.glb` via Blender.
 */
export async function convertSketchupOrBlendToGlb(
  buffer: Buffer,
  originalName: string
): Promise<{ modelUrl: string }> {
  const ext = path.extname(originalName).toLowerCase() as string;
  if (ext !== '.skp' && ext !== '.blend' && ext !== '.obj' && ext !== '.fbx') {
    throw new Error('convertSketchupOrBlendToGlb: expected .skp, .blend, .obj, or .fbx');
  }
  if (!blenderConvertEnabled()) {
    throw new Error(
      'BLENDER_PATH is not configured — cannot convert .skp/.blend/.obj/.fbx server-side. Upload .glb or install Blender.'
    );
  }

  const id = randomUUID();
  const staging = path.resolve(env.UPLOAD_DIR, 'import-staging');
  const failedDir = path.resolve(staging, 'failed');
  await fs.mkdir(staging, { recursive: true });
  const safeBase = path.basename(originalName).replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 120);
  const inPath = path.join(staging, `${id}-${safeBase}${ext}`);
  await fs.writeFile(inPath, buffer);

  try {
    const { outputUrl } = await convertWithBlender({
      mode:
        ext === '.blend'
          ? 'import_blend'
          : ext === '.obj'
            ? 'import_obj'
            : ext === '.fbx'
              ? 'import_fbx'
              : 'import_skp',
      inputPath: inPath,
      outputBasename: `${id}.glb`,
    });
    void fs.unlink(inPath).catch(() => undefined);
    return { modelUrl: outputUrl };
  } catch (err) {
    logger.warn({ err, inPath }, 'catalog skp/blend convert failed');
    await fs.mkdir(failedDir, { recursive: true });
    const failPath = path.join(failedDir, `${id}-${safeBase}${ext}`);
    try {
      await fs.rename(inPath, failPath);
    } catch {
      await fs.writeFile(failPath, buffer).catch(() => undefined);
    }
    throw err instanceof Error ? err : new Error(String(err));
  }
}
