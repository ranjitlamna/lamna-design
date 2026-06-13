import { describe, expect, it } from 'vitest';
import {
  contouredCutlistRow,
  polygonAreaMm2,
  polygonPerimeterMm,
  rowContourLengthM,
} from './panelShape.js';

describe('panelShape', () => {
  it('computes rectangle area via shoelace', () => {
    const area = polygonAreaMm2([
      [0, 0],
      [400, 0],
      [400, 600],
      [0, 600],
    ]);
    expect(area).toBe(400 * 600);
  });

  it('contoured row bbox matches outline extents', () => {
    const row = contouredCutlistRow(
      'Curved Front',
      [
        [0, 0],
        [500, 0],
        [500, 720],
        [0, 720],
      ],
      18,
      'Walnut Veneer'
    );
    expect(row.width).toBe(500);
    expect(row.length).toBe(720);
    expect(row.footprint).toBe('contour');
    expect(row.shape?.kind).toBe('contour');
  });

  it('reports contour perimeter for machining quote metric', () => {
    const row = contouredCutlistRow(
      'Arc Front',
      [
        [0, 0],
        [300, 0],
        [300, 400],
        [0, 400],
      ],
      18,
      'White Laminate',
      2
    );
    const outline = row.shape?.kind === 'contour' ? row.shape.outlineMm : [];
    const perim = polygonPerimeterMm(outline);
    expect(rowContourLengthM(row)).toBeCloseTo((perim * 2) / 1000, 5);
  });
});
