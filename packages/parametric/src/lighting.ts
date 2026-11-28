import type { LightFixture } from '@lamna/types';

/**
 * IES preset → default beam angle (deg, half-angle) and lumen output.
 * Mirrors the server-side `IES_PRESETS` map so editor-side previews match
 * what the Blender worker will render.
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

/** Construct a fixture with sensible defaults for its preset. */
export function makeFixture(
  partial: Partial<LightFixture> & Pick<LightFixture, 'id' | 'kind' | 'x' | 'y'>
): LightFixture {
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

function inferPreset(kind: LightFixture['kind']): NonNullable<LightFixture['iesPreset']> {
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
/**
 * Angular falloff multiplier for {@link computeLuxGrid} `candelaAt` (angle from nadir, degrees).
 * When `iesUrl` is set we bias toward a tighter lobe; presets map through {@link LIGHT_DEFAULTS} beam.
 */
export function catalogCandelaRatio(fixture: LightFixture, angleFromNadirDeg: number): number {
  const iso = Math.max(0, Math.cos((angleFromNadirDeg * Math.PI) / 180));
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
