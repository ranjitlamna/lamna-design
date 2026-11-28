import { describe, expect, it } from 'vitest';
import { angularDimensionGeometry, drawingPlanExtents, modulePlanCorners, paperMillimetresAtScale, planDrawScale } from './planDrawScale.js';

describe('angular dimensions in plan coordinates', () => {
  const dim = { id: 'corner', vertex: { x: 0, y: 0 }, from: { x: 50, y: 0 }, to: { x: 0, y: -50 }, radius: 100 };
  it('places a reflex label inside the measured sweep and includes the complete arc in the viewport', () => {
    const { labelPoint, text } = angularDimensionGeometry(dim);
    expect(text).toBe('270.0°');
    expect(labelPoint.x).toBeCloseTo(-300 / Math.sqrt(2));
    expect(labelPoint.y).toBeCloseTo(300 / Math.sqrt(2));
    const bounds = drawingPlanExtents({ walls: [], modules: [], angularDims: [dim] });
    expect(bounds.minY).toBe(-100);
    expect(bounds.minX + bounds.width).toBeCloseTo(100);
  });
  it('preserves custom labels and excludes hidden and undefined angles from view fitting', () => {
    expect(angularDimensionGeometry({ ...dim, label: 'Finished corner' }).text).toBe('Finished corner');
    const room = { walls: [], modules: [] };
    expect(drawingPlanExtents({ ...room, angularDims: [{ ...dim, hidden: true }, { ...dim, from: dim.vertex }] }))
      .toEqual(drawingPlanExtents(room));
  });
});

describe('planDrawScale', () => {
  it('prints a 5 m wall as 100 mm at 1:50 when the viewport can hold it', () => {
    expect(paperMillimetresAtScale(5000, 50)).toBe(100);
    const decision = planDrawScale({
      worldWidthMm: 5000,
      worldHeightMm: 4000,
      viewWidthMm: 560,
      viewHeightMm: 380,
      requestedScale: 50,
    });
    expect(decision.fitsRequestedScale).toBe(true);
    expect(decision.notation).toBe('SCALE 1:50');
    expect(5000 * decision.mmPerWorldMm).toBeCloseTo(100, 5);
  });

  it('marks a fitted view NTS instead of claiming the requested scale', () => {
    const decision = planDrawScale({
      worldWidthMm: 5000,
      worldHeightMm: 4000,
      viewWidthMm: 80,
      viewHeightMm: 60,
      requestedScale: 50,
    });
    expect(decision.fitsRequestedScale).toBe(false);
    expect(decision.notation).toBe('NTS');
    expect(5000 * decision.mmPerWorldMm).toBeLessThan(100);
  });

  it('rotates a cabinet footprint around its plan origin', () => {
    const corners = modulePlanCorners({ x: 100, y: 200, width: 600, depth: 580, orientation: 90 });
    expect(corners[1]!.x).toBeCloseTo(100, 5);
    expect(corners[1]!.y).toBeCloseTo(800, 5);
  });
});
