import fs from 'node:fs/promises';
import path from 'node:path';
import { env } from '../config/env.js';
import { logger } from '../logger.js';
import { enhancePngRegion } from '../lib/localImageOps.js';
import {
  buildRenderMaterialPromptSuffix,
  composeEnhancePrompt,
} from './render-material-summary.service.js';

export interface EnhanceResult {
  enhanced: boolean;
  outputPath: string;
  note?: string;
}

async function localToneEnhance(args: {
  inputPath: string;
  jobId: string;
  buf: Buffer;
  note: string;
}): Promise<EnhanceResult> {
  try {
    const out = enhancePngRegion(args.buf, undefined, {
      contrast: 0.3,
      saturation: 0.15,
      brightness: 0.02,
    });
    const outPath = args.inputPath.replace(/\.png$/i, '-enhanced.png');
    await fs.writeFile(outPath, out);
    return { enhanced: true, outputPath: outPath, note: args.note };
  } catch (err) {
    logger.warn({ err, jobId: args.jobId }, 'local tone enhance failed');
    return { enhanced: false, outputPath: args.inputPath, note: 'local_enhance_failed' };
  }
}

/**
 * Optional post-Blender enhance pass. When `RENDER_AI_ENHANCE` is off, returns
 * the source path unchanged (byte-identical passthrough). When on, the
 * generative path goes through LamnaPlus img2img if configured; otherwise a
 * deterministic local tone/contrast pass runs so "enhance on" always yields an
 * enhanced image.
 */
export async function enhanceRenderedImage(args: {
  inputPath: string;
  jobId: string;
  orgId: string;
  designId?: string;
  useProjectMaterials?: boolean;
}): Promise<EnhanceResult> {
  if (!env.RENDER_AI_ENHANCE) {
    return { enhanced: false, outputPath: args.inputPath };
  }

  const buf = await fs.readFile(args.inputPath);

  const secret = env.LAMNAPLUS_WEBHOOK_SECRET?.trim();
  if (!secret) {
    return localToneEnhance({ ...args, buf, note: 'local_tone' });
  }
  // Base64 inflates ~1.33x; Plus large-body JSON limit defaults to 100 MB.
  // 8K panoramas can exceed that — skip rather than fail the render job.
  const MAX_ENHANCE_BYTES = 60 * 1024 * 1024;
  if (buf.byteLength > MAX_ENHANCE_BYTES) {
    logger.info({ jobId: args.jobId, bytes: buf.byteLength }, 'render enhance skipped: too large');
    return { enhanced: false, outputPath: args.inputPath, note: 'too_large' };
  }
  const base64 = buf.toString('base64');
  const base = env.LAMNAPLUS_API_URL.replace(/\/$/, '');
  const url = `${base}/internal/lamna-design/render/enhance`;
  const materialSuffix =
    args.designId && args.useProjectMaterials !== false
      ? await buildRenderMaterialPromptSuffix(args.designId, true)
      : '';
  const prompt = composeEnhancePrompt(materialSuffix);

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${secret}`,
        'X-Lamna-Org-Id': args.orgId,
      },
      body: JSON.stringify({
        jobId: args.jobId,
        imageBase64: base64,
        mime: 'image/png',
        provider: env.RENDER_ENHANCE_PROVIDER || 'sharp',
        prompt,
      }),
      signal: AbortSignal.timeout(120_000),
    });
    if (!res.ok) {
      logger.warn({ status: res.status, jobId: args.jobId }, 'render enhance upstream failed');
      return localToneEnhance({ ...args, buf, note: 'local_tone_after_upstream_error' });
    }
    const json = (await res.json()) as { enhanced?: boolean; imageBase64?: string; note?: string };
    if (json.enhanced && json.imageBase64) {
      const outPath = args.inputPath.replace(/\.png$/i, '-enhanced.png');
      await fs.writeFile(outPath, Buffer.from(json.imageBase64, 'base64'));
      return { enhanced: true, outputPath: outPath, note: json.note };
    }
    return { enhanced: false, outputPath: args.inputPath, note: json.note ?? 'passthrough' };
  } catch (err) {
    logger.warn({ err, jobId: args.jobId }, 'render enhance threw');
    return localToneEnhance({ ...args, buf, note: 'local_tone_after_network_error' });
  }
}

/** Resolve absolute filesystem path from a public `/uploads/...` URL. */
export function uploadsPathFromUrl(outputUrl: string): string | null {
  const m = outputUrl.match(/^\/uploads\/(.+)$/);
  if (!m) return null;
  return path.resolve(env.UPLOAD_DIR, ...m[1]!.split('/'));
}
