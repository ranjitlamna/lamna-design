import type { CatalogItem, DecorInstance, Point2D, Space } from '@lamna/types';
import { displayWorktopTopZ, resolveCabinetStack } from './cabinetStack.js';
import { pointInPolygon } from './placementWarnings.js';
import { modulePlanOutline } from './planDrawScale.js';
import { modulePlanCenter } from './worktop.js';

export function snapshotFurnitureModel(item: CatalogItem): DecorInstance['catalogModel'] {
  if (!item.decorKind) return undefined;
  return { name: item.name, category: item.category, decorKind: item.decorKind,
    skuCode: item.skuCode, variants: item.supplierVariants,
    ...(item.modelUrl && /^\/uploads\/[a-f\d-]{36}\.glb$/i.test(item.modelUrl) && { modelUrl: item.modelUrl }),
    defaultWidth: item.defaultWidth, defaultDepth: item.defaultDepth, defaultHeight: item.defaultHeight };
}

/** Catalogue quick-add may use the selected cabinet. Canvas clicks and drops use their actual plan point. */
export function placeCatalogDecor(item: CatalogItem, room: Space, point: Point2D, id: string, selectedModuleId?: string | null): DecorInstance {
  const catalogItemId = item.id ?? `built-in:decor:${item.name}`;
  const instance: DecorInstance = { id, catalogItemId, position: point, z: 0, orientation: 0, scale: 1,
    ...(item.decorKind && { catalogModel: snapshotFurnitureModel(item) }),
    drawingPrefix: item.decorKind && item.decorKind !== 'appliance' ? 'FF' : 'AP' };
  if (!/^built-in:decor:app-(?:hob-|induction-|cooktop-|mw-counter$|otg$)/.test(catalogItemId)) return instance;
  const tops = (room.worktops ?? []).filter(top => !top.hidden);
  const selected = room.modules.find(mod => mod.id === selectedModuleId && !mod.hidden);
  function supportAt(position: Point2D) {
    const mod = room.modules.find(candidate => !candidate.hidden &&
      resolveCabinetStack(candidate, room.moduleStyles?.find(s => s.moduleId === candidate.id)).countertopMm > 0 &&
      pointInPolygon(position, modulePlanOutline(candidate)));
    const orientation = -(mod?.orientation ?? 0);
    const surfaces = tops.filter(top => pointInPolygon(position, top.polygon));
    if (surfaces.length) return { position, orientation, z: Math.max(...surfaces.map(top => displayWorktopTopZ(top, room.modules, room.moduleStyles))) };
    if (!mod || tops.some(top => top.sourceModuleIds?.includes(mod.id) || pointInPolygon(modulePlanCenter(mod), top.polygon))) return;
    const stack = resolveCabinetStack(mod, room.moduleStyles?.find(s => s.moduleId === mod.id));
    return { position, orientation, z: stack.carcassTopMm + stack.countertopMm };
  }
  const support = (selected && supportAt(modulePlanCenter(selected))) ?? supportAt(point);
  return { ...instance, ...support };
}
