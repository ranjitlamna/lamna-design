import type { DecorInstance, Point2D, Space } from '@lamna/types';
import { bedLinenMesh } from './bedLinen.js';
import { catalogFurnitureParts, type FurniturePart } from './furniture.js';
import { pointInPolygon } from './placementWarnings.js';
import { roomPolygon } from './roomPolygon.js';
import { venetianBlindId } from './venetianBlind.js';

type Range = [min: number, max: number];
type Bounds = [along: Range, depth: Range, height: Range];

function curtainLocalBounds(part: FurniturePart, origin: Point2D, yaw: number): Bounds {
  const [x, height, y] = part.center;
  const [width, rise, depth] = part.size;
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const along = (x - origin.x) * cos - (y - origin.y) * sin;
  const offset = (x - origin.x) * sin + (y - origin.y) * cos;
  const relativeCos = Math.cos(part.yaw - yaw), relativeSin = Math.sin(part.yaw - yaw);
  const mesh = part.linen === 'curtain'
    ? bedLinenMesh('curtain', part.curtainPanel, part.curtainGather, part.curtainFold)
    : part.mesh;
  if (!mesh) {
    const halfAlong = (Math.abs(relativeCos) * width + Math.abs(relativeSin) * depth) / 2;
    const halfDepth = (Math.abs(relativeSin) * width + Math.abs(relativeCos) * depth) / 2;
    return [[along - halfAlong, along + halfAlong], [offset - halfDepth, offset + halfDepth], [height - rise / 2, height + rise / 2]];
  }

  const bounds: Bounds = [[Infinity, -Infinity], [Infinity, -Infinity], [Infinity, -Infinity]];
  const { positions } = mesh;
  function include(range: Range, value: number) {
    range[0] = Math.min(range[0], value);
    range[1] = Math.max(range[1], value);
  }
  for (let i = 0; i < positions.length; i += 3) {
    const localX = positions[i]! * width, localZ = positions[i + 2]! * depth;
    include(bounds[0], along + localX * relativeCos + localZ * relativeSin);
    include(bounds[1], offset - localX * relativeSin + localZ * relativeCos);
    include(bounds[2], height + positions[i + 1]! * rise);
  }
  return bounds;
}

const overlaps = (a: Range, b: Range) => a[0] < b[1] && b[0] < a[1];

/** Suggest an editor position that separates stock drapery from stock Venetian blinds. */
export function clearCurtainBlindOverlap(room: Space, item: DecorInstance): Point2D | undefined {
  if (item.catalogItemId !== 'built-in:decor:acc-curtains' || item.catalogModel?.modelUrl) return;
  const blinds = (room.decor ?? []).filter(blind => blind.catalogItemId === venetianBlindId && !blind.catalogModel?.modelUrl);
  if (!blinds.length) return;
  const ring = roomPolygon(room);
  if (ring.length < 3) return;

  const yaw = item.orientation * Math.PI / 180;
  const origin = item.position;
  const panels = catalogFurnitureParts(item).map(part => curtainLocalBounds(part, origin, yaw));
  const blindParts = blinds.flatMap(blind => catalogFurnitureParts(blind).map(part => curtainLocalBounds(part, origin, yaw)));
  const pairs = panels.flatMap(panel => blindParts.filter(blind => overlaps(panel[2], blind[2]))
    .map(blind => ({ panel, blind })));
  if (!pairs.some(({ panel, blind }) => overlaps(panel[0], blind[0]) && overlaps(panel[1], blind[1]))) return;

  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const toPlan = (along: number, depth: number): Point2D => ({
    x: origin.x + along * cos + depth * sin,
    y: origin.y - along * sin + depth * cos,
  });
  // The normal move brings the drape into the room. Lateral moves also
  // cover a perpendicular treatment in a corner.
  const inward = Math.sign(ring.reduce((sum, p) => sum + (p.x - origin.x) * sin + (p.y - origin.y) * cos, 0)) || 1;
  const clearance = 12;
  let nearest: { position: Point2D; distance: number } | undefined;
  for (const [axis, direction] of [[0, -1], [0, 1], [1, inward]] as const) {
    const cross = axis === 0 ? 1 : 0;
    const blocked = pairs.filter(({ panel, blind }) => overlaps(panel[cross], blind[cross]))
      .map(({ panel, blind }): Range => direction > 0
        ? [blind[axis][0] - panel[axis][1] - clearance, blind[axis][1] - panel[axis][0] + clearance]
        : [panel[axis][0] - blind[axis][1] - clearance, panel[axis][1] - blind[axis][0] + clearance])
      .sort((a, b) => a[0] - b[0]);
    let distance = 0;
    for (const [start, end] of blocked) {
      if (start > distance) break;
      distance = Math.max(distance, end);
    }
    if (!distance || (nearest && distance >= nearest.distance)) continue;
    const along = axis === 0 ? distance * direction : 0;
    const depth = axis === 1 ? distance * direction : 0;
    const inside = panels.every(([span, projection]) => span.every(x =>
      projection.every(y => pointInPolygon(toPlan(x + along, y + depth), ring))));
    if (inside) nearest = { position: toPlan(along, depth), distance };
  }
  return nearest?.position;
}
