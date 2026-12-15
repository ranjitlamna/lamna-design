import type { LightFixture } from '@lamna/types';

// Native fallback cone angles for saved fixtures without an authored beam.
const nativeBeamAngles = { 'recessed-narrow': 24, 'recessed-wide': 60, 'wall-wash': 90, 'spot-track': 18, 'cove-strip': 140, pendant: 70 };

/** The native worker uses an IES distribution as a spot, including on an otherwise omnidirectional fixture. */
export function fixtureBeamDegrees(fixture: Pick<LightFixture, 'kind' | 'iesPreset' | 'iesUrl' | 'beamDeg'>): number | undefined {
  if (fixture.iesPreset) return fixture.beamDeg ?? nativeBeamAngles[fixture.iesPreset];
  if (fixture.iesUrl || ['spot', 'track', 'wall-wash'].includes(fixture.kind)) return fixture.beamDeg ?? 35;
  if (fixture.kind === 'recessed') return fixture.beamDeg;
  return undefined;
}

/** Without a measured profile, an explicitly sized recessed beam uses the generic spot cone. */
export function recessedConeOptics(fixture: LightFixture) {
  if (fixture.kind !== 'recessed' || fixture.style || fixture.iesUrl || fixture.iesPreset || fixture.beamDeg === undefined) return undefined;
  return spotBeamOptics(fixture.beamDeg, 25);
}

/** Generic rotationally symmetric optic. Beam width is measured at half peak intensity. */
export function symmetricFixtureBeam(fixture: LightFixture) {
  if (fixture.style || fixture.iesUrl || !fixture.iesPreset ||
      !['recessed-narrow', 'recessed-wide', 'spot-track'].includes(fixture.iesPreset)) return undefined;
  const halfCos = Math.cos((fixture.beamDeg ?? nativeBeamAngles[fixture.iesPreset]) * Math.PI / 360);
  const exponent = Math.log(.5) / Math.log(halfCos);
  return { exponent, solidAngle: 2 * Math.PI / (exponent + 1),
    previewAngle: Math.acos(Math.max(0, 2 * halfCos - 1)) };
}

const ARCHITECTURAL_HOUSINGS = {
  'led-panel': { width: 300, depth: 300, height: 16, area: true, heads: 1 },
  'cob-downlight': { width: 78, depth: 78, height: 20, area: false, heads: 1 },
  'led-profile': { width: 1200, depth: 23, height: 17, area: true, heads: 1 },
  'under-cabinet-strip': { width: 600, depth: 18, height: 9, area: true, heads: 1 },
  'shelf-strip': { width: 600, depth: 14, height: 8, area: true, heads: 1 },
  'vanity-bar': { width: 600, depth: 34, height: 42, area: true, heads: 1 },
  'mini-spot': { width: 42, depth: 42, height: 56, area: false, heads: 1 },
  'magnetic-track': { width: 1200, depth: 32, height: 28, area: false, heads: 3 },
} as const;

export function isDirectionalLinearProfile(style: LightFixture['style']) {
  return style === 'led-profile' || style === 'under-cabinet-strip' || style === 'shelf-strip';
}

const SPOT_OPTICS = {
  'cob-downlight': { lensRadiusMm: 25.74, rimRadiusMm: 35, recessMm: 3.5 },
  'mini-spot': { lensRadiusMm: 13.86, rimRadiusMm: 19, recessMm: 3.5 },
  'magnetic-track': { lensRadiusMm: 17, rimRadiusMm: 22, recessMm: 3.5 },
} as const;

