import type { DaylightBalanceLevels, RenderLightingInput } from '@lamna/types';

/** Keep what the designer saw in the proof while changing the integrator quality. */
export function lightingForProofFinal(
  proof: RenderLightingInput,
  meteredExposure?: number,
  meteredWatts?: number,
  daylightBalance?: DaylightBalanceLevels,
  whiteBalance?: { kelvin: number; tint: number },
): RenderLightingInput {
  const { cyclesProof: _proof, autoCutawayDaylight: _cutaway, ...lighting } = proof;
  if (lighting.balanceDaylight) {
    delete lighting.balanceDaylight;
    delete lighting.balanceDaylightPreserveSky;
    delete lighting.daylightFixtureSharePercent;
    if (daylightBalance) Object.assign(lighting, daylightBalance);
  }
  if (lighting.meterWhiteBalance) {
    delete lighting.meterWhiteBalance;
    if (whiteBalance) {
      lighting.whiteBalanceKelvin = whiteBalance.kelvin;
      lighting.whiteBalanceTint = whiteBalance.tint;
    }
  }
  lighting.cyclesDetail = true;
  if (lighting.autoExposure) {
    delete lighting.autoExposure;
    // With no meter reading the proof was encoded at the saved exposure.
    if (meteredExposure !== undefined) lighting.exposure = meteredExposure;
    if (lighting.timeOfDay === 'night') lighting.nightHighlightRolloff ??= true;
  }
  if (lighting.presentationFill && lighting.softbox?.ambientPercent !== undefined &&
      meteredWatts !== undefined && meteredWatts > 0 && meteredWatts <= 100000) {
    const { ambientPercent: _ratio, shadowFloorPercent: _floor, ...softbox } = lighting.softbox;
    lighting.softbox = { ...softbox, fixedPowerW: meteredWatts };
  }
  return lighting;
}
