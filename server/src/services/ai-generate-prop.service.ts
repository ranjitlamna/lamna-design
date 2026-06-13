import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { prisma } from '../db.js';
import { env } from '../config/env.js';
import { logger } from '../logger.js';
import { boxMesh, buildGlb, latheMesh, turnedLegProfile, type PropMesh } from '../lib/glb.js';
import { renderPropThumbnail } from '../lib/propThumbnail.js';

export type GeneratePropResult = {
  catalogItemId: string;
  name: string;
  status: 'draft' | 'queued';
  modelUrl?: string;
  thumbnailUrl?: string;
  note?: string;
};

type PropShape = 'turned-leg' | 'cylinder' | 'box';

export interface PropPlan {
  shape: PropShape;
  /** mm */
  width: number;
  /** mm */
  height: number;
  /** mm */
  depth: number;
  color: [number, number, number];
  colorName: string;
}

const COLOR_KEYWORDS: Array<{ re: RegExp; rgb: [number, number, number]; name: string }> = [
  { re: /\b(oak|natural wood)\b/i, rgb: [0.72, 0.55, 0.34], name: 'oak' },
  { re: /\bwalnut\b/i, rgb: [0.4, 0.26, 0.16], name: 'walnut' },
  { re: /\b(teak)\b/i, rgb: [0.55, 0.38, 0.22], name: 'teak' },
  { re: /\b(mahogany|rosewood)\b/i, rgb: [0.45, 0.2, 0.14], name: 'mahogany' },
  { re: /\b(white|matt white|matte white)\b/i, rgb: [0.92, 0.92, 0.9], name: 'white' },
  { re: /\bblack\b/i, rgb: [0.12, 0.12, 0.13], name: 'black' },
  { re: /\b(grey|gray)\b/i, rgb: [0.55, 0.56, 0.58], name: 'grey' },
  { re: /\b(green)\b/i, rgb: [0.28, 0.45, 0.31], name: 'green' },
  { re: /\b(blue|navy)\b/i, rgb: [0.23, 0.32, 0.5], name: 'blue' },
  { re: /\b(brass|gold)\b/i, rgb: [0.78, 0.64, 0.32], name: 'brass' },
];

/** Deterministic prompt → shape/dimensions/material plan (local generation path). */
export function planPropFromPrompt(prompt: string): PropPlan {
  const p = prompt.toLowerCase();

  // Dimensions: explicit "NNN mm" mentions, in order: height first if labelled.
  const mmMatches = [...p.matchAll(/(\d{2,4})\s*mm/g)].map((m) => Number(m[1]));
  const labelled = (label: string): number | undefined => {
    const m = p.match(new RegExp(`(\\d{2,4})\\s*mm\\s*(?:tall|high|height|${label})`));
    return m ? Number(m[1]) : undefined;
  };

  let shape: PropShape = 'box';
  if (/\b(turned|lathe|baluster|spindle)\b/.test(p) || /\bleg\b/.test(p)) shape = 'turned-leg';
  else if (/\b(cylinder|round|vase|pot|stool|column|tube)\b/.test(p)) shape = 'cylinder';

  let height = labelled('h') ?? mmMatches[0] ?? (shape === 'turned-leg' ? 720 : 450);
  height = Math.min(3000, Math.max(20, height));
  let width = mmMatches[1] ?? (shape === 'box' ? Math.round(height * 0.8) : Math.round(height * 0.12));
  width = Math.min(3000, Math.max(10, width));
  let depth = mmMatches[2] ?? width;
  depth = Math.min(3000, Math.max(10, depth));

  const colorHit = COLOR_KEYWORDS.find((c) => c.re.test(p));
  const color = colorHit?.rgb ?? ([0.62, 0.45, 0.28] as [number, number, number]);
  return { shape, width, height, depth, color, colorName: colorHit?.name ?? 'wood' };
}

export function meshFromPlan(plan: PropPlan): PropMesh {
  const wM = plan.width / 1000;
  const hM = plan.height / 1000;
  const dM = plan.depth / 1000;
  switch (plan.shape) {
    case 'turned-leg':
      return latheMesh(turnedLegProfile(hM, Math.max(wM, dM) / 2), 40);
    case 'cylinder':
      return latheMesh(
        [
          [Math.max(wM, dM) / 2, 0],
          [Math.max(wM, dM) / 2, hM],
        ],
        40
      );
    case 'box':
      return boxMesh(wM, hM, dM);
  }
}