/** Housing dimensions in mm. Light points share the plan rotation and divide the fixture output. */
export function architecturalLightGeometry(fixture: Pick<LightFixture, 'style' | 'length' | 'rotationDeg' | 'profileDirection'>) {
  if (!fixture.style) return undefined;
  const housing = ARCHITECTURAL_HOUSINGS[fixture.style];
  const adjustableProfile = isDirectionalLinearProfile(fixture.style);
  const width = adjustableProfile || fixture.style === 'magnetic-track' || fixture.style === 'vanity-bar'
    ? fixture.length ?? housing.width : housing.width;
  const angle = (fixture.rotationDeg ?? 0) * Math.PI / 180;
  const points = housing.heads === 1 ? [{ x: 0, y: 0 }] : [-0.32, 0, 0.32].map(fraction => ({
    x: width * fraction * Math.cos(angle), y: width * fraction * Math.sin(angle),
  }));
  const side = { x: -Math.sin(angle), y: Math.cos(angle), z: 0 };
  const profileDirection = fixture.style === 'vanity-bar' ? 'side' : adjustableProfile ? fixture.profileDirection : undefined;
  const shallow = profileDirection === 'shallow-down';
  const slope = shallow ? Math.sin(Math.PI / 12) : Math.SQRT1_2;
  const down = shallow ? Math.cos(Math.PI / 12) : Math.SQRT1_2;
  // Keep the highest edge of the pitched casing at the saved mounting height.
  const tiltedCasing = shallow || profileDirection === 'diagonal-down' ? {
    centerZ: -(housing.depth * slope + housing.height * down) / 2,
    tilt: shallow ? -Math.PI / 12 : -Math.PI / 4,
  } : undefined;
  const profileFace = tiltedCasing ? {
    center: { x: side.x * housing.height * slope / 2, y: side.y * housing.height * slope / 2,
      z: tiltedCasing.centerZ - housing.height * down / 2 },
    normal: { x: side.x * slope, y: side.y * slope, z: -down },
    breadth: housing.depth,
    tilt: tiltedCasing.tilt,
  } : profileDirection === 'up'
      ? { center: { x: 0, y: 0, z: 0 }, normal: { x: 0, y: 0, z: 1 }, breadth: housing.depth, tilt: Math.PI }
      : profileDirection === 'side'
        ? { center: { x: side.x * housing.depth / 2, y: side.y * housing.depth / 2, z: -housing.height / 2 },
          normal: side, breadth: housing.height, tilt: -Math.PI / 2 }
        : undefined;
  const optic = fixture.style === 'cob-downlight' || fixture.style === 'mini-spot' || fixture.style === 'magnetic-track'
    ? SPOT_OPTICS[fixture.style] : undefined;
  return { ...housing, width, angle, points, ...(profileFace && { profileFace }),
    ...(tiltedCasing && { tiltedCasing }), ...(optic && { optic }) };
}

export function architecturalLightTarget(fixture: Pick<LightFixture, 'style' | 'target' | 'headTargets'>, head: number) {
  return (fixture.style === 'magnetic-track' ? fixture.headTargets?.[head] : undefined) ?? fixture.target;
}

export function architecturalHeadOutput(fixture: Pick<LightFixture, 'style' | 'headOutputPercent'>, head: number) {
  return fixture.style === 'magnetic-track' ? (fixture.headOutputPercent?.[head] ?? 100) / 100 : 1;
}

/**
 * Initial full cone angle, lumen output and colour temperature for newly placed fixtures.
 */
export const LIGHT_DEFAULTS: Record<
  NonNullable<LightFixture['iesPreset']>,
  { beamDeg: number; lumens: number; kelvin: number }
> = {
  'recessed-narrow': { beamDeg: 18, lumens: 800, kelvin: 3000 },
  'recessed-wide': { beamDeg: 38, lumens: 1100, kelvin: 3000 },
  'wall-wash': { beamDeg: 60, lumens: 900, kelvin: 3000 },
  'spot-track': { beamDeg: 14, lumens: 600, kelvin: 3500 },
  'cove-strip': { beamDeg: 90, lumens: 400, kelvin: 2700 },
  pendant: { beamDeg: 80, lumens: 700, kelvin: 2700 },
};

/** Orthonormal aperture axes in plan X, plan depth, height order. */
export function rectangularLightFrame(emitter: NonNullable<LightFixture['rectangularEmitter']>) {
  const azimuth = emitter.azimuthDeg * Math.PI / 180;
  const elevation = emitter.elevationDeg * Math.PI / 180;
  const roll = emitter.rollDeg * Math.PI / 180;
  const cosA = Math.cos(azimuth), sinA = Math.sin(azimuth);
  const cosE = Math.cos(elevation), sinE = Math.sin(elevation);
  const cosR = Math.cos(roll), sinR = Math.sin(roll);
  return {
    normal: [cosE * cosA, cosE * sinA, sinE] as const,
    widthAxis: [-sinA * cosR + sinE * cosA * sinR, cosA * cosR + sinE * sinA * sinR, -cosE * sinR] as const,
    heightAxis: [-sinA * sinR - sinE * cosA * cosR, cosA * sinR - sinE * sinA * cosR, cosE * cosR] as const,
  };
}

/** Construct a fixture with sensible defaults for its preset. */
export function makeFixture(
  partial: Partial<LightFixture> & Pick<LightFixture, 'id' | 'kind' | 'x' | 'y'>
): LightFixture {
  if (partial.kind === 'rectangular-area') {
    return { z: 2400, lumens: 1200, kelvin: 3500, on: true,
      rectangularEmitter: { widthMm: 600, heightMm: 300, azimuthDeg: 0, elevationDeg: -90, rollDeg: 0 }, ...partial };
  }
  const preset = inferPreset(partial.kind);
  const def = LIGHT_DEFAULTS[preset] ?? { beamDeg: 60, lumens: 800, kelvin: 3000 };
  return {
    z: 2700,
    iesPreset: preset,
    beamDeg: def.beamDeg,
    lumens: def.lumens,
    kelvin: def.kelvin,
    on: true,
    ...partial,
  };
}

