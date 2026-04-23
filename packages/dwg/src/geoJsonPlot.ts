/**
 * Extract a single closed 2D ring from GeoJSON for `DesignState.world.plotPolygon`
 * (site-local mm, Z ignored). Shared by web and server plot import.
 */

export type PlotPoint = { x: number; y: number };

const MAX_POINTS = 64;

function ringFromGeoJsonCoords(ring: unknown): [number, number][] | null {
  if (!Array.isArray(ring) || ring.length < 3) return null;
  const out: [number, number][] = [];
  for (const p of ring) {
    if (!Array.isArray(p) || p.length < 2) return null;
    const a = Number(p[0]);
    const b = Number(p[1]);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
    out.push([a, b]);
  }
  if (out.length > MAX_POINTS) return null;
  const first = out[0];
  const last = out[out.length - 1];
  if (first && last && first[0] === last[0] && first[1] === last[1] && out.length > 3) {
    out.pop();
  }
  return out.length >= 3 ? out : null;
}

function findPolygonRing(root: unknown): [number, number][] | null {
  if (!root || typeof root !== 'object') return null;
  const o = root as Record<string, unknown>;
  if (o.type === 'FeatureCollection' && Array.isArray(o.features)) {
    for (const f of o.features) {
      const r = findPolygonRing(f);
      if (r) return r;
    }
    return null;
  }
  if (o.type === 'Feature' && o.geometry) {
    return findPolygonRing(o.geometry);
  }
  if (o.type === 'Polygon' && Array.isArray(o.coordinates)) {
    const outer = o.coordinates[0];
    return ringFromGeoJsonCoords(outer);
  }
  if (o.type === 'MultiPolygon' && Array.isArray(o.coordinates)) {
    const first = o.coordinates[0];
    if (Array.isArray(first)) {
      const outer = first[0];
      return ringFromGeoJsonCoords(outer);
    }
  }
  return null;
}

/** Rough local tangent plane: metres east/north from centroid, then mm. */
export function wgs84RingToPlotMm(ring: [number, number][]): PlotPoint[] {
  if (ring.length < 3) throw new Error('Ring needs at least 3 positions');
  const sum = ring.reduce(
    (acc, [lon, lat]) => {
      acc.lon += lon;
      acc.lat += lat;
      return acc;
    },
    { lon: 0, lat: 0 }
  );
  const n = ring.length;
  const cLon = sum.lon / n;
  const cLat = sum.lat / n;
  const cosLat = Math.cos((cLat * Math.PI) / 180);
  const mPerDegLat = 110_540;
  const mPerDegLon = 111_320 * cosLat;

  return ring.map(([lon, lat]) => {
    const dxM = (lon - cLon) * mPerDegLon;
    const dyM = (lat - cLat) * mPerDegLat;
    return { x: dxM * 1000, y: dyM * 1000 };
  });
}

export function parseGeoJsonPlotPolygon(text: string, mode: 'wgs84' | 'mm'): PlotPoint[] {
  let root: unknown;
  try {
    root = JSON.parse(text) as unknown;
  } catch {
    throw new Error('Invalid JSON');
  }
  const ring = findPolygonRing(root);
  if (!ring) throw new Error('No Polygon ring found (Feature / FeatureCollection / Polygon)');

  if (mode === 'mm') {
    return ring.map(([x, y]) => ({ x, y }));
  }
  const looksLikeDeg = ring.every(([a, b]) => Math.abs(a) <= 180 && Math.abs(b) <= 90);
  if (!looksLikeDeg) {
    throw new Error('WGS84 mode expects longitude ∈ [-180,180] and latitude ∈ [-90,90]');
  }
  return wgs84RingToPlotMm(ring);
}