/**
 * Text/image → draft catalog asset. Proxies to LamnaPlus 3D-gen when
 * configured; otherwise generates a real parametric GLB + rendered PNG
 * thumbnail locally (lathe / box meshes driven by prompt keywords).
 */
export async function generatePropDraft(args: {
  orgId: string;
  userId: string;
  prompt: string;
  imageBase64?: string;
}): Promise<GeneratePropResult> {
  const prompt = args.prompt.trim().slice(0, 500);
  if (!prompt) throw new Error('prompt required');

  const secret = env.LAMNAPLUS_WEBHOOK_SECRET?.trim();
  let modelUrl: string | undefined;
  let thumbnailUrl: string | undefined;
  let note: string | undefined;
  let status: 'draft' | 'queued' = 'draft';

  if (secret && env.AI_PROVIDER !== 'none') {
    const base = env.LAMNAPLUS_API_URL.replace(/\/$/, '');
    try {
      const res = await fetch(`${base}/internal/lamna-design/ai/generate-prop`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${secret}`,
          'X-Lamna-Org-Id': args.orgId,
        },
        body: JSON.stringify({
          prompt,
          imageBase64: args.imageBase64,
          userId: args.userId,
        }),
        signal: AbortSignal.timeout(120_000),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          modelBase64?: string;
          thumbnailBase64?: string;
          queued?: boolean;
          note?: string;
        };
        if (json.modelBase64) {
          const dir = path.resolve(env.UPLOAD_DIR);
          await fs.mkdir(dir, { recursive: true });
          const glbName = `${randomUUID()}.glb`;
          await fs.writeFile(path.join(dir, glbName), Buffer.from(json.modelBase64, 'base64'));
          modelUrl = `/uploads/${glbName}`;
        }
        if (json.thumbnailBase64) {
          const dir = path.resolve(env.UPLOAD_DIR);
          const pngName = `${randomUUID()}-thumb.png`;
          await fs.writeFile(path.join(dir, pngName), Buffer.from(json.thumbnailBase64, 'base64'));
          thumbnailUrl = `/uploads/${pngName}`;
        }
        if (json.queued) status = 'queued';
        note = json.note;
      } else {
        logger.warn({ status: res.status }, 'generate-prop upstream failed — using local generator');
        note = 'upstream_fallback';
      }
    } catch (err) {
      logger.warn({ err }, 'generate-prop upstream threw — using local generator');
      note = 'network_fallback';
    }
  }

  const plan = planPropFromPrompt(prompt);

  if (!modelUrl) {
    const mesh = meshFromPlan(plan);
    const glb = buildGlb(mesh, { name: prompt.slice(0, 60), baseColor: plan.color });
    const dir = path.resolve(env.UPLOAD_DIR);
    await fs.mkdir(dir, { recursive: true });
    const id = randomUUID();
    await fs.writeFile(path.join(dir, `${id}.glb`), glb);
    modelUrl = `/uploads/${id}.glb`;

    if (!thumbnailUrl) {
      const png = renderPropThumbnail(mesh, { size: 256, color: plan.color });
      await fs.writeFile(path.join(dir, `${id}-thumb.png`), png);
      thumbnailUrl = `/uploads/${id}-thumb.png`;
    }
    note = note ?? `local_paramgen:${plan.shape}`;
  }

  const name = prompt.length > 80 ? `${prompt.slice(0, 77)}…` : prompt;
  const created = await prisma.catalogItem.create({
    data: {
      orgId: args.orgId,
      name,
      type: 'decor',
      domain: 'module',
      category: 'ai-generated-draft',
      catalogChannels: JSON.stringify(['__draft__']),
      defaultWidth: plan.width,
      defaultHeight: plan.height,
      defaultDepth: plan.depth,
      defaultThick: 18,
      modelUrl,
      thumbnailUrl,
      description: `AI-generated draft (${plan.shape}, ${plan.colorName}) — approve in catalog admin before client visibility.\n\nPrompt: ${prompt}`,
    },
  });

  return {
    catalogItemId: created.id,
    name: created.name,
    status,
    modelUrl,
    thumbnailUrl,
    note,
  };
}
