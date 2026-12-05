import type { RenderLightingInput } from '../hooks/useRender';

type Softbox = NonNullable<RenderLightingInput['softbox']>;

/** Move towards a pinned target. Constant angular size and radiance preserve its direct highlight. */
export function shortenSoftboxDistance(box: Softbox, distanceMm: number): Softbox | undefined {
  const { roomPosition: source, roomTarget: target, fixedPowerW } = box;
  if (!source || !target || !fixedPowerW || !Number.isFinite(distanceMm) || distanceMm < 100) return;
  const dx = source.x - target.x, dy = source.y - target.y, dz = source.z - target.z;
  const ratio = distanceMm / Math.hypot(dx, dy, dz);
  if (ratio >= 1) return;
  const widthMm = box.widthMm * ratio, heightMm = box.heightMm * ratio;
  if (Math.min(widthMm, heightMm) < 50) return;
  return {
    ...box, widthMm, heightMm, fixedPowerW: fixedPowerW * ratio ** 2,
    roomPosition: { x: target.x + dx * ratio, y: target.y + dy * ratio, z: target.z + dz * ratio },
  };
}