function inferPreset(kind: Exclude<LightFixture['kind'], 'rectangular-area'>): NonNullable<LightFixture['iesPreset']> {
  switch (kind) {
    case 'recessed':
      return 'recessed-wide';
    case 'spot':
      return 'spot-track';
    case 'track':
      return 'spot-track';
    case 'cove':
      return 'cove-strip';
    case 'strip':
      return 'cove-strip';
    case 'wall-wash':
      return 'wall-wash';
    case 'pendant':
      return 'pendant';
  }
}

/**
 * Convert a list of design-time `LightFixture` records to the schema the
 * Blender worker consumes. The server adds the IES profile lookup; we just
 * normalise positions and pass the preset slug through.
 */
export interface BlenderLight {
  position: [number, number, number]; // metres, x/z plan / y up
  ies: string | undefined;
  /** Custom IES URL or `data:` URI; takes precedence over `ies` preset. */
  iesUrl?: string;
  beamDeg: number;
  lumens: number;
  kelvin: number;
  on: boolean;
}

const M = 0.001;

export function spotBeamOptics(beamDeg: number, softnessPercent: number) {
  const halfAngle = Math.PI * Math.min(180, Math.max(1, beamDeg)) / 360;
  const outerCos = Math.cos(halfAngle);
  const fade = Math.min(100, Math.max(0, softnessPercent)) / 100;
  const innerCos = outerCos + fade * (1 - outerCos);
  const solidAngle = 2 * Math.PI * (1 - outerCos) * (1 - fade / 2);
  return { halfAngle, outerCos, innerCos, solidAngle };
}

/** Keep the half-power beam and integrated flux of the Cycles cone while changing its feather. */
export function spotConeAtConstantBeam(beamDeg: number, previousSoftness: number, nextSoftness: number) {
  const blend = (percent: number) => Math.max(.001, Math.min(1, percent / 100));
  const current = spotBeamOptics(beamDeg, 100 * blend(previousSoftness));
  const outerCos = 1 - current.solidAngle / (2 * Math.PI * (1 - blend(nextSoftness) / 2));
  if (outerCos < 0) return undefined;
  const cone = Math.acos(outerCos) * 360 / Math.PI;
  return cone < 1 - 1e-9 ? undefined : Math.max(1, cone);
}

/**
 * Angular falloff multiplier for {@link computeLuxGrid} `candelaAt` (angle from nadir, degrees).
 * When `iesUrl` is set we bias toward a tighter lobe; presets map through {@link LIGHT_DEFAULTS} beam.
 */
export function catalogCandelaRatio(fixture: LightFixture, angleFromNadirDeg: number): number {
  const iso = Math.max(0, Math.cos((angleFromNadirDeg * Math.PI) / 180));
  const symmetric = symmetricFixtureBeam(fixture);
  if (symmetric) return iso ** symmetric.exponent;
  const def = (fixture.iesPreset ? LIGHT_DEFAULTS[fixture.iesPreset] : undefined) ?? {
    beamDeg: fixture.beamDeg ?? 55,
    lumens: 800,
    kelvin: 3000,
  };
  const beam = fixture.beamDeg ?? def.beamDeg;
  const t = angleFromNadirDeg / Math.max(4, beam * 0.55);
  const gaussian = Math.exp(-1.15 * t * t);
  const base = 0.5 * gaussian + 0.5 * iso;
  if (fixture.iesUrl) return 0.72 * gaussian + 0.28 * iso;
  return base;
}

export function toBlenderLights(fixtures: LightFixture[]): BlenderLight[] {
  return fixtures
    .filter((f) => f.on !== false)
    .map((f) => {
      const def = (f.iesPreset ? LIGHT_DEFAULTS[f.iesPreset] : undefined) ?? {
        beamDeg: 60,
        lumens: 800,
        kelvin: 3000,
      };
      return {
        position: [f.x * M, f.z * M, f.y * M] as [number, number, number],
        ies: f.iesPreset,
        iesUrl: f.iesUrl,
        beamDeg: f.beamDeg ?? def.beamDeg,
        lumens: f.lumens ?? def.lumens,
        kelvin: f.kelvin ?? def.kelvin,
        on: f.on !== false,
      };
    });
}

export function kelvinToRgbHex(k: number): number {
  const t = Math.max(1000, Math.min(40000, k)) / 100;
  let r: number, g: number, b: number;
  if (t <= 66) {
    r = 255;
    g = 99.4708 * Math.log(t) - 161.1196;
    b = t <= 19 ? 0 : 138.5177 * Math.log(t - 10) - 305.0448;
  } else {
    r = 329.6987 * Math.pow(t - 60, -0.1332);
    g = 288.1222 * Math.pow(t - 60, -0.0755);
    b = 255;
  }
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (clamp(r) << 16) | (clamp(g) << 8) | clamp(b);
}
