import { namedBoardCore, panelFinishKey, panelsOf, productionRoom } from '@lamna/parametric';
import type { PanelMaterials, Space } from '@lamna/types';

type Finish = NonNullable<PanelMaterials['outer']>;

const finishKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();

/** Suggest exact name matches using catalogue identities already assigned in this room. */
export function legacyLaminateLinks(room: Space) {
  const visible = productionRoom(room);
  const units = visible.modules.filter(unit => !unit.hidden && unit.type !== 'massing' && !unit.importMeshGeometry)
    .map(unit => ({
      unit,
      panels: panelsOf(unit, undefined, { style: visible.moduleStyles?.find(style => style.moduleId === unit.id) }),
    }));
  const known = new Map<string, Map<number, Finish>>();
  for (const { panels } of units) {
    for (const panel of panels) {
      const finish = panel.panelMaterials?.outer;
      if (!finish) continue;
      const key = finishKey(finish.name);
      const candidates = known.get(key) ?? new Map<number, Finish>();
      candidates.set(finish.id, finish);
      known.set(key, candidates);
    }
  }
  return units.flatMap(({ unit, panels }) => {
    const matches = new Map<string, Finish>();
    for (const panel of panels) {
      // Explicitly bare faces and inner-only finishes carry design intent.
      if (panel.panelMaterials?.outer !== undefined || panel.panelMaterials?.inner || namedBoardCore(panel.material)) continue;
      const candidates = known.get(finishKey(panel.material));
      if (candidates?.size !== 1) continue;
      const [finish] = candidates.values();
      if (finish) matches.set(panelFinishKey(panel), finish);
    }
    if (!matches.size) return [];
    const panelMaterials = { ...unit.panelMaterials };
    for (const [key, finish] of matches) {
      panelMaterials[key] = { ...panelMaterials[key], outer: finish };
    }
    return [{ unitId: unit.id, panelMaterials, count: matches.size,
      names: [...new Set([...matches.values()].map(finish => finish.name))] }];
  });
}
