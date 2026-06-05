import path from 'node:path';
import fs from 'node:fs/promises';
import { env } from '../config/env.js';
import type { DesignState } from '@lamna/types';

/**
 * Resolves a local path to a baked `.glb` for share AR (BI-V3).
 * Returns `null` if no suitable room GLB is present.
 */
export function findFirstBakedGlbPath(state: DesignState): string | null {
  for (const r of state.rooms ?? []) {
    const u = r.bakedViewUrl;
    if (!u) continue;
    if (!/\.glb($|\?)/i.test(u)) continue;
    const local = urlToLocalUploadPath(u);
    if (local) return local;
  }
  return null;
}

/**
 * Resolves an optional co-located `.usdz` next to the same basename as the GLB.
 */
export function siblingUsdzPath(glbPath: string): string {
  return glbPath.replace(/\.glb$/i, '.usdz');
}

function urlToLocalUploadPath(u: string): string | null {
  try {
    if (u.startsWith('http://') || u.startsWith('https://')) {
      const p = new URL(u).pathname;
      return pathToLocal(p);
    }
    if (u.startsWith('/')) return pathToLocal(u);
  } catch {
    return null;
  }
  return null;
}

function pathToLocal(urlPath: string): string | null {
  const ix = urlPath.indexOf('/uploads/');
  if (ix < 0) return null;
  const rel = urlPath.slice(ix + '/uploads/'.length);
  return path.join(path.resolve(env.UPLOAD_DIR), rel);
}

export async function readGlbFileIfExists(p: string): Promise<Buffer | null> {
  try {
    const st = await fs.stat(p);
    if (!st.isFile()) return null;
    return await fs.readFile(p);
  } catch {
    return null;
  }
}
