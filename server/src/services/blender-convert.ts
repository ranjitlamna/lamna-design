/**
 * Blender headless asset converter.
 *
 * Wraps `server/scripts/blender-convert.py` for three use cases:
 *
 *   1. `.skp` → `.glb`   (SketchUp import)
 *   2. `.blend` → `.glb` (Blender import)
 *   3. `.glb` → `.blend` (Blender export — closes the "designs persist
 *      forever, downloadable as .blend" parity gap with Infurnia)
 *
 * The wrapper writes the output under `UPLOAD_DIR/imports/` (for imports)
 * or `UPLOAD_DIR/exports/` (for exports) and returns the public URL the
 * client should fetch. If `BLENDER_PATH` is not configured the function
 * throws — the caller (worker / route) is responsible for surfacing a
 * "blender not configured" error to the user.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { env } from '../config/env.js';
import { logger } from '../logger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export type ConvertMode =
  | 'import_blend'
  | 'import_skp'
  | 'import_ifc'
  | 'import_obj'
  | 'import_fbx'
  | 'export_blend';

export interface ConvertParams {
  mode: ConvertMode;
  /** Absolute path to the source asset (.skp / .blend / .glb). */
  inputPath: string;
  /**
   * Output filename without directory — the wrapper picks the directory
   * based on `mode` (imports → `imports/`, exports → `exports/`).
   */
  outputBasename: string;
}

export interface ConvertResult {
  outputPath: string;
  outputUrl: string;
}

function runBlender(args: string[], cwd: string): Promise<{ code: number; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(env.BLENDER_PATH || 'blender', args, { cwd, env: process.env });
    let stderr = '';
    let killed = false;
    const timer = setTimeout(() => {
      killed = true;
      child.kill('SIGKILL');
    }, env.BLENDER_TIMEOUT_MS);
    child.stderr?.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code: killed ? -1 : code ?? -1, stderr });
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ code: -1, stderr: stderr + String(err) });
    });
  });
}

/**
 * Convert an asset using the bundled Blender Python script. The output
 * format is fixed by the mode: imports always emit `.glb`, the export
 * always emits `.blend`.
 */
export async function convertWithBlender(params: ConvertParams): Promise<ConvertResult> {
  if (!env.BLENDER_PATH) {
    throw new Error('BLENDER_PATH not configured — Blender converter unavailable');
  }

  const subdir = params.mode === 'export_blend' ? 'exports' : 'imports';
  const outputDir = path.resolve(env.UPLOAD_DIR, subdir);
  await fs.mkdir(outputDir, { recursive: true });

  const ext = params.mode === 'export_blend' ? '.blend' : '.glb';
  const baseNoExt = path.parse(params.outputBasename).name;
  const outputPath = path.join(outputDir, `${baseNoExt}${ext}`);

  const scriptPath = path.resolve(__dirname, '../../scripts/blender-convert.py');

  logger.info({ mode: params.mode, inputPath: params.inputPath, outputPath }, 'spawning blender-convert');
  const { code, stderr } = await runBlender(
    [
      '--background',
      '--python',
      scriptPath,
      '--',
      '--mode',
      params.mode,
      '--input',
      params.inputPath,
      '--output',
      outputPath,
    ],
    path.dirname(scriptPath)
  );

  if (code !== 0) {
    logger.error({ code, stderr: stderr.slice(-2000) }, 'blender-convert failed');
    throw new Error(`Blender exited with code ${code}: ${stderr.slice(-500)}`);
  }

  const outputUrl = `/uploads/${subdir}/${path.basename(outputPath)}`;
  return { outputPath, outputUrl };
}

export const blenderConvertEnabled = (): boolean => Boolean(env.BLENDER_PATH);
