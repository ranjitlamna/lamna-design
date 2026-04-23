import { describe, expect, it } from 'vitest';
import { parseGeoJsonPlotPolygon, wgs84RingToPlotMm } from './geoJsonPlot.js';

describe('wgs84RingToPlotMm', () => {
  it('returns mm offsets relative to ring centroid', () => {
    const ring: [number, number][] = [
      [77.0, 13.0],
      [77.001, 13.0],
      [77.001, 13.001],
      [77.0, 13.001],
    ];
    const pts = wgs84RingToPlotMm(ring);
    expect(pts).toHaveLength(4);
    const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
    const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
    expect(cx).toBeCloseTo(0, 0);
    expect(cy).toBeCloseTo(0, 0);
    expect(Math.hypot(pts[1]!.x - pts[0]!.x, pts[1]!.y - pts[0]!.y)).toBeGreaterThan(50_000);
  });
});

describe('parseGeoJsonPlotPolygon', () => {
  it('parses Feature Polygon in WGS84', () => {
    const gj = {
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [10, 20],
            [10.001, 20],
            [10.001, 20.001],
            [10, 20.001],
            [10, 20],
          ],
        ],
      },
    };
    const pts = parseGeoJsonPlotPolygon(JSON.stringify(gj), 'wgs84');
    expect(pts.length).toBeGreaterThanOrEqual(3);
  });

  it('parses mm mode', () => {
    const gj = {
      type: 'Polygon',
      coordinates: [
        [
          [0, 0],
          [5000, 0],
          [5000, 3000],
          [0, 3000],
          [0, 0],
        ],
      ],
    };
    const pts = parseGeoJsonPlotPolygon(JSON.stringify(gj), 'mm');
    expect(pts).toEqual([
      { x: 0, y: 0 },
      { x: 5000, y: 0 },
      { x: 5000, y: 3000 },
      { x: 0, y: 3000 },
    ]);
  });
});
