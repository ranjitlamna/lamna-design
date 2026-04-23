import { SunSchema, type Sun } from '@lamna/types';

/**
 * Solar position calculator. Returns a normalised 3D direction vector
 * pointing **from** the sun **to** the scene origin (so it can be fed
 * directly into a Three.js `directionalLight.position` once negated).
 *
 * Math is the standard NOAA approximation: declination + hour angle →
 * altitude + azimuth. Accuracy is ±0.5° which is plenty for design
 * studies; full SPA-level precision is out of scope.
 */
export interface SunDirection {
  /** Normalised vector from origin toward the sun (Three.js: x right, y up, z toward viewer). */
  vector: { x: number; y: number; z: number };
  altitudeDeg: number;
  azimuthDeg: number;
  /** Whether the sun is above the horizon. */
  visible: boolean;
}

const DEG = Math.PI / 180;

export function sunDirection(sun: Sun): SunDirection {
  const dayAngle = ((sun.dayOfYear - 1) * 2 * Math.PI) / 365;
  // Declination (Spencer's formula)
  const decl =
    0.006918 -
    0.399912 * Math.cos(dayAngle) +
    0.070257 * Math.sin(dayAngle) -
    0.006758 * Math.cos(2 * dayAngle) +
    0.000907 * Math.sin(2 * dayAngle) -
    0.002697 * Math.cos(3 * dayAngle) +
    0.00148 * Math.sin(3 * dayAngle);
  const latRad = sun.lat * DEG;
  // Hour angle: 0 at solar noon, +15°/hour after noon.
  const hourAngle = (sun.hour - 12) * 15 * DEG;
  const sinAlt =
    Math.sin(latRad) * Math.sin(decl) +
    Math.cos(latRad) * Math.cos(decl) * Math.cos(hourAngle);
  const altitude = Math.asin(Math.max(-1, Math.min(1, sinAlt)));
  const cosAlt = Math.cos(altitude);
  const cosAzimuth =
    cosAlt < 1e-6
      ? 1
      : (Math.sin(decl) - Math.sin(altitude) * Math.sin(latRad)) / (cosAlt * Math.cos(latRad));
  let azimuth = Math.acos(Math.max(-1, Math.min(1, cosAzimuth)));
  if (hourAngle > 0) azimuth = 2 * Math.PI - azimuth;
  // Apply building rotation (north = +y in plan; in 3D north → +z).
  const finalAz = azimuth + sun.northRotationDeg * DEG;
  const x = Math.sin(finalAz) * cosAlt;
  const z = Math.cos(finalAz) * cosAlt;
  const y = Math.sin(altitude);
  return {
    vector: { x, y, z },
    altitudeDeg: altitude / DEG,
    azimuthDeg: (finalAz / DEG + 360) % 360,
    visible: altitude > 0,
  };
}

/** Blender `lighting.sun` tuple (azimuth / elevation / strength). */
export interface BlenderSunLighting {
  azimuthDeg: number;
  elevationDeg: number;
  strength: number;
  color?: string;
}

/**
 * Derive headless-render sun angles from a design JSON snapshot. Merges
 * `world.lat` / `world.lon` / `world.northRotationDeg` when `sun` omits them
 * so site geo from {@link WorldSitePanel} affects Blender without a manual
 * "Copy → Sun" step.
 */
export function blenderSunFromDesignState(parsed: unknown): BlenderSunLighting | null {
  if (!parsed || typeof parsed !== 'object') return null;
  const o = parsed as Record<string, unknown>;
  const sunRaw = (o.sun && typeof o.sun === 'object' ? o.sun : {}) as Partial<Sun>;
  const worldRaw = (o.world && typeof o.world === 'object' ? o.world : {}) as {
    lat?: number;
    lon?: number;
    northRotationDeg?: number;
  };
  const hasSignal =
    o.sun != null || worldRaw.lat != null || worldRaw.lon != null || worldRaw.northRotationDeg != null;
  if (!hasSignal) return null;
  const merged = SunSchema.parse({
    ...sunRaw,
    ...(worldRaw.lat != null ? { lat: worldRaw.lat } : {}),
    ...(worldRaw.lon != null ? { lon: worldRaw.lon } : {}),
    ...(sunRaw.northRotationDeg == null && worldRaw.northRotationDeg != null
      ? { northRotationDeg: worldRaw.northRotationDeg }
      : {}),
  });
  if (merged.enabled === false) return null;
  const dir = sunDirection(merged);
  const strength = dir.visible
    ? Math.min(14, 2.2 + Math.max(0, dir.altitudeDeg) / 18) * (merged.skyIntensity ?? 1)
    : 0;
  if (strength <= 0) return null;
  return {
    azimuthDeg: dir.azimuthDeg,
    elevationDeg: Math.max(0, Math.min(89, dir.altitudeDeg)),
    strength,
    color: '#fff8e4',
  };
}
