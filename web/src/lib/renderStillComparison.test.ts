import { describe, expect, it } from 'vitest';
import type { RenderJob, RenderJobPayload } from '../hooks/useRender';
import { stillComparisonKey, stillLightingDifferences } from './renderStillComparison';

const settings: RenderJobPayload = {
  designVersionId: 'revision-1', roomId: 'living', engine: 'cycles-gpu', renderCompute: 'cycles-cpu',
  camera: { pos: [1, 2, 1.4], target: [2, 3, 1.1], fovDeg: 44 },
  catalogueSwatches: { '7': 'original.jpg' },
};
const job: RenderJob = { id: 'reference', designId: 'home', kind: 'still_hd', status: 'done', creditCost: 1,
  outputUrl: '/renders/reference.png', createdAt: '2026-11-30T12:00:00Z', payload: settings };

describe('same-view lighting comparison', () => {
  it('compares measured exposure separately from the auto compensation setting', () => {
    const auto = { autoExposure: true, exposure: 0 };
    expect(stillLightingDifferences(auto, auto, [], { before: 4.11, after: 6.63 }))
      .toEqual([{ label: 'Applied exposure', before: '4.11 EV', after: '6.63 EV' }]);
    expect(stillLightingDifferences(auto, { exposure: 4.11 }, [], { before: 4.11 })).toEqual([
      { label: 'Exposure mode', before: 'Auto', after: 'Manual' },
      { label: 'Exposure compensation', before: '0 EV', after: 'Not used' },
    ]);
    expect(stillLightingDifferences(auto, auto, [], { after: 0 })).toEqual([
      { label: 'Applied exposure', before: 'Not recorded', after: '0 EV' },
    ]);
  });
  it('pairs finished native stills at the same saved composition even when the lighting changes', () => {
    const other = { ...job, id: 'night', payload: { ...settings, lighting: { timeOfDay: 'night' as const }, stillFormat: 'landscape' as const } };
    expect(stillComparisonKey(job)).toBeTruthy();
    expect(stillComparisonKey(other)).toBe(stillComparisonKey(job));
  });

  it('rejects mismatched geometry, optics, textures, and preview outputs', () => {
    for (const override of [
      { designVersionId: 'revision-2' }, { roomId: 'kitchen' }, { stillFormat: 'portrait' as const },
      { camera: { ...settings.camera!, fovDeg: 45 } }, { catalogueSwatches: { '7': 'updated.jpg' } },
      { edgeBandFinishes: { C1: { id: 7, name: 'White' } } },
      { stillFocus: { apertureFStop: 2.8, distanceM: 1.8 } },
    ]) expect(stillComparisonKey({ ...job, payload: { ...settings, ...override } })).not.toBe(stillComparisonKey(job));
    expect(stillComparisonKey({ ...job, payload: { ...settings, previewFallback: true } })).toBeUndefined();
    expect(stillComparisonKey({ ...job, status: 'running' })).toBeUndefined();
  });

  it('names the fixture and shows both output values when only its render mix changes', () => {
    const differences = stillLightingDifferences({ timeOfDay: 'night' },
      { timeOfDay: 'night', fixtureOutputOverrides: { track: 35 } },
      [{ id: 'track', drawingNumber: 5, kind: 'track', style: 'magnetic-track', x: 0, y: 0, z: 2700 }]);
    expect(differences).toEqual([{ label: 'L05 Magnetic track with three spot heads', before: '100%', after: '35%' }]);
  });

  it('compares effective fill strength and sun size with legacy defaults', () => {
    expect(stillLightingDifferences({ presentationFill: true }, {
      presentationFill: true, presentationFillPercent: 140, sunDiameterDeg: 8,
    })).toEqual([
      { label: 'Presentation fill', before: '100%', after: '140%' },
      { label: 'Sun size', before: '0.53°', after: '8°' },
    ]);
  });

  it('reports the switch to sky light through the glazing', () => {
    expect(stillLightingDifferences({}, { physicalWindowLight: true })).toEqual([
      { label: 'Window daylight', before: 'Window fill', after: 'Sky through glazing' },
    ]);
  });
  it('reports fixed sky strength only when daylight balancing uses it', () => {
    const before = { balanceDaylight: true };
    expect(stillLightingDifferences(before, { ...before, balanceDaylightPreserveSky: true })).toEqual([
      { label: 'Keep sky strength fixed', before: 'Off', after: 'On' },
    ]);
    expect(stillLightingDifferences({}, { balanceDaylightPreserveSky: true })).toEqual([]);
  });
  it('reports fixed backdrop brightness only when it affects the still', () => {
    const manual = { backdropHdri: 'night.hdr' as const };
    expect(stillLightingDifferences(manual, { ...manual, independentBackdropExposure: true })).toEqual([
      { label: 'Backdrop brightness', before: 'Follows room exposure', after: 'Fixed' },
    ]);
    const auto = { ...manual, autoExposure: true };
    expect(stillLightingDifferences(auto, { ...auto, independentBackdropExposure: true })).toEqual([]);
  });
  it('compares softbox aim and temperature only when the source is enabled', () => {
    const softbox = { widthMm: 400, heightMm: 1200, sideMm: -900, forwardMm: 0, riseMm: 100, reflections: true, kelvin: 3000 };
    const adjusted = { ...softbox, aimRiseMm: -400, kelvin: 4200 };
    expect(stillLightingDifferences({ softbox }, { softbox: adjusted })).toEqual([]);
    const [change] = stillLightingDifferences({ presentationFill: true, softbox }, { presentationFill: true, softbox: adjusted });
    expect(change?.label).toBe('Softbox');
    expect(change?.after).toContain('aim 0, 0, -400 mm, 4200 K');
    const fixed = { presentationFill: true, softbox: { ...softbox, fixedPowerW: .663 } };
    expect(stillLightingDifferences(fixed, { ...fixed, softbox: { ...fixed.softbox, spreadDeg: 180 } })).toEqual([]);
    expect(stillLightingDifferences(fixed, { ...fixed, softbox: { ...fixed.softbox, rollDeg: 0 } })).toEqual([]);
    expect(stillLightingDifferences(fixed, { ...fixed, softbox: { ...fixed.softbox, rollDeg: -35 } })[0]?.after).toContain('-35° roll');
    expect(stillLightingDifferences(fixed, { ...fixed, softbox: { ...fixed.softbox, spreadDeg: 50 } })[0]?.after).toContain('50° beam');
    const pinned = { presentationFill: true, softbox: { ...softbox, ambientPercent: 12, meterAtAim: true,
      roomPosition: { x: 1450, y: 950, z: 2380 }, roomTarget: { x: 650, y: 1550, z: 2300 } } };
    expect(stillLightingDifferences(pinned, { ...pinned, softbox: { ...pinned.softbox, aimSideMm: 300, sideMm: 500 } })).toEqual([]);
    expect(stillLightingDifferences(pinned, { ...pinned, softbox: { ...pinned.softbox, meterAtAim: false } })[0]?.before)
      .toContain('12% of room light at beam target');
    expect(stillLightingDifferences(fixed, { ...fixed, presentationFillPercent: 10 })).toEqual([]);
    expect(stillLightingDifferences(fixed, { ...fixed, softbox: { ...fixed.softbox, fixedPowerW: 1 } })[0]?.after)
      .toContain('1 W fixed');
    expect(stillLightingDifferences(fixed, { ...fixed, softbox: { ...fixed.softbox, reflectionPercent: 35 } })[0]?.after)
      .toContain('reflections 35%');
  });
});
