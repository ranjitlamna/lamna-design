import type { CatalogItem, DecorInstance, Point2D, Space, Worktop } from '@lamna/types';
import { displayWorktopTopZ, resolveCabinetStack } from './cabinetStack.js';
import { pointInPolygon } from './placementWarnings.js';
import { modulePlanOutline } from './planDrawScale.js';
import { modulePlanCenter } from './worktop.js';

const countertopAppliance = /^built-in:decor:app-(?:hob-|induction-|cooktop-|mw-counter$|otg$)/;

/** Keep objects seated on a single moved slab, not objects manually offset above it. */
export function worktopMountedDecorElevations(room: Space, tops: Worktop[]): Map<string, number> {
  const changed = new Map<string, number>();
  for (const item of room.decor ?? []) {
    const id = item.catalogItemId;
    const appliance = countertopAppliance.test(id);
    if (!appliance && !/^built-in:decor:(acc-|plant-tabletop|lt-table)/.test(id)) continue;
    if (id === 'built-in:decor:acc-curtains') continue;
    const onSurface = (top: Worktop) => !top.hidden && pointInPolygon(item.position, top.polygon) &&
      (appliance || !(top.cutouts ?? []).some(hole => pointInPolygon(item.position, hole)));
    const supports = (room.worktops ?? []).filter(top => onSurface(top) &&
      Math.abs(displayWorktopTopZ(top, room.modules, room.moduleStyles) - item.z) <= .5);
    if (supports.length !== 1) continue;
    const next = tops.find(top => top.id === supports[0]!.id);
    if (next && onSurface(next) && next.topZ !== supports[0]!.topZ) changed.set(item.id, next.topZ);
  }
  return changed;
}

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
