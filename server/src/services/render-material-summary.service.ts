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
  'Photorealistic interior design render with improved lighting, materials, and color grading. Preserve exact geometry and camera.';

export function composeEnhancePrompt(materialSuffix: string): string {
  const trimmed = materialSuffix.trim();
  if (!trimmed) return RENDER_ENHANCE_BASE_PROMPT;
  return `${RENDER_ENHANCE_BASE_PROMPT} ${trimmed}`;
}
