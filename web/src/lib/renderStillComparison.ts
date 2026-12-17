import { LIGHTING_CATALOG } from '@lamna/parametric';
import type { LightFixture } from '@lamna/types';
import type { RenderJob, RenderLightingInput } from '../hooks/useRender';

/** Only offer an overlay when both stills use the same saved scene and framing. */
export function stillComparisonKey(job: RenderJob): string | undefined {
  const settings = job.payload;
  if (job.status !== 'done' || !job.outputUrl || !job.kind.startsWith('still_') ||
      !settings?.designVersionId || !settings.roomId || !settings.camera || settings.previewFallback) return;
  const { camera } = settings;
  const textures = Object.entries(settings.catalogueSwatches ?? {}).sort(([a], [b]) => a.localeCompare(b));
  const tapeFinishes = Object.entries(settings.edgeBandFinishes ?? {})
    .sort(([a], [b]) => a.localeCompare(b)).map(([code, finish]) => [code, finish.id]);
  return JSON.stringify([job.designId, settings.designVersionId, settings.roomId,
    settings.engine ?? 'eevee', settings.renderCompute, settings.stillFormat ?? 'landscape',
    settings.useProjectMaterials !== false, textures, tapeFinishes, camera.pos, camera.target, camera.fovDeg, !!camera.keepVerticals,
    settings.stillFocus?.apertureFStop, settings.stillFocus?.distanceM]);
}

export function renderFixtureName(fixture: LightFixture, index: number): string {
  const grid = /^fc-grid-downlight-(\d+)$/.exec(fixture.id);
  if (grid) return `Ceiling grid light ${Number(grid[1]) + 1}`;
  const label = LIGHTING_CATALOG.find(item => fixture.style && item.style === fixture.style)?.label ?? fixture.kind.replaceAll('-', ' ');
  return `L${String(fixture.drawingNumber ?? index + 1).padStart(2, '0')} ${label}`;
}

function lightingValue(value: unknown): string {
  if (value == null) return 'Default';
  if (typeof value === 'boolean') return value ? 'On' : 'Off';
  if (typeof value === 'string') return value.replace(/\.hdr$/, '');
  return String(value);
}

