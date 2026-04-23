/**
 * Merge optional per-face / per-edge defaults from a {@link CatalogItem}
 * onto a freshly placed {@link Module}. Runs **after** {@link applyKwPrefs}
 * so catalog-specific overrides win over generic kitchen/wardrobe prefs.
 */
import type { CatalogItem, Module, ModuleStyle } from '@lamna/types';

export function applyCatalogModuleDefaults(item: CatalogItem, mod: Module): Module {
  const out: Module = { ...mod };
  const ff = item.defaultFaceFinish;
  if (ff && Object.keys(ff).length > 0) {
    out.faceFinish = { ...(out.faceFinish ?? {}), ...ff };
  }
  const eb = item.defaultEdgeBands;
  if (eb && Object.keys(eb).length > 0) {
    out.edgeBands = { ...(out.edgeBands ?? {}), ...eb };
  }
  const mp = item.moduleParameters;
  if (mp && mp.length > 0) {
    const next: Record<string, number> = { ...(out.customParameterValues ?? {}) };
    for (const p of mp) {
      if (next[p.name] === undefined) {
        next[p.name] = Math.min(p.max, Math.max(p.min, p.default));
      }
    }
    out.customParameterValues = next;
  }
  return out;
}

/**
 * `ModuleStyle` row to upsert after a catalog drop: kitchen/wardrobe prefs
 * win; otherwise the catalog row's `defaultDoorStyle` is applied.
 */
export function catalogDropModuleStyle(
  item: CatalogItem,
  placedModuleId: string,
  kwStyle: ModuleStyle | undefined
): ModuleStyle | undefined {
  if (kwStyle) return kwStyle;
  if (item.defaultDoorStyle) return { moduleId: placedModuleId, doorStyle: item.defaultDoorStyle };
  return undefined;
}
