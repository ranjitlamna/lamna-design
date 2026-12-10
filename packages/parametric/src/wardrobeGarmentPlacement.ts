import type { DecorInstance, Space } from '@lamna/types';
import { moduleCarcassCenterYMm } from './cabinetStack.js';
import { orientedCustomBodyMesh } from './customBodyMesh.js';
import { builtInFurnitureModelUrl, furnitureModelFit, furnitureModelUrl } from './furniture.js';
import { wardrobeRail } from './wardrobeBoard.js';
import { wardrobeHookGeometry } from './wardrobeHookGeometry.js';
import { modulePlanCenter } from './worktop.js';

const hookClearanceMm = .2;
const upperArcDepthMm = 12;

/** Seat the catalog hook on a nearby rail without rotating or sliding the garment along it. */
export function wardrobeGarmentPlacement(room: Space, item: DecorInstance) {
  if (item.catalogModel?.modelUrl) return;
  const mesh = wardrobeHookGeometry[furnitureModelUrl(item) ?? '']
    ?? wardrobeHookGeometry[builtInFurnitureModelUrl(item.catalogItemId) ?? ''];
  const size = mesh && furnitureModelFit(item);
  if (!mesh || !size || !(size.width > 0 && size.depth > 0 && size.height > 0)) return;

  let nearestDistance = Infinity;
  let placement: Pick<DecorInstance, 'position' | 'z'> | undefined;
  for (const module of room.modules) {
    if (module.hidden || module.excludedFromProduction) continue;
    const style = room.moduleStyles?.find(value => value.moduleId === module.id);
    const center = modulePlanCenter(module);
    const angle = (module.orientation ?? 0) * Math.PI / 180;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const dx = item.position.x - center.x, dy = item.position.y - center.y;
    const along = dx * cos + dy * sin;
    const depth = -dx * sin + dy * cos;
    if (Math.abs(along) > module.width / 2 || Math.abs(depth) > module.depth / 2 || orientedCustomBodyMesh(module)) continue;

    const yaw = angle + item.orientation * Math.PI / 180;
    const garmentCos = Math.cos(yaw), garmentSin = Math.sin(yaw);
    const points = mesh.map(([x, y, z]) => ({
      along: x * size.width * garmentCos + y * size.depth * garmentSin + along,
      depth: -x * size.width * garmentSin + y * size.depth * garmentCos,
      height: z * size.height,
    }));
    const hookTop = Math.max(...points.map(point => point.height));
    const upperArc = points.filter(point => point.height >= hookTop - upperArcDepthMm);
    for (const insert of room.wardrobeInternals ?? []) {
      if (insert.moduleId !== module.id) continue;
      const rail = wardrobeRail(module, insert, style);
      if (!rail) continue;
      const [railAlong, railHeight, railDepth] = rail.origin;
      if (points.some(point => Math.abs(point.along - railAlong) >= rail.length / 2)) continue;
      const railElevation = moduleCarcassCenterYMm(module, style) + railHeight;
      const radius = rail.diameter / 2;
      const minDepth = Math.min(...upperArc.map(point => point.depth));
      const maxDepth = Math.max(...upperArc.map(point => point.depth));
      let smallestContactOffset = Infinity;
      let best: { depth: number; bottom: number; distance: number } | undefined;
      for (let offset = -maxDepth; offset <= -minDepth; offset += .25) {
        const restingDepth = railDepth + offset;
        let lift = -Infinity;
        let contactOffset = Infinity;
        for (const point of upperArc) {
          const radial = point.depth + offset;
          if (Math.abs(radial) >= radius) continue;
          const height = Math.sqrt(radius ** 2 - radial ** 2) - point.height;
          if (height <= lift) continue;
          lift = height;
          contactOffset = Math.abs(radial);
        }
        if (contactOffset > smallestContactOffset || !Number.isFinite(lift)) continue;
        lift += hookClearanceMm;
        const bottom = railElevation + lift;
        if (bottom < 0 || points.some(point => Math.hypot(point.depth + offset, point.height + lift) < radius)) continue;
        const distance = Math.hypot(restingDepth - depth, bottom - item.z);
        if (contactOffset === smallestContactOffset && best && distance >= best.distance) continue;
        smallestContactOffset = contactOffset;
        best = { depth: restingDepth, bottom, distance };
      }
      if (!best || best.distance >= nearestDistance) continue;
      nearestDistance = best.distance;
      const depthDelta = best.depth - depth;
      placement = {
        position: { x: item.position.x - sin * depthDelta, y: item.position.y + cos * depthDelta },
        z: best.bottom,
      };
    }
  }
  return placement;
}
