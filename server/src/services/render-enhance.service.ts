import fs from 'node:fs/promises';
import path from 'node:path';
import { env } from '../config/env.js';
import { logger } from '../logger.js';
import {
  buildRenderMaterialPromptSuffix,
  composeEnhancePrompt,
} from './render-material-summary.service.js';

export interface EnhanceResult {
  enhanced: boolean;
  outputPath: string;
  note?: string;
}

export type RenderEnhancePayload = {
  designVersionId?: string;
  useProjectMaterials?: boolean;
  stylePrompt?: string;
  referenceImageDataUrl?: string;
  sceneLabel?: string;
  kind?: string;
  /** `preview` saves the grab. `enhance` calls a real provider only. */
  intent?: 'preview' | 'enhance';
};

const LOCAL_ENHANCE_PROVIDERS = new Set(['', 'sharp', 'plus-stub', 'local', 'local-tone']);

/** Real img2img: flag, Plus secret, and a provider that is not a local tone pass. */
export function aiEnhanceReady(): boolean {
  if (!env.RENDER_AI_ENHANCE) return false;
  if (!env.LAMNAPLUS_WEBHOOK_SECRET?.trim()) return false;
  const provider = (env.RENDER_ENHANCE_PROVIDER ?? '').trim().toLowerCase();
  return !LOCAL_ENHANCE_PROVIDERS.has(provider);
}

function referenceBase64FromPayload(payload: RenderEnhancePayload | undefined): string | undefined {
  const raw = payload?.referenceImageDataUrl?.trim();
  if (!raw) return undefined;
  const m = raw.match(/^data:[^;]+;base64,(.+)$/);
  return (m?.[1] ?? raw).slice(0, 500_000);
}

/**
 * Real enhance only. A missing flag, secret, or a local/`sharp` provider
 * returns the source path unchanged. Upstream failure does the same.
 * `enhanced: true` only when Plus returns an image.
 */
export async function enhanceRenderedImage(args: {
  inputPath: string;
  jobId: string;
  orgId: string;
  designId?: string;
  designVersionId?: string;
  useProjectMaterials?: boolean;
  stylePrompt?: string;
  sceneLabel?: string;
  referenceImageBase64?: string;
}): Promise<EnhanceResult> {
  if (!aiEnhanceReady()) {
    return { enhanced: false, outputPath: args.inputPath, note: 'provider_not_configured' };
  }

  const buf = await fs.readFile(args.inputPath);
  const secret = env.LAMNAPLUS_WEBHOOK_SECRET!.trim();
  const MAX_ENHANCE_BYTES = 60 * 1024 * 1024;
  if (buf.byteLength > MAX_ENHANCE_BYTES) {
    logger.info({ jobId: args.jobId, bytes: buf.byteLength }, 'render enhance skipped: too large');
    return { enhanced: false, outputPath: args.inputPath, note: 'too_large' };
  }
  const base64 = buf.toString('base64');
  const base = env.LAMNAPLUS_API_URL.replace(/\/$/, '');
  const url = `${base}/internal/lamna-design/render/enhance`;
  const materialSuffix =
    args.designId && args.designVersionId && args.useProjectMaterials !== false
      ? await buildRenderMaterialPromptSuffix(args.designId, args.designVersionId)
      : '';
  const prompt = composeEnhancePrompt(materialSuffix, args.stylePrompt, args.sceneLabel);
  const provider = env.RENDER_ENHANCE_PROVIDER.trim();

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
        mime: 'image/png',
        provider,
        prompt,
        ...(args.referenceImageBase64
          ? { referenceImageBase64: args.referenceImageBase64, referenceMime: 'image/jpeg' }
          : {}),
      }),
      signal: AbortSignal.timeout(120_000),
    });
    if (!res.ok) {
      logger.warn({ status: res.status, jobId: args.jobId }, 'render enhance upstream failed');
      return { enhanced: false, outputPath: args.inputPath, note: 'provider_failed' };
    }
    const json = (await res.json()) as { enhanced?: boolean; imageBase64?: string; note?: string };
    if (json.enhanced && json.imageBase64) {
      const outPath = args.inputPath.replace(/\.png$/i, '-enhanced.png');
      await fs.writeFile(outPath, Buffer.from(json.imageBase64, 'base64'));
      return { enhanced: true, outputPath: outPath, note: json.note };
    }
    return { enhanced: false, outputPath: args.inputPath, note: json.note ?? 'provider_failed' };
  } catch (err) {
    logger.warn({ err, jobId: args.jobId }, 'render enhance threw');
    return { enhanced: false, outputPath: args.inputPath, note: 'provider_failed' };
  }
}

/** Post-render enhance. Preview never enhances. A requested enhance that did not return an image throws. */
export async function applyPostRenderEnhance(args: {
  jobId: string;
  designId: string;
  outputUrl: string;
  payload: unknown;
  orgId: string;
}): Promise<{ outputUrl: string; enhanceMeta?: Record<string, unknown> }> {
  const payloadObj =
    args.payload && typeof args.payload === 'object' ? (args.payload as RenderEnhancePayload) : undefined;

  if (payloadObj?.intent === 'preview') return { outputUrl: args.outputUrl };
  if (payloadObj?.intent === 'enhance') {
    if (!aiEnhanceReady()) throw new Error('AI enhance is not configured');
  } else if (!aiEnhanceReady()) {
    return { outputUrl: args.outputUrl };
  }

  const fsPath = uploadsPathFromUrl(args.outputUrl);
  if (!fsPath) {
    if (payloadObj?.intent === 'enhance') throw new Error('AI enhance provider did not return an image');
    return { outputUrl: args.outputUrl };
  }

  const enh = await enhanceRenderedImage({
    inputPath: fsPath,
    jobId: args.jobId,
    orgId: args.orgId,
    designId: args.designId,
    designVersionId: payloadObj?.designVersionId,
    useProjectMaterials: payloadObj?.useProjectMaterials ?? true,
    stylePrompt: payloadObj?.stylePrompt,
    sceneLabel: payloadObj?.sceneLabel,
    referenceImageBase64: referenceBase64FromPayload(payloadObj),
  });

  if (payloadObj?.intent === 'enhance' && !enh.enhanced) {
    throw new Error(
      enh.note === 'too_large' ? 'Image too large to enhance' : 'AI enhance provider did not return an image',
    );
  }

  let nextUrl = args.outputUrl;
  if (enh.enhanced && enh.outputPath !== fsPath) {
    const rel = path.relative(path.resolve(env.UPLOAD_DIR), enh.outputPath);
    nextUrl = `/uploads/${rel.replace(/\\/g, '/')}`;
  }

  return {
    outputUrl: nextUrl,
    enhanceMeta: {
      aiEnhance: {
        enhanced: enh.enhanced,
        note: enh.note,
        originalOutputUrl: args.outputUrl,
      },
    },
  };
}

/** Resolve absolute filesystem path from a public `/uploads/...` URL. */
export function uploadsPathFromUrl(outputUrl: string): string | null {
  const m = outputUrl.match(/^\/uploads\/(.+)$/);
  if (!m) return null;
  return path.resolve(env.UPLOAD_DIR, ...m[1]!.split('/'));
}
