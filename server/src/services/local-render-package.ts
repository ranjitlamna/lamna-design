import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '../config/env.js';
import { prepareNativeRender, type NativeRenderParams } from './blender-renderer.js';

const scripts = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../scripts');
const publicFiles = path.resolve(scripts, '../../web/public');
const pathFields = new Set([
  'albedo', 'file', 'cabinetRoughness', 'cabinetNormal',
  'roughnessMap', 'normalMap', 'laminateAlbedo', 'laminateRoughnessMap', 'laminateNormalMap',
]);
const assetExtension = /^\.(?:png|jpe?g|webp|tiff?|exr|hdr|glb)$/i;
const maxAssetsBytes = 128 * 1024 * 1024;
let serverVersion: Promise<string | undefined> | undefined;

function blenderVersion() {
  if (!env.BLENDER_PATH) return undefined;
  return serverVersion ??= promisify(execFile)(env.BLENDER_PATH, ['--version'], {
    timeout: 10000, windowsHide: true,
  }).then(({ stdout }) => stdout.split(/\r?\n/)[0]).catch(() => {
    serverVersion = undefined;
    return undefined;
  });
}

export async function buildLocalRenderPackage(params: NativeRenderParams) {
  const { scene, stillFormat } = await prepareNativeRender(params);
  const roots = await Promise.all([scripts, publicFiles, path.resolve(env.UPLOAD_DIR), ...(env.HDRI_DIR ? [path.resolve(env.HDRI_DIR)] : [])]
    .map(root => fs.realpath(root).catch(() => root)));
  const assets: Record<string, string> = {};
  const byPath = new Map<string, string>();
  let total = 0;

  const addFile = async (source: string, key?: string) => {
    const existing = byPath.get(source);
    if (existing && !key) return existing;
    const absolute = await fs.realpath(source);
    const extension = path.extname(absolute);
    const allowed = roots.some(root => {
      const relative = path.relative(root, absolute);
      return relative && !relative.startsWith('..') && !path.isAbsolute(relative);
    });
    if (!allowed || !assetExtension.test(extension)) throw new Error('The render references a nonportable asset.');
    const stat = await fs.stat(absolute);
    if (!stat.isFile() || stat.size + total > maxAssetsBytes) {
      throw new Error('This scene exceeds the local render transfer limit. Choose Render server.');
    }
    const bytes = await fs.readFile(absolute);
    total += bytes.length;
    if (total > maxAssetsBytes) throw new Error('This scene exceeds the local render transfer limit.');
    const name = key ?? `assets/${createHash('sha256').update(bytes).digest('hex')}${extension.toLowerCase()}`;
    assets[name] = bytes.toString('base64');
    byPath.set(source, name);
    return name;
  };

  async function portable(value: unknown, key?: string): Promise<unknown> {
    if (typeof value === 'string' && key && pathFields.has(key) && path.isAbsolute(value)) {
      return addFile(value);
    }
    if (Array.isArray(value)) {
      const result = [];
      for (const item of value) result.push(await portable(item));
      return result;
    }
    if (value && typeof value === 'object') {
      const entries: Array<[string, unknown]> = [];
      for (const [name, field] of Object.entries(value)) {
        if (name === 'cataloguePhotoSpansMm' && field && typeof field === 'object') {
          const spans: Array<[string, unknown]> = [];
          for (const [file, dimensions] of Object.entries(field)) {
            spans.push([path.isAbsolute(file) ? await addFile(file) : file, dimensions]);
          }
          entries.push([name, Object.fromEntries(spans)]);
        } else entries.push([name, await portable(field, name)]);
      }
      return Object.fromEntries(entries);
    }
    return value;
  }

  // This is the custom HDRI override. Release-bundled lighting is read from
  // the same location by the matching companion and server scripts.
  for (const hdri of new Set([scene.lighting?.hdri, scene.lighting?.backdropHdri])) {
    if (!env.HDRI_DIR || !hdri) continue;
    if (hdri && path.basename(hdri) === hdri && /^[a-z0-9_ .-]+\.(?:hdr|exr)$/i.test(hdri)) {
      const source = path.resolve(env.HDRI_DIR, hdri);
      if (await fs.stat(source).then(stat => stat.isFile()).catch(() => false)) await addFile(source, 'hdri/' + hdri);
    }
  }

  return {
    scene: await portable(scene),
    assets,
    kind: params.kind,
    engine: params.engine ?? 'eevee',
    stillFormat: stillFormat ?? 'landscape',
    blenderVersion: await blenderVersion(),
    scriptHash: createHash('sha256').update(await fs.readFile(path.join(scripts, 'blender-render.py'))).digest('hex'),
  };
}
