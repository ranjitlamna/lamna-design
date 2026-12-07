import type { DecorInstance, Space, Worktop } from '@lamna/types';
import polygonClipping, { type Pair, type Polygon } from 'polygon-clipping';
import { displayWorktopTopZ, resolveCabinetStack } from './cabinetStack.js';
import { catalogFurnitureParts, furnitureModelUrl, placedFurnitureModel } from './furniture.js';
import { modulePlanOutline } from './planDrawScale.js';
import { automaticWorktopForDisplay, worktopReplacesAutomaticTop } from './worktop.js';
import { productionSelection } from './workscope.js';

function area(ring: Pair[]) {
  return Math.abs(ring.reduce((sum, [x, y], i) => {
    const [u, v] = ring[(i + 1) % ring.length]!;
    return sum + x * v - y * u;
  }, 0)) / 2;
}

function worktopSlabs(room: Space) {
  const selection = productionSelection(room.modules);
  const authored = (room.worktops ?? []).filter(top =>
    !top.hidden && top.polygon.length >= 3 && selection.includesWorktop(top));
  const slabs: Array<Pick<Worktop, 'id' | 'polygon' | 'cutouts' | 'thickness' | 'topZ'>> =
    authored.map(top => ({ ...top, topZ: displayWorktopTopZ(top, room.modules, room.moduleStyles) }));

  for (const module of room.modules) {
    if (module.hidden || !selection.includes(module.id) ||
        authored.some(top => worktopReplacesAutomaticTop(top, module))) continue;
    const style = room.moduleStyles?.find(candidate => candidate.moduleId === module.id);
    const stack = resolveCabinetStack(module, style);
    if (stack.countertopMm <= 0) continue;
    const automatic = automaticWorktopForDisplay(module, style);
    // A square top uses the same plan outline as both box legs on an L corner.
    slabs.push({
      id: `automatic-countertop-${module.id}`,
      polygon: automatic?.polygon ?? modulePlanOutline(module),
      cutouts: automatic?.cutouts,
      thickness: stack.countertopMm,
      topZ: automatic?.topZ ?? stack.carcassTopMm + stack.countertopMm,
    });
  }
  return slabs;
}

/** Worktops crossed by a refrigerator at its saved position. No design mutation. */
export function refrigeratorWorktopConflicts(room: Space, item: DecorInstance): string[] {
  const model = placedFurnitureModel(item);
  if (model?.category !== 'appliance-cooling') return [];
  const slabs = worktopSlabs(room);
  if (!slabs.length) return [];
  const height = model.defaultHeight * item.scale * (item.sizeFactors?.height ?? 1);
  const parts = furnitureModelUrl(item) ? [{
    center: [item.position.x, item.z + height / 2, item.position.y],
    size: [model.defaultWidth * item.scale * (item.sizeFactors?.width ?? 1), height,
      model.defaultDepth * item.scale * (item.sizeFactors?.depth ?? 1)],
    yaw: item.orientation * Math.PI / 180,
  }] : catalogFurnitureParts(item);
  const conflicts: string[] = [];
  for (const top of slabs) {
    const z = top.topZ;
    const slab: Polygon = [top.polygon, ...(top.cutouts ?? []).filter(hole => hole.length >= 3)]
      .map(ring => ring.map(p => [p.x, p.y]));
    if (parts.some(({ center: [x, y, d], size: [w, h, l], yaw }) => {
      if (Math.min(y! + h! / 2, z) - Math.max(y! - h! / 2, z - top.thickness) <= .5) return false;
      const cos = Math.cos(yaw), sin = Math.sin(yaw);
      const face: Pair[] = [[-w!/2,-l!/2],[w!/2,-l!/2],[w!/2,l!/2],[-w!/2,l!/2]].map(([u,v]) =>
        [x! + u! * cos + v! * sin, d! - u! * sin + v! * cos]);
      return polygonClipping.intersection([face], slab).some(([outer, ...holes]) =>
        outer && area(outer) - holes.reduce((sum, hole) => sum + area(hole), 0) > 1);
    })) conflicts.push(top.id);
  }
  return conflicts;
}
