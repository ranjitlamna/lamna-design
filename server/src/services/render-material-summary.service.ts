import { prisma } from '../db.js';

async function loadLatestStateJson(designId: string): Promise<string | null> {
  const v = await prisma.designVersion.findFirst({
    where: { designId },
    orderBy: { createdAt: 'desc' },
    select: { state: true },
  });
  return v?.state ?? null;
}

/** Collect unique material slugs from design state for render enhance prompts (T11.3). */
export function summarizeMaterialsFromStateJson(stateJson: string | null | undefined): string {
  if (!stateJson?.trim()) return '';
  try {
    const parsed = JSON.parse(stateJson) as {
      rooms?: Array<{
        modules?: Array<{
          material?: string;
          faceOverrides?: Array<{ material?: string }>;
        }>;
      }>;
      kwPrefs?: Array<{
        carcassMaterial?: string;
        shutterMaterial?: string;
        worktopMaterial?: string;
        skirtingMaterial?: string;
      }>;
    };
    const slugs = new Set<string>();
    for (const room of parsed.rooms ?? []) {
      for (const mod of room.modules ?? []) {
        if (mod.material?.trim()) slugs.add(mod.material.trim());
        for (const fo of mod.faceOverrides ?? []) {
          if (fo.material?.trim()) slugs.add(fo.material.trim());
        }
      }
    }
    for (const kw of parsed.kwPrefs ?? []) {
      for (const key of ['carcassMaterial', 'shutterMaterial', 'worktopMaterial', 'skirtingMaterial'] as const) {
        const v = kw[key];
        if (typeof v === 'string' && v.trim()) slugs.add(v.trim());
      }
    }
    if (slugs.size === 0) return '';
    return `Use these project materials accurately: ${[...slugs].sort().join(', ')}.`;
  } catch {
    return '';
  }
}

export async function buildRenderMaterialPromptSuffix(
  designId: string,
  useProjectMaterials: boolean
): Promise<string> {
  if (!useProjectMaterials) return '';
  const stateJson = await loadLatestStateJson(designId);
  return summarizeMaterialsFromStateJson(stateJson);
}

export const RENDER_ENHANCE_BASE_PROMPT =
  'Photorealistic interior design render. Preserve exact geometry, proportions, and camera angle from the input image. Add realistic materials, natural daylight, soft shadows, and subtle lifestyle staging.';

/** Default when user does not supply a style prompt (SketchUp AI Render parity, rev 18). */
export const AI_VIEWPORT_DEFAULT_STYLE_PROMPT =
  'Warm natural daylight, realistic kitchen cabinet materials, marble or wood worktop, soft contact shadows, clean modern interior photography, no people.';

export function composeEnhancePrompt(
  materialSuffix: string,
  stylePrompt?: string,
  sceneLabel?: string
): string {
  const parts = [RENDER_ENHANCE_BASE_PROMPT];
  const scene = sceneLabel?.trim();
  if (scene) parts.push(`Scene: ${scene} interior.`);
  const mat = materialSuffix.trim();
  if (mat) parts.push(mat);
  const style = stylePrompt?.trim() || AI_VIEWPORT_DEFAULT_STYLE_PROMPT;
  parts.push(`Style direction: ${style}`);
  return parts.join(' ');
}
