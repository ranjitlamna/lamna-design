import type { LaminateSample, Module, Space } from '@lamna/types';
import { moduleCarcassCenterYMm } from './cabinetStack.js';
import { matchFrontGrain, panelFinishKey, panelsOf, type PanelSolid } from './panelsOf.js';
import { modulePlanCenter } from './worktop.js';

/** Express the selected front in each cabinet's local frame, including reveal gaps and mounting height. */
export function roomFrontGrain(room: Pick<Space, 'modules' | 'moduleStyles'>, unitId: string, panelId: string,
  automatic?: LaminateSample) {
  const changes: { moduleId: string; samples: NonNullable<Module['panelSamples']>; changed: number }[] = [];
  const unit = room.modules.find(mod => mod.id === unitId);
  if (!unit) return changes;
  const styleFor = (id: string) => room.moduleStyles?.find(style => style.moduleId === id);
  const style = styleFor(unitId);
  const anchor = panelsOf(unit, undefined, { style }).find(panel => panel.id === panelId);
  if (!anchor) return changes;
  const anchorKey = panelFinishKey(anchor);
  const saved = unit.panelSamples?.[anchorKey]?.outer;
  const source = saved ?? automatic;
  if (!source) return changes;
  const center = modulePlanCenter(unit);
  const height = moduleCarcassCenterYMm(unit, style);
  const yaw = (unit.orientation ?? 0) * Math.PI / 180;
  let matched = false;
  for (const mod of room.modules) {
    if (mod.importMeshGeometry || mod.type === 'massing' || ((mod.orientation ?? 0) - (unit.orientation ?? 0)) % 360 !== 0) continue;
    const targetStyle = styleFor(mod.id);
    const target = modulePlanCenter(mod);
    const dx = center.x - target.x, dz = center.y - target.y;
    const origin: PanelSolid['origin'] = [
      anchor.origin[0] + dx * Math.cos(yaw) + dz * Math.sin(yaw),
      anchor.origin[1] + height - moduleCarcassCenterYMm(mod, targetStyle),
      anchor.origin[2] - dx * Math.sin(yaw) + dz * Math.cos(yaw),
    ];
    const result = matchFrontGrain(panelsOf(mod, undefined, { style: targetStyle }), { ...anchor, origin }, mod.panelSamples, source);
    matched ||= !!result?.matches;
    if (result?.changed) changes.push({ moduleId: mod.id, ...result });
  }
  if (!saved && matched) {
    const local = changes.find(change => change.moduleId === unit.id);
    const samples = local?.samples ?? { ...unit.panelSamples };
    samples[anchorKey] = { ...samples[anchorKey], outer: source };
    if (local) local.changed++;
    else changes.push({ moduleId: unit.id, samples, changed: 1 });
  }
  return changes;
}
