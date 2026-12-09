import { describe, expect, it } from 'vitest';
import { RenderLightingSchema, type RenderLightingInput } from '@lamna/types';
import { lightingForProofFinal } from './render-lighting-proof.js';

const softbox = { ambientPercent: 12, widthMm: 500, heightMm: 800, sideMm: 100, forwardMm: 0,
  riseMm: 120, reflections: true, kelvin: 5600 };

describe('final from lighting proof', () => {
  it('does not reevaluate the Client presentation cutaway preset when finalizing a proof', () => {
    expect(lightingForProofFinal({ cyclesProof: true, autoCutawayDaylight: true, autoExposure: true }, 1.4))
      .toEqual({ cyclesDetail: true, exposure: 1.4 });
  });
  it('keeps the connected room balance recorded in the approved proof', () => {
    const proof = RenderLightingSchema.parse({
      cyclesProof: true, fixtureOutputOverrides: { spot: 25 }, connectedFixtureOutputOverrides: { spot: 8 },
    });
    const final = RenderLightingSchema.parse(lightingForProofFinal(proof));
    expect(final.fixtureOutputOverrides).toEqual({ spot: 25 });
    expect(final.connectedFixtureOutputOverrides).toEqual({ spot: 8 });
  });

  it('uses the measured room white balance in the approved final', () => {
    const proof: RenderLightingInput = { cyclesProof: true, meterWhiteBalance: true, timeOfDay: 'noon', exposure: 1 };
    const final = lightingForProofFinal(proof, undefined, undefined, undefined, { kelvin: 3056, tint: -24 });
    expect(final).toEqual({ cyclesDetail: true, timeOfDay: 'noon', exposure: 1,
      whiteBalanceKelvin: 3056, whiteBalanceTint: -24 });
    expect(lightingForProofFinal(proof)).toEqual({ cyclesDetail: true, timeOfDay: 'noon', exposure: 1 });
    expect(proof.meterWhiteBalance).toBe(true);
  });
  it('uses the evaluated sky and fixture levels without rerunning daylight balance', () => {
    const proof: RenderLightingInput = { cyclesProof: true, balanceDaylight: true, balanceDaylightPreserveSky: true,
      daylightFixtureSharePercent: 25, hdriStrength: 1, fixtureOutputPercent: 85, exposure: .4 };
    const levels = { hdriStrength: 8.143227, fixtureOutputPercent: 36 };
    expect(lightingForProofFinal(proof, undefined, undefined, levels))
      .toEqual({ cyclesDetail: true, ...levels, exposure: .4 });
    expect(lightingForProofFinal(proof)).toEqual({ cyclesDetail: true, hdriStrength: 1, fixtureOutputPercent: 85, exposure: .4 });
    expect(proof.balanceDaylight).toBe(true);
    expect(proof.balanceDaylightPreserveSky).toBe(true);
    expect(proof.daylightFixtureSharePercent).toBe(25);
  });

  it('pins the room light and white balance measured by the same daylight proof', () => {
    const proof = RenderLightingSchema.parse({
      cyclesProof: true, balanceDaylight: true, meterWhiteBalance: true,
      physicalWindowLight: true, timeOfDay: 'noon', exposure: 1, skyColorPercent: 0,
    });
    const final = lightingForProofFinal(proof, undefined, undefined,
      { hdriStrength: 11.754304, fixtureOutputPercent: 48 }, { kelvin: 4255, tint: -3 });
    expect(final).toEqual({
      cyclesDetail: true, physicalWindowLight: true, timeOfDay: 'noon', exposure: 1, skyColorPercent: 0,
      hdriStrength: 11.754304, fixtureOutputPercent: 48, whiteBalanceKelvin: 4255, whiteBalanceTint: -3,
    });
    expect(proof.balanceDaylight).toBe(true);
    expect(proof.meterWhiteBalance).toBe(true);
  });
  it('locks the evaluated exposure and power, including a zero EV reading', () => {
    const proof: RenderLightingInput = { cyclesProof: true, autoExposure: true, exposure: -1, tone: 'balanced',
      timeOfDay: 'noon', presentationFill: true, softbox, physicalWindowLight: true,
      independentBackdropExposure: true };
    const original = structuredClone(proof);
    const final = RenderLightingSchema.parse(lightingForProofFinal(proof, 0, .53));
    expect(final).toEqual({ cyclesDetail: true, exposure: 0, timeOfDay: 'noon', tone: 'balanced',
      presentationFill: true, physicalWindowLight: true, independentBackdropExposure: true,
      softbox: { ...Object.fromEntries(Object.entries(softbox).filter(([k]) => k !== 'ambientPercent')), fixedPowerW: .53 } });
    expect(proof).toEqual(original);
  });

  it('uses the saved exposure on meter fallback and keeps night roll-off', () => {
    expect(lightingForProofFinal({ cyclesProof: true, timeOfDay: 'night', exposure: .65, autoExposure: true }))
      .toEqual({ cyclesDetail: true, timeOfDay: 'night', exposure: .65, nightHighlightRolloff: true });
    expect(lightingForProofFinal({ cyclesProof: true, timeOfDay: 'night', autoExposure: true, nightHighlightRolloff: false }, 3))
      .toEqual({ cyclesDetail: true, timeOfDay: 'night', exposure: 3, nightHighlightRolloff: false });
  });

  it('promotes shadow fill with the measured watts and leaves an unresolved mode available', () => {
    const aimed = { ...softbox, meterAtAim: true, shadowFloorPercent: 35 };
    const proof = RenderLightingSchema.parse({ cyclesProof: true, presentationFill: true, softbox: aimed });
    expect(proof.softbox).toEqual(aimed);
    const { ambientPercent: _ratio, shadowFloorPercent: _floor, ...placement } = aimed;
    expect(lightingForProofFinal(proof, undefined, 6.14).softbox).toEqual({ ...placement, fixedPowerW: 6.14 });
    expect(lightingForProofFinal(proof).softbox).toEqual(aimed);
  });

  it('keeps the selected reflection strength when finalizing a metered proof', () => {
    const placement = { ...softbox, reflections: true, reflectionPercent: 35 };
    const proof = RenderLightingSchema.parse({ cyclesProof: true, presentationFill: true, softbox: placement });
    expect(lightingForProofFinal(proof, undefined, 2).softbox).toMatchObject({
      reflections: true, reflectionPercent: 35, fixedPowerW: 2,
    });
  });

  it('does not change fixed power, manual exposure, or overwrite an unavailable meter reading', () => {
    const { ambientPercent: _ratio, ...dimensions } = softbox;
    const fixed = { ...dimensions, fixedPowerW: 2 };
    expect(lightingForProofFinal({ cyclesProof: true, autoExposure: false, exposure: -.1, presentationFill: true, softbox: fixed }, 7, 9))
      .toEqual({ cyclesDetail: true, autoExposure: false, exposure: -.1, presentationFill: true, softbox: fixed });
    expect(lightingForProofFinal({ cyclesProof: true, presentationFill: true, softbox }, undefined, -1).softbox).toEqual(softbox);
  });
});
