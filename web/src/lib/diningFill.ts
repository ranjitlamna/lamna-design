import { closedRoomBoundary, furnitureModelFit, pointInPolygon, type BlenderCamera } from '@lamna/parametric';
import type { DecorInstance, Space } from '@lamna/types';
import type { RenderLightingInput } from '../hooks/useRender';

/** Aim a broad fill at the camera-facing row of seats, using room coordinates. */
export function diningFill(room: Space, table: DecorInstance, camera: BlenderCamera): RenderLightingInput['softbox'] {
  const fit = furnitureModelFit(table);
  const boundary = closedRoomBoundary(room)?.map(([x, y]) => ({ x, y }));
  if (!fit || !boundary) return;

  const { x, y } = table.position;
  const angle = (table.orientation ?? 0) * Math.PI / 180;
  const along = { x: Math.cos(angle), y: Math.sin(angle) };
  const across = { x: -along.y, y: along.x };
  const viewX = camera.pos[0] * 1000 - x, viewY = camera.pos[1] * 1000 - y;
  const side = Math.sign(viewX * across.x + viewY * across.y) || 1;
  const offset = Math.max(-450, Math.min(450, viewX * along.x + viewY * along.y));
  const seat = side * (fit.depth / 2 + 250);
  const target = { x: x + across.x * seat, y: y + across.y * seat, z: fit.bottom + fit.height * .92 };
  const height = Math.min(2150, Math.min(...room.walls.filter(w => !w.hidden).map(w => w.height)) - 450);
  if (height < target.z + 450 || !pointInPolygon(target, boundary)) return;

  for (const clearance of [800, 550, 300]) {
    const distance = seat + side * clearance;
    const source = { x: x + along.x * offset + across.x * distance, y: y + along.y * offset + across.y * distance, z: height };
    if (!pointInPolygon(source, boundary)) continue;
    return {
      roomPosition: source, roomTarget: target,
      widthMm: 1200, heightMm: 800, sideMm: 0, forwardMm: 0, riseMm: 0,
      kelvin: 3000, spreadDeg: 100, reflections: false, fixedPowerW: 1.2,
    };
  }
}
