import { SunSchema, type Space, type Sun } from '@lamna/types';
import { closedRoomBoundary } from './layoutConflicts.js';
import { pointInPolygon } from './placementWarnings.js';
import { openingInfill, openingTrim } from './wallSolids.js';
import { buildWindowArch } from './windowArch.js';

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

function roomDepth(boundary: { x: number; y: number }[], start: { x: number; y: number },
  direction: { x: number; y: number }, halfWall: number) {
  let depth = Infinity;
  for (const [i, a] of boundary.entries()) {
    const b = boundary[(i + 1) % boundary.length]!;
    const dx = b.x - a.x, dy = b.y - a.y;
    const det = direction.x * dy - direction.y * dx;
    if (Math.abs(det) < 1e-6) continue;
    const wx = a.x - start.x, wy = a.y - start.y;
    const distance = (wx * dy - wy * dx) / det;
    const edge = (wx * direction.y - wy * direction.x) / det;
    if (distance > halfWall && edge >= 0 && edge <= 1) depth = Math.min(depth, distance);
  }
  return depth;
}

function crossesGlazingBar(along: number, height: number, alongSlope: number,
  heightSlope: number, bar: { across: number; along: number; height: number; depth: number; width: number; sizeY: number }) {
  let near = bar.across - bar.depth / 2, far = bar.across + bar.depth / 2;
  for (const [offset, slope, halfExtent] of [
    [along - bar.along, alongSlope, bar.width / 2],
    [height - bar.height, heightSlope, bar.sizeY / 2],
  ] as const) {
    if (Math.abs(slope) < 1e-8) {
      if (Math.abs(offset) > halfExtent) return false;
      continue;
    }
    const a = (-halfExtent - offset) / slope, b = (halfExtent - offset) / slope;
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
    if (near > far) return false;
  }
  return true;
}

/** Aim the central solar ray through the opening and around its glazing bars. */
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
  const halfWall = wall.thickness / 2;
  if (!target) {
    const depth = roomDepth(boundary, center, inward, halfWall);
    if (!Number.isFinite(depth)) return;
    return {
      azimuthDeg: (360 + Math.round(Math.atan2(-inward.x, -inward.y) / DEG)) % 360,
      elevationDeg: Math.max(5, Math.min(85, Math.round(Math.atan2(pane.y, depth * .7) / DEG))),
    };
  }
  if (![target.x, target.y, target.height].every(Number.isFinite) || target.height < 0 ||
    !pointInPolygon(target, boundary)) return;

  const tangent = { x: Math.cos(angle), y: Math.sin(angle) };
  const dx = target.x - center.x, dy = target.y - center.y;
  const targetAcross = dx * inward.x + dy * inward.y;
  const targetAlong = dx * tangent.x + dy * tangent.y;
  if (targetAcross <= halfWall) return;

  const columns = window.glazingColumns ?? 1, rows = window.glazingRows ?? 1;
  const bars = columns > 1 || rows > 1 ? openingTrim(wall, [], [window])
    .filter(part => part.key.startsWith(window.id + '-glazing-bar-'))
    .map(part => {
      const x = part.x + part.width / 2 - center.x, y = part.z + part.depth / 2 - center.y;
      return {
        along: x * tangent.x + y * tangent.y, across: x * inward.x + y * inward.y,
        height: part.y, depth: part.depth, width: part.width, sizeY: part.height,
      };
    }) : [];
  const arch = bars.length ? buildWindowArch(wall, window) : undefined;
  const halfWidth = arch?.innerHalf ?? pane.width / 2;
  const halfHeight = arch ? window.height / 2 - arch.rail : pane.height / 2;
  const insidePane = (along: number, height: number) => {
    if (Math.abs(along) >= halfWidth || height <= -halfHeight) return false;
    const head = arch ? arch.spring + arch.innerRise * Math.sqrt(1 - (along / halfWidth) ** 2) : halfHeight;
    return height < head;
  };
  const offsets = (count: number, half: number) =>
    Array.from({ length: count }, (_, i) => ((2 * i + 1) / count - 1) * half);
  const candidates = bars.length ? offsets(columns, halfWidth).flatMap(along =>
    offsets(rows, halfHeight).map(height => ({ along, height }))) : [];
  candidates.sort((a, b) => Math.hypot(a.along, a.height) - Math.hypot(b.along, b.height)
    || Math.abs(a.along - targetAlong) - Math.abs(b.along - targetAlong));
  for (const { along, height } of [{ along: 0, height: 0 }, ...candidates]) {
    const drop = pane.y + height - target.height;
    if (drop <= 0) continue;
    const alongSlope = (targetAlong - along) / targetAcross;
    const heightSlope = -drop / targetAcross;
    if (!insidePane(along - halfWall * alongSlope, height - halfWall * heightSlope) ||
      !insidePane(along + halfWall * alongSlope, height + halfWall * heightSlope) ||
      bars.some(bar => crossesGlazingBar(along, pane.y + height, alongSlope, heightSlope, bar))) continue;

    const start = { x: center.x + along * tangent.x, y: center.y + along * tangent.y };
    const x = target.x - start.x, y = target.y - start.y;
    const reach = Math.hypot(x, y);
    const depth = roomDepth(boundary, start, { x: x / reach, y: y / reach }, halfWall);
    if (!Number.isFinite(depth) || reach > depth) continue;
    return {
      azimuthDeg: (360 + Math.atan2(-x, -y) / DEG) % 360,
      elevationDeg: Math.atan2(drop, reach) / DEG,
    };
  }
}
