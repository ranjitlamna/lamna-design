import fs from 'node:fs/promises';
import path from 'node:path';
import { env } from '../config/env.js';
import { logger } from '../logger.js';
import { enhancePngRegion } from '../lib/localImageOps.js';

export interface RefineResult {
  refined: boolean;
  outputPath: string;
  note?: string;
}

async function writeRefineOutput(inputPath: string, bytes: Buffer): Promise<string> {
  const outPath = inputPath.replace(/\.png$/i, `-refine-${Date.now()}.png`);
  await fs.writeFile(outPath, bytes);
  return outPath;
}

/**
 * In-paint / region refinement on a completed render. Generative path goes
 * through LamnaPlus when configured; otherwise a deterministic local
 * tone/contrast/saturation pass is applied inside the (feathered) mask region
 * so the feature works end-to-end without external providers.
 */
export async function refineRenderedImage(args: {
  inputPath: string;
  jobId: string;
  orgId: string;
  maskBase64?: string;
  prompt?: string;
}): Promise<RefineResult> {
  const buf = await fs.readFile(args.inputPath);
  const MAX_REFINE_BYTES = 40 * 1024 * 1024;
  if (buf.byteLength > MAX_REFINE_BYTES) {
    logger.info({ jobId: args.jobId, bytes: buf.byteLength }, 'render refine skipped: too large');
    return { refined: false, outputPath: args.inputPath, note: 'too_large' };
  }

  const maskBuf = args.maskBase64 ? Buffer.from(args.maskBase64, 'base64') : undefined;

  const localRefine = async (note: string): Promise<RefineResult> => {
    try {
      const out = enhancePngRegion(buf, maskBuf, {
        contrast: 0.4,
        saturation: 0.22,
        brightness: 0.03,
      });
      const outPath = await writeRefineOutput(args.inputPath, out);
      return { refined: true, outputPath: outPath, note };
    } catch (err) {
      logger.warn({ err, jobId: args.jobId }, 'local refine failed');
      return { refined: false, outputPath: args.inputPath, note: 'local_refine_failed' };
    }
  };

  const secret = env.LAMNAPLUS_WEBHOOK_SECRET?.trim();
  if (!secret) {
    return localRefine('local_refine');
  }

  const base64 = buf.toString('base64');
  const base = env.LAMNAPLUS_API_URL.replace(/\/$/, '');
  const url = `${base}/internal/lamna-design/render/refine`;

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${secret}`,
        'X-Requested-With': 'XMLHttpRequest',
        'X-Lamna-Org-Id': args.orgId,
      },
      body: JSON.stringify({
        jobId: args.jobId,
        imageBase64: base64,
        maskBase64: args.maskBase64,
        prompt: args.prompt?.trim() || undefined,
        mime: 'image/png',
        provider: env.RENDER_ENHANCE_PROVIDER || 'plus-stub',
      }),
      signal: AbortSignal.timeout(180_000),
    });
    if (!res.ok) {
      logger.warn({ status: res.status, jobId: args.jobId }, 'render refine upstream failed');
      return localRefine('local_refine_after_upstream_error');
    }
    const json = (await res.json()) as { refined?: boolean; imageBase64?: string; note?: string };
    if (json.refined && json.imageBase64) {
      const outPath = await writeRefineOutput(args.inputPath, Buffer.from(json.imageBase64, 'base64'));
      return { refined: true, outputPath: outPath, note: json.note };
    }
    return localRefine(json.note ?? 'local_refine_upstream_passthrough');
  } catch (err) {
    logger.warn({ err, jobId: args.jobId }, 'render refine threw');
    return localRefine('local_refine_after_network_error');
  }
}

export function publicUrlFromAbsolute(absPath: string): string {
  const rel = path.relative(path.resolve(env.UPLOAD_DIR), absPath);
  return `/uploads/${rel.replace(/\\/g, '/')}`;
}
