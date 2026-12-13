import type { RenderLightingInput, RoomRenderSetup } from '@lamna/types';

type SunSource = RoomRenderSetup['sunSource'];

export function resolveRenderSun(lighting: RenderLightingInput | undefined,
  requestedSource: SunSource | undefined, savedSource: SunSource | undefined): RenderLightingInput | undefined {
  const diffuse = requestedSource === 'diffuse' ||
    (requestedSource === undefined && lighting?.sun === undefined && savedSource === 'diffuse');
  if (!diffuse || lighting?.sun?.strength === 0 || (lighting?.timeOfDay === 'night' && !lighting.sun)) return lighting;

  // An omitted sun tells the worker to use the time-of-day preset.
  return { ...lighting, sun: { azimuthDeg: 0, elevationDeg: 0, ...lighting?.sun, strength: 0 } };
}
