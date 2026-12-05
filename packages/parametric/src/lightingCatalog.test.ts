import { describe, expect, it } from 'vitest';
import { LightFixtureSchema } from '@lamna/types';
import { LIGHTING_CATALOG } from './lightingCatalog.js';
import { architecturalLightGeometry, architecturalLightTarget, catalogCandelaRatio, fixtureBeamDegrees, spotBeamOptics, spotConeAtConstantBeam, symmetricFixtureBeam } from './lighting.js';
import { computeLuxGrid } from './luxGrid.js';
import { ceilingFixtureHeightAt } from './ceilingLighting.js';

describe('lightingCatalog', () => {
  it('softens spot optics without changing their half-power width or angular flux', () => {
    const original = spotBeamOptics(42, 36);
    const outer = spotConeAtConstantBeam(42, 36, 85)!;
    const softened = spotBeamOptics(outer, 85);
    expect(outer).toBeCloseTo(50.277982);
    expect(softened.solidAngle).toBeCloseTo(original.solidAngle, 9);
    expect((softened.innerCos + softened.outerCos) / 2).toBeCloseTo((original.innerCos + original.outerCos) / 2, 9);
    expect(spotConeAtConstantBeam(outer, 85, 36)).toBeCloseTo(42, 9);
    expect(spotConeAtConstantBeam(170, 0, 100)).toBeUndefined();
    expect(spotConeAtConstantBeam(1, 90, 0)).toBeUndefined();
  });
  it('uses the photometric beam for a recessed source and preserves omnidirectional bulbs', () => {
    expect(fixtureBeamDegrees({ kind: 'recessed', iesPreset: 'recessed-narrow' })).toBe(24);
    expect(fixtureBeamDegrees({ kind: 'recessed', iesPreset: 'recessed-wide', beamDeg: 38 })).toBe(38);
    expect(fixtureBeamDegrees({ kind: 'pendant' })).toBeUndefined();
    expect(fixtureBeamDegrees({ kind: 'recessed' })).toBeUndefined();
    expect(fixtureBeamDegrees({ kind: 'recessed', beamDeg: 24 })).toBe(24);
  });
  it('aims an unprofiled recessed cone and spreads the same lumens across its saved width', () => {
    const fixture = LightFixtureSchema.parse({ id: 'manual', kind: 'recessed', x: 0, y: 0,
      z: 2000, lumens: 950, target: { x: 1000, y: 0, z: 0 } });
    const sample = (x: number, beamDeg: number) => computeLuxGrid([{ ...fixture, beamDeg }], {
      planeZ: 0, cell: 100, bounds: { minX: x-50, maxX: x+50, minY: -50, maxY: 50 },
      candelaAt: () => 1,
    }).max;
    expect(sample(1000, 24)).toBeGreaterThan(sample(1000, 85) * 8);
    expect(sample(0, 24)).toBe(0);
    expect(sample(0, 85)).toBeGreaterThan(0);
  });
  it('ships at least 30 catalog fixtures (BI-W2)', () => {
    expect(LIGHTING_CATALOG.length).toBeGreaterThanOrEqual(30);
  });
  it('rotates and spaces three magnetic heads along a resized rail', () => {
    const rail = architecturalLightGeometry({ style: 'magnetic-track', length: 1500, rotationDeg: 90 })!;
    expect(rail.width).toBe(1500);
    expect(rail.points.map(point => Math.round(point.y))).toEqual([-480, 0, 480]);
    expect(rail.points.every(point => Math.abs(point.x) < 0.001)).toBe(true);
    expect(architecturalLightGeometry({ style: 'led-panel', length: 1500 })?.width).toBe(300);
    expect(rail.optic).toEqual({ lensRadiusMm: 17, rimRadiusMm: 22, recessMm: 3.5 });
    expect(architecturalLightGeometry({ style: 'led-panel' })?.optic).toBeUndefined();
    expect(architecturalLightGeometry({})).toBeUndefined();
  });
  it('uses the aimed miniature spot direction and excludes hidden fixtures', () => {
    const spot = { id: 'spot', kind: 'spot', style: 'mini-spot', x: 0, y: 0, z: 2700,
      target: { x: 1500, y: 0 }, beamDeg: 20, lumens: 320 } as const;
    const options = { bounds: { minX: -50, maxX: 1150, minY: -50, maxY: 50 }, cell: 100, planeZ: 800 };
    const grid = computeLuxGrid([spot], options);
    expect(grid.values[0]).toBe(0);
    expect(grid.values[11]).toBeGreaterThan(10);
    expect(computeLuxGrid([{ ...spot, hidden: true }], options).max).toBe(0);
  });
  it('resolves a rated symmetric downlight at half peak, including light beyond its beam angle', () => {
    const downlight = LightFixtureSchema.parse({ id: 'downlight', kind: 'recessed', x: 0, y: 0,
      z: 2000, beamDeg: 38, iesPreset: 'recessed-wide', lumens: 1000 });
    const optics = symmetricFixtureBeam(downlight)!;
    expect(catalogCandelaRatio(downlight, 19)).toBeCloseTo(.5, 6);
    expect(catalogCandelaRatio(downlight, 30)).toBeGreaterThan(.1);
    const sample = (x: number) => computeLuxGrid([downlight], { planeZ: 0, cell: 100,
      bounds: { minX: x-50, maxX: x+50, minY: -50, maxY: 50 } }).max;
    const angle = 19 * Math.PI / 180;
    expect(sample(0)).toBeCloseTo(1000 / (4 * optics.solidAngle), 3);
    expect(sample(2000 * Math.tan(angle)) / sample(0)).toBeCloseTo(.5 * Math.cos(angle)**3, 5);
    expect(symmetricFixtureBeam({ ...downlight, iesUrl: 'fixture.ies' })).toBeUndefined();
  });
  it('moves a linear profile aperture and direct lux to its selected emitting face', () => {
    const profile = LightFixtureSchema.parse({ id: 'strip', style: 'led-profile', kind: 'strip',
      x: 0, y: 0, z: 2200, length: 1200, lumens: 960 });
    const sample = (y: number) => ({ bounds: { minX: -50, maxX: 50, minY: y - 50, maxY: y + 50 }, cell: 100 });
    const side = { ...profile, profileDirection: 'side' as const };
    expect(computeLuxGrid([profile], sample(850)).max).toBeGreaterThan(10);
    expect(computeLuxGrid([{ ...profile, profileDirection: 'up' }], sample(850)).max).toBe(0);
    expect(computeLuxGrid([side], sample(850)).max).toBeGreaterThan(10);
    expect(computeLuxGrid([side], sample(-850)).max).toBe(0);
    expect(architecturalLightGeometry({ ...side, rotationDeg: 90 })?.profileFace?.normal.x).toBeCloseTo(-1);
  });
  it('places the vanity bar diffuser on the room-facing long side', () => {
    const bar = architecturalLightGeometry({ style: 'vanity-bar' })!;
    expect(bar).toMatchObject({ width: 600, area: true, points: [{ x: 0, y: 0 }],
      profileFace: { center: { y: 17, z: -21 }, normal: { y: 1, z: 0 }, breadth: 42 } });
    expect(bar.profileFace?.normal.x).toBeCloseTo(0);
    const rotated = architecturalLightGeometry({ style: 'vanity-bar', length: 900, rotationDeg: 180 })!;
    expect(rotated.width).toBe(900);
    expect(rotated.profileFace?.normal.y).toBeCloseTo(-1);
  });
  it('uses narrow linear sources at worktop and shelf height for catalogue strips', () => {
    for (const [style, height, depth] of [['under-cabinet-strip', 1450, 18], ['shelf-strip', 1500, 14]] as const) {
      const row = LIGHTING_CATALOG.find(item => item.style === style)!;
      const source = LightFixtureSchema.parse({ ...row, x: 0, y: 0, z: row.mountZ });
      expect(source.z).toBe(height);
      expect(architecturalLightGeometry(source)).toMatchObject({ width: 600, depth, area: true, points: [{ x: 0, y: 0 }] });
      expect(architecturalLightGeometry({ ...source, length: 900, profileDirection: 'up' })).toMatchObject({
        width: 900, profileFace: { normal: { z: 1 } },
      });
      const area = { bounds: { minX: -50, maxX: 50, minY: -50, maxY: 50 }, cell: 100, planeZ: 900 };
      expect(computeLuxGrid([source], area).max).toBeGreaterThan(0);
      expect(computeLuxGrid([{ ...source, on: false }], area).max).toBe(0);
    }
  });
  it('preserves aim height and moves the cone away from the floor target', () => {
    const target = { x: 1200, y: 0, z: 1500 };
    const spotlight = LightFixtureSchema.parse({
      id: 'spot', kind: 'spot', style: 'mini-spot', x: 0, y: 0, z: 2700, target, beamDeg: 12, lumens: 320,
    });
    expect(spotlight.target).toEqual(target);
    const options = { bounds: { minX: 1150, maxX: 1250, minY: -50, maxY: 50 }, cell: 100, planeZ: 1500 };
    expect(computeLuxGrid([spotlight], options).max).toBeGreaterThan(10);
    expect(computeLuxGrid([{ ...spotlight, target: { x: target.x, y: target.y } }], options).max).toBe(0);
  });
  it('uses separate track head aims in the lux estimate and retains the fixture aim for a null entry', () => {
    const stripe = LightFixtureSchema.parse({
      id: 'track', style: 'magnetic-track', kind: 'track', x: 0, y: 0, z: 2700, lumens: 2400, beamDeg: 10,
      target: { x: 0, y: 0, z: 800 },
      headTargets: [{ x: -1100, y: 0, z: 800 }, null, { x: 1100, y: 0, z: 800 }],
    });
    expect(architecturalLightTarget(stripe, 1)).toEqual(stripe.target);
    const sample = (x: number) => ({
      bounds: { minX: x-50, maxX: x+50, minY: -50, maxY: 50 }, cell: 100, planeZ: 800,
    });
    expect(computeLuxGrid([stripe], sample(-1100)).max).toBeGreaterThan(50);
    expect(computeLuxGrid([stripe], sample(1100)).max).toBeGreaterThan(50);
    expect(computeLuxGrid([{ ...stripe, headTargets: undefined }], sample(1100)).max).toBe(0);
    const dimmed = LightFixtureSchema.parse({ ...stripe, headOutputPercent: [25, 100, 0], beamEdgeSoftness: 75 });
    expect(computeLuxGrid([dimmed], sample(1100)).max).toBe(0);
    const full = { ...dimmed, headOutputPercent: [100, 100, 100] };
    expect(computeLuxGrid([dimmed], sample(-1100)).max / computeLuxGrid([full], sample(-1100)).max).toBeCloseTo(.25);
  });
  it('mounts fixtures at the slab outside a local or disabled ceiling drop', () => {
    const room = {
      walls: [{ id: 'wall', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, height: 2900, thickness: 150 }],
      falseCeiling: {
        enabled: true, dropMm: 220, polygon: [{ x: 0, y: 0 }, { x: 1800, y: 0 },
          { x: 1800, y: 1600 }, { x: 0, y: 1600 }],
      },
    };
    expect(ceilingFixtureHeightAt(room, { x: 600, y: 600 })).toBe(2680);
    expect(ceilingFixtureHeightAt(room, { x: 2500, y: 600 })).toBe(2900);
    room.falseCeiling.enabled = false;
    expect(ceilingFixtureHeightAt(room, { x: 600, y: 600 })).toBe(2900);
  });
});
