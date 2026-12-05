import { ceilingFixtureHeightAt, closedRoomBoundary, furnitureModelFit, placedFurnitureModel, pointInPolygon, type BlenderCamera } from '@lamna/parametric';
import type { DecorInstance, RenderLightingInput, Space } from '@lamna/types';

export function supportsFurnitureFill(item: DecorInstance) {
  const kind = placedFurnitureModel(item)?.decorKind;
  return kind === 'bed' || kind === 'sofa' || kind === 'chair';
}

/** Put a metered softbox beside the visible side of the selected furniture. */
export function furnitureFill(room: Space, item: DecorInstance, camera: BlenderCamera,
  night: boolean): RenderLightingInput['softbox'] {
  const boundary = closedRoomBoundary(room)?.map(([x, y]) => ({ x, y }));
  const fit = furnitureModelFit(item);
  if (!boundary || !fit || !supportsFurnitureFill(item)) return;

  const { x, y } = item.position;
  const target = { x, y, z: fit.bottom + fit.height * .72 };
  const dx = camera.pos[0] * 1000 - x, dy = camera.pos[1] * 1000 - y;
  const distance = Math.hypot(dx, dy);
  if (distance < 20 || !pointInPolygon(target, boundary)) return;

  const forward = { x: dx / distance, y: dy / distance };
  const side = { x: -forward.y, y: forward.x };
  const yaw = item.orientation * Math.PI / 180;
  const localX = Math.abs(forward.x * Math.cos(yaw) + forward.y * Math.sin(yaw));
  const localY = Math.abs(forward.x * Math.sin(yaw) - forward.y * Math.cos(yaw));
  const furnitureEdge = Math.min(fit.width / (2 * localX), fit.depth / (2 * localY));
  const widthMm = 1200;
  const heightMm = 800;
  for (const gap of [650, 450, 250]) {
    const offset = furnitureEdge + gap;
    const source = { x: x + forward.x * offset, y: y + forward.y * offset };
    // Check the aperture's enclosing footprint as well as its centre.
    const footprint = [-widthMm / 2, 0, widthMm / 2].flatMap(across =>
      [-heightMm / 2, 0, heightMm / 2].map(along => ({
        x: source.x + side.x * across + forward.x * along,
        y: source.y + side.y * across + forward.y * along,
      })));
    if (footprint.some(point => !pointInPolygon(point, boundary))) continue;
    const height = Math.min(2000, Math.min(...footprint.map(point => ceilingFixtureHeightAt(room, point))) - 460);
    if (height < target.z + 400) continue;
    return {
      roomPosition: { ...source, z: height }, roomTarget: target,
      widthMm, heightMm, sideMm: 0, forwardMm: 0, riseMm: 0,
      kelvin: night ? 3200 : 5600, spreadDeg: 110, reflections: false,
      ambientPercent: 35, meterAtAim: true,
    };
  }
}
