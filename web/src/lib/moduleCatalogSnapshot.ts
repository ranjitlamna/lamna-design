import type { CustomModule, Module, PanelDefinition } from '@lamna/types';
import { panelsOf, panelSolidToCutlistRow } from '@lamna/parametric';

/** Snapshot a placed module into a CustomModule payload for Save-as-SKU (K1). */
export function moduleToCustomModuleDraft(mod: Module, name: string): Omit<CustomModule, 'id' | 'createdAt'> {
  const panels: PanelDefinition[] =
    mod.customPanelsRaw?.length
      ? mod.customPanelsRaw
      : panelsOf(mod).map((s) => ({
          id: s.id,
          type: s.type,
          name: s.name,
          width: s.width,
          length: s.length,
          thick: s.thick,
          copies: 1,
          material: s.material,
          f: s.f,
          b: s.b,
          l: s.l,
          r: s.r,
        }));
  return {
    name: name.slice(0, 120) || `${mod.type} ${mod.width}×${mod.height}`,
    panels,
    defaultWidth: mod.width,
    defaultHeight: mod.height,
    defaultDepth: mod.depth,
    parameters: [],
  };
}

export function snapshotCutlistSignature(mod: Module): string {
  return panelsOf(mod)
    .map(panelSolidToCutlistRow)
    .map((r) => `${r.panel}|${r.width}|${r.length}|${r.thick}|${r.material}|${r.copies}`)
    .sort()
    .join(';');
}