export function stillLightingDifferences(before: RenderLightingInput = {}, after: RenderLightingInput = {}, fixtures: LightFixture[] = [],
  metered: { before?: number; after?: number } = {}) {
  const settings: [Exclude<keyof RenderLightingInput, 'sun' | 'fixtureOutputOverrides'>, string, string?][] = [
    ['timeOfDay', 'Time of day'], ['hdri', 'Lighting environment'], ['hdriStrength', 'Sky light strength'],
    ['backdropHdri', 'Exterior backdrop'], ['backdropRotationDeg', 'Backdrop rotation', '°'], ['backdropElevationDeg', 'Backdrop view elevation', '°'], ['backdropExposure', 'Backdrop exposure', ' EV'],
    ['backdropReflections', 'Backdrop in reflections'],
    ['highDetailBackdrop', 'High-detail exterior backdrop'],
    ['protectBackdropHighlights', 'Backdrop highlight protection'],
    ['environmentRotationDeg', 'Sky light rotation', '°'],
    ['tone', 'Contrast'], ['meterWhiteBalance', 'Metered white balance'], ['whiteBalanceKelvin', 'White balance', ' K'],
    ['whiteBalanceTint', 'White balance tint'], ['fixtureWarmthPercent', 'Kept fixture warmth', '%'],
    ['fixtureOutputPercent', 'Room light output', '%'],
    ['highlightGlow', 'Highlight glow', '%'],
    ['eeveeIndirect', 'Bounced light'], ['cyclesDetail', 'High detail'], ['cyclesProof', 'Lighting proof'],
  ];
  const differences = settings.flatMap(([key, label, unit]) => {
    const a = before[key], b = after[key];
    const format = (value: unknown) => typeof value === 'number' && unit ? `${value}${unit}` : lightingValue(value);
    return a === b ? [] : [{ label, before: format(a), after: format(b) }];
  });
  const backdropColour = (lighting: RenderLightingInput) => lighting.backdropHdri
    ? `${lighting.backdropColorPercent ?? 100}%` : 'Off';
  if (backdropColour(before) !== backdropColour(after)) differences.push({
    label: 'Backdrop colour', before: backdropColour(before), after: backdropColour(after),
  });
  const highlightMode = (lighting: RenderLightingInput) => !lighting.protectBackdropHighlights
    ? 'Off' : lighting.backdropHighlightMode === 'rolloff' ? 'Compress highlights' : 'Lower backdrop exposure';
  if (highlightMode(before) !== highlightMode(after)) differences.push({
    label: 'Exterior highlight protection method', before: highlightMode(before), after: highlightMode(after),
  });
  const fixtureShare = (lighting: RenderLightingInput) => lighting.balanceDaylight
    ? `${lighting.daylightFixtureSharePercent ?? 45}%` : 'Off';
  if (fixtureShare(before) !== fixtureShare(after)) differences.push({
    label: 'Maximum fixture share', before: fixtureShare(before), after: fixtureShare(after),
  });
  const fill = (lighting: RenderLightingInput) => !lighting.presentationFill ? 'Off' :
    lighting.softbox?.fixedPowerW != null ? 'Fixed power' : `${lighting.presentationFillPercent ?? 100}%`;
  if (fill(before) !== fill(after)) differences.push({ label: 'Presentation fill', before: fill(before), after: fill(after) });
  const softboxDescription = (lighting: RenderLightingInput) => {
    const box = lighting.presentationFill && lighting.softbox;
    if (!box) return 'Automatic';
    const balance = box.fixedPowerW != null ? `${box.fixedPowerW} W fixed` :
      box.ambientPercent == null ? 'manual output' : `${box.ambientPercent}% of room light${box.meterAtAim ? ' at beam target' : ''}`;
    const aim = box.roomTarget ? `room target ${box.roomTarget.x}, ${box.roomTarget.y}, ${box.roomTarget.z}` :
      `aim ${box.aimSideMm ?? 0}, ${box.aimForwardMm ?? 0}, ${box.aimRiseMm ?? 0}`;
    const position = box.roomPosition ? `room position ${box.roomPosition.x}, ${box.roomPosition.y}, ${box.roomPosition.z}` :
      `offsets (right, forward, up) ${box.sideMm}, ${box.forwardMm}, ${box.riseMm}`;
    const reflection = box.reflections ? `${box.reflectionPercent ?? 100}%` : 'off';
    return `${box.widthMm} × ${box.heightMm} mm, ${position} mm, ${aim} mm, ${box.kelvin ?? 6500} K, ${box.spreadDeg ?? 180}° beam, ${box.rollDeg ?? 0}° roll, reflections ${reflection}, ${balance}`;
  };
  if (softboxDescription(before) !== softboxDescription(after)) differences.push({
    label: 'Softbox', before: softboxDescription(before), after: softboxDescription(after),
  });
  if (!!before.autoExposure !== !!after.autoExposure) differences.push({
    label: 'Exposure mode', before: before.autoExposure ? 'Auto' : 'Manual', after: after.autoExposure ? 'Auto' : 'Manual',
  });
  const backdropMode = (lighting: RenderLightingInput) => lighting.backdropHdri && lighting.independentBackdropExposure && !lighting.autoExposure
    ? 'Fixed' : 'Follows room exposure';
  if (backdropMode(before) !== backdropMode(after)) differences.push({
    label: 'Backdrop brightness', before: backdropMode(before), after: backdropMode(after),
  });
  const applied = (l: RenderLightingInput, reading?: number) => l.autoExposure
    ? reading == null ? 'Not recorded' : reading + ' EV'
    : l.exposure == null ? 'Default' : l.exposure + ' EV';
  const a = applied(before, metered.before), b = applied(after, metered.after);
  if (a !== b) differences.push({ label: 'Applied exposure', before: a, after: b });
  const compensation = (l: RenderLightingInput) => !l.autoExposure ? 'Not used' :
    l.exposure == null ? 'Default' : l.exposure + ' EV';
  if (compensation(before) !== compensation(after)) differences.push({
    label: 'Exposure compensation', before: compensation(before), after: compensation(after),
  });
  if (!!before.physicalWindowLight !== !!after.physicalWindowLight) differences.push({
    label: 'Window daylight',
    before: before.physicalWindowLight ? 'Sky through glazing' : 'Window fill',
    after: after.physicalWindowLight ? 'Sky through glazing' : 'Window fill',
  });
  const keepsSkyFixed = (lighting: RenderLightingInput) =>
    !!(lighting.balanceDaylight && lighting.balanceDaylightPreserveSky);
  if (keepsSkyFixed(before) !== keepsSkyFixed(after)) differences.push({
    label: 'Keep sky strength fixed',
    before: keepsSkyFixed(before) ? 'On' : 'Off',
    after: keepsSkyFixed(after) ? 'On' : 'Off',
  });
  const sunSize = (lighting: RenderLightingInput) => lighting.timeOfDay === 'night' || lighting.sun?.strength === 0
    ? 'Off' : `${lighting.sunDiameterDeg ?? .53}°`;
  if (sunSize(before) !== sunSize(after)) differences.push({ label: 'Sun size', before: sunSize(before), after: sunSize(after) });
  const sun = (settings: RenderLightingInput) => !settings.sun ? 'Project sun' : settings.sun.strength === 0 ? 'Diffuse only'
    : `${settings.sun.azimuthDeg}° azimuth, ${settings.sun.elevationDeg}° elevation, ${settings.sun.strength} strength${settings.sun.color ? `, ${settings.sun.color}` : ''}`;
  if (sun(before) !== sun(after)) differences.push({ label: 'Sun', before: sun(before), after: sun(after) });
  const names = new Map(fixtures.map((fixture, index) => [fixture.id, renderFixtureName(fixture, index)]));
  const fixtureIds = new Set([...Object.keys(before.fixtureOutputOverrides ?? {}), ...Object.keys(after.fixtureOutputOverrides ?? {})]);
  for (const id of fixtureIds) {
    const a = before.fixtureOutputOverrides?.[id] ?? 100;
    const b = after.fixtureOutputOverrides?.[id] ?? 100;
    if (a !== b) differences.push({ label: names.get(id) ?? `Fixture ${id.slice(-8)}`, before: `${a}%`, after: `${b}%` });
  }
  return differences;
}
