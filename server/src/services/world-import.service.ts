import { firstSitePlotPolygon, parseDxf, parseGeoJsonPlotPolygon, type PlotPoint } from '@lamna/dwg';

export type PlotImportFormat = 'geojson' | 'dxf';

export interface PlotImportResult {
  polygon: PlotPoint[];
  /** Present when GeoJSON was interpreted as WGS84. */
  centroid?: { lon: number; lat: number };
}

/**
 * Parse uploaded plot geometry into `world.plotPolygon` vertices (site-local mm).
 */
export function importPlotFromBuffer(
  buffer: Buffer,
  format: PlotImportFormat,
  units: 'wgs84' | 'mm' = 'wgs84'
): PlotImportResult {
  const text = buffer.toString('utf8');

  if (format === 'geojson') {
    const polygon = parseGeoJsonPlotPolygon(text, units === 'mm' ? 'mm' : 'wgs84');
    let centroid: { lon: number; lat: number } | undefined;
    if (units !== 'mm') {
      try {
        const root = JSON.parse(text) as unknown;
        const ring = extractFirstRingLonLat(root);
        if (ring && ring.length >= 3) {
          const sum = ring.reduce((a, [lon, lat]) => ({ lon: a.lon + lon, lat: a.lat + lat }), {
            lon: 0,
            lat: 0,
          });
          const n = ring.length;
          centroid = { lon: sum.lon / n, lat: sum.lat / n };
        }
      } catch {
        /* optional */
      }
    }
    return { polygon, centroid };
  }

  const parsed = parseDxf(text);
  const poly = firstSitePlotPolygon(parsed);
  if (!poly || poly.length < 3) {
    throw new Error('No closed LWPOLYLINE on SITE/PLOT/BOUNDARY-style layers in DXF');
  }
  return { polygon: poly.map((p) => ({ x: p.x, y: p.y })) };
}

function extractFirstRingLonLat(root: unknown): [number, number][] | null {
  if (!root || typeof root !== 'object') return null;
  const o = root as Record<string, unknown>;
  if (o.type === 'FeatureCollection' && Array.isArray(o.features)) {
    for (const f of o.features) {
      const r = extractFirstRingLonLat(f);
      if (r) return r;
    }
    return null;
  }
  if (o.type === 'Feature' && o.geometry) return extractFirstRingLonLat(o.geometry);
  if (o.type === 'Polygon' && Array.isArray(o.coordinates)) {
    const outer = o.coordinates[0];
    if (!Array.isArray(outer)) return null;
    const ring: [number, number][] = [];
    for (const p of outer) {
      if (!Array.isArray(p) || p.length < 2) return null;
      ring.push([Number(p[0]), Number(p[1])]);
    }
    return ring.length >= 3 ? ring : null;
  }
  if (o.type === 'MultiPolygon' && Array.isArray(o.coordinates)) {
    const first = o.coordinates[0];
    if (Array.isArray(first)) return extractFirstRingLonLat({ type: 'Polygon', coordinates: first });
  }
  return null;
}
