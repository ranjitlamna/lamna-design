import type { KitchenWardrobePrefs, Module, Space } from '@lamna/types';
import { productionSelection } from '@lamna/parametric';
import { loadPinnedDesignState } from './pinned-design-version.js';

type SavedModule = Partial<Module> & { faceOverrides?: Array<{ material?: string }> };
type SavedSpace = Partial<Omit<Space, 'modules'>> & { modules?: SavedModule[] };
type SavedPreferences = Partial<KitchenWardrobePrefs> & { shutterMaterial?: string; worktopMaterial?: string };

/** Collect unique material slugs from design state for render enhance prompts (T11.3). */
export function summarizeMaterialsFromStateJson(stateJson: string | null | undefined): string {
  if (!stateJson?.trim()) return '';
  try {
    const parsed = JSON.parse(stateJson) as {
      rooms?: SavedSpace[];
      kwPrefs?: SavedPreferences[];
    };
    const slugs = new Set<string>();
    const add = (value: string | undefined) => {
      if (typeof value === 'string' && value.trim()) slugs.add(value.trim());
    };
    for (const room of parsed.rooms ?? []) {
      const selection = productionSelection(room.modules ?? []);
      for (const mod of room.modules ?? []) {
        if (mod.excludedFromProduction) continue;
        add(mod.material);
        Object.values(mod.faceFinish ?? {}).forEach(add);
        for (const finish of Object.values(mod.frontFinishes ?? {})) add(finish.material);
        for (const finish of Object.values(mod.panelFinishes ?? {})) add(finish.material);
        add(mod.countertopSpec?.material);
        add(mod.skirtingSpec?.material);
        for (const face of mod.faceOverrides ?? []) add(face.material);
      }
      for (const finish of room.moduleFinishes ?? []) {
        if (!selection.includes(finish.moduleId)) continue;
        for (const face of ['front', 'back', 'left', 'right', 'top', 'bottom'] as const) add(finish[face]?.material);
      }
      for (const top of room.worktops ?? []) if (selection.includesWorktop(top)) add(top.material);
      for (const item of room.decor ?? []) add([item.finishReference, item.tint].filter(Boolean).join(' '));
      for (const insert of room.wardrobeInternals ?? []) if (selection.includes(insert.moduleId)) add(insert.insertMaterial);
    }
    for (const kw of parsed.kwPrefs ?? []) {
      [kw.carcassMaterial, kw.backMaterial, kw.extFinish, kw.intFinish, kw.shutterMaterial,
        kw.countertopSpec?.material ?? kw.countertop ?? kw.worktopMaterial,
        kw.skirtingSpec?.material ?? kw.skirtingMaterial].forEach(add);
    }
    if (slugs.size === 0) return '';
    return `Use these project materials accurately: ${[...slugs].sort().join(', ')}.`;
  } catch {
    return '';
  }
}

export async function buildRenderMaterialPromptSuffix(
  designId: string,
  designVersionId: string
): Promise<string> {
  const stateJson = await loadPinnedDesignState(designId, designVersionId);
  if (!stateJson) throw new Error('Project materials could not be loaded for the submitted design revision');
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
