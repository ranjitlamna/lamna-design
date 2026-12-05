import type { DecorInstance, Space } from '@lamna/types';
import polygonClipping, { type Pair, type Polygon } from 'polygon-clipping';
import { displayWorktopTopZ } from './cabinetStack.js';
import { catalogFurnitureParts, furnitureModelUrl, placedFurnitureModel } from './furniture.js';

function area(ring: Pair[]) {
  return Math.abs(ring.reduce((sum, [x, y], i) => {
    const [u, v] = ring[(i + 1) % ring.length]!;
    return sum + x * v - y * u;
  }, 0)) / 2;
}

/** Worktops crossed by a refrigerator at its saved position. No design mutation. */
export function refrigeratorWorktopConflicts(room: Space, item: DecorInstance): string[] {
  const model = placedFurnitureModel(item);
  if (model?.category !== 'appliance-cooling' || !room.worktops?.length) return [];
  const height = model.defaultHeight * item.scale * (item.sizeFactors?.height ?? 1);
  const parts = furnitureModelUrl(item) ? [{
    center: [item.position.x, item.z + height / 2, item.position.y],
    size: [model.defaultWidth * item.scale * (item.sizeFactors?.width ?? 1), height,
      model.defaultDepth * item.scale * (item.sizeFactors?.depth ?? 1)],
    yaw: item.orientation * Math.PI / 180,
  }] : catalogFurnitureParts(item);
  const conflicts: string[] = [];
  for (const top of room.worktops) {
    if (top.hidden) continue;
    const z = displayWorktopTopZ(top, room.modules, room.moduleStyles);
    const slab: Polygon = [top.polygon, ...(top.cutouts ?? [])].map(ring => ring.map(p => [p.x, p.y]));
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
