import { SunSchema, type Space, type Sun } from '@lamna/types';
import { closedRoomBoundary } from './layoutConflicts.js';
import { pointInPolygon } from './placementWarnings.js';
import { openingInfill } from './wallSolids.js';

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
  const dir = sunDirection(merged);
  const strength = merged.enabled && dir.visible
    ? Math.min(14, 2.2 + Math.max(0, dir.altitudeDeg) / 18) * (merged.skyIntensity ?? 1)
    : 0;
  return {
    azimuthDeg: dir.azimuthDeg,
    elevationDeg: Math.max(0, Math.min(89, dir.altitudeDeg)),
    strength,
    color: '#fff8e4',
  };
}

/** Aim the central ray through the window so it lands well inside the room. */
export function sunThroughWindow(room: Pick<Space, 'walls' | 'windows'>, windowId: string,
  target?: { x: number; y: number; height: number }) {
  const window = room.windows?.find(w => w.id === windowId && !w.hidden);
  const wall = room.walls.find(w => w.id === window?.wallId && !w.hidden);
  const boundary = closedRoomBoundary(room)?.map(([x, y]) => ({ x, y }));
  if (!window || !wall || !boundary) return;
  const pane = openingInfill(wall, window, 'window');
  const center = { x: pane.x + pane.width / 2, y: pane.z + pane.depth / 2 };
  const angle = pane.rotation * DEG;
  const normal = { x: -Math.sin(angle), y: Math.cos(angle) };
  const inside = (sign: number) => pointInPolygon({
    x: center.x + sign * normal.x * (wall.thickness / 2 + 20),
    y: center.y + sign * normal.y * (wall.thickness / 2 + 20),
  }, boundary);
  const side = inside(1) ? 1 : inside(-1) ? -1 : 0;
  if (!side) return;
  const inward = { x: normal.x * side, y: normal.y * side };
  let reach = 0;
  if (target) {
    const dx = target.x - center.x, dy = target.y - center.y;
    const inset = dx * inward.x + dy * inward.y;
    const drop = pane.y - target.height;
    if (![dx, dy, drop].every(Number.isFinite) || !pointInPolygon(target, boundary) ||
      inset <= wall.thickness / 2 || drop <= 0 || target.height < 0) return;
    // A grazing ray through thick masonry can hit the jamb or head.
    const throughWall = wall.thickness / (2 * inset);
    if (Math.abs(dx * inward.y - dy * inward.x) * throughWall >= pane.width / 2 ||
      drop * throughWall >= pane.height / 2) return;
    reach = Math.hypot(dx, dy);
    inward.x = dx / reach;
    inward.y = dy / reach;
  }
  let depth = Infinity;
  for (const [i, a] of boundary.entries()) {
    const b = boundary[(i + 1) % boundary.length]!;
    const dx = b.x - a.x, dy = b.y - a.y;
    const det = inward.x * dy - inward.y * dx;
    if (Math.abs(det) < 1e-6) continue;
    const wx = a.x - center.x, wy = a.y - center.y;
    const distance = (wx * dy - wy * dx) / det;
    const edge = (wx * inward.y - wy * inward.x) / det;
    if (distance > wall.thickness / 2 && edge >= 0 && edge <= 1) depth = Math.min(depth, distance);
  }
  if (!Number.isFinite(depth) || reach > depth) return;
  if (target) {
    return {
      azimuthDeg: (360 + Math.atan2(-inward.x, -inward.y) / DEG) % 360,
      elevationDeg: Math.atan2(pane.y - target.height, reach) / DEG,
    };
  }
  return {
    azimuthDeg: (360 + Math.round(Math.atan2(-inward.x, -inward.y) / DEG)) % 360,
    elevationDeg: Math.max(5, Math.min(85, Math.round(Math.atan2(pane.y, depth * .7) / DEG))),
  };
}
