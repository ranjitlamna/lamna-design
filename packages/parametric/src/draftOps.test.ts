import { describe, expect, it } from 'vitest';
import {
  arcSliceProfileThroughThreePoints,
  arcUvAabbThroughThreePoints,
  buildSketchPlaneBasis,
  circleProfile,
  circleUvAabb,
  circumcircle2d,
  filletSegments,
  lineLineIntersection,
  offsetPolyline,
  offsetSegment,
  polygonArea,
  polygonBounds,
  rectProfile,
  rectUvFromOppositeCorners,
  segmentSegmentIntersection,
  trimSegment,
  extendSegment,
  worldToPlaneUv,
} from './draftOps.js';

describe('draftOps — sketch plane (T-W3b)', () => {
  it('buildSketchPlaneBasis returns orthonormal u,v for a floor normal', () => {
    const { u, v } = buildSketchPlaneBasis({ x: 0, y: 1, z: 0 });
    expect(Math.hypot(u.x, u.y, u.z)).toBeCloseTo(1);
    expect(Math.hypot(v.x, v.y, v.z)).toBeCloseTo(1);
    const dot = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) =>
      a.x * b.x + a.y * b.y + a.z * b.z;
    expect(dot(u, v)).toBeCloseTo(0);
  });

  it('worldToPlaneUv projects onto u,v', () => {
    const O = { x: 0, y: 0, z: 0 };
    const u = { x: 1, y: 0, z: 0 };
    const v = { x: 0, y: 0, z: 1 };
    const p = worldToPlaneUv(O, u, v, { x: 300, y: 0, z: 400 });
    expect(p.u).toBeCloseTo(300);
    expect(p.v).toBeCloseTo(400);
  });

  it('rectUvFromOppositeCorners', () => {
    const r = rectUvFromOppositeCorners({ x: 10, y: -5 }, { x: -2, y: 8 });
    expect(r.minU).toBeCloseTo(-2);
    expect(r.maxU).toBeCloseTo(10);
    expect(r.minV).toBeCloseTo(-5);
    expect(r.maxV).toBeCloseTo(8);
  });

  it('circleUvAabb', () => {
    const c = circleUvAabb({ x: 100, y: 200 }, 50);
    expect(c.minU).toBeCloseTo(50);
    expect(c.maxU).toBeCloseTo(150);
  });

  it('circumcircle2d + arc aabb', () => {
    const cc = circumcircle2d({ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 });
    expect(cc).not.toBeNull();
    expect(cc!.r).toBeCloseTo(1);
    const arc = arcUvAabbThroughThreePoints({ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 });
    expect(arc).not.toBeNull();
    expect(arc!.maxU - arc!.minU).toBeGreaterThan(1.5);
  });

  it('rectProfile yields four CCW corners with matching AABB', () => {
    const ring = rectProfile({ x: 10, y: -5 }, { x: -2, y: 8 });
    expect(ring).toHaveLength(4);
    const bb = polygonBounds(ring);
    expect(bb.minX).toBeCloseTo(-2);
    expect(bb.maxX).toBeCloseTo(10);
    expect(polygonArea(ring)).toBeCloseTo(12 * 13);
  });

  it('circleProfile samples a closed ring whose area approximates πr²', () => {
    const ring = circleProfile({ x: 0, y: 0 }, 100, 64);
    expect(ring.length).toBe(64);
    expect(polygonArea(ring)).toBeGreaterThan(Math.PI * 100 * 100 * 0.99);
    expect(polygonArea(ring)).toBeLessThan(Math.PI * 100 * 100);
  });

  it('arcSliceProfileThroughThreePoints returns a pizza-slice (centre + arc)', () => {
    const slice = arcSliceProfileThroughThreePoints(
      { x: 1, y: 0 },
      { x: 0, y: 1 },
      { x: -1, y: 0 }
    );
    expect(slice).not.toBeNull();
    // first vertex is the circle centre (0,0); subsequent points lie on the unit circle.
    expect(slice![0]!.x).toBeCloseTo(0);
    expect(slice![0]!.y).toBeCloseTo(0);
    for (let i = 1; i < slice!.length; i += 1) {
      expect(Math.hypot(slice![i]!.x, slice![i]!.y)).toBeCloseTo(1, 3);
    }
    // Half-disc area ≈ π/2.
    expect(polygonArea(slice!)).toBeGreaterThan(Math.PI / 2 - 0.05);
    expect(polygonArea(slice!)).toBeLessThan(Math.PI / 2 + 0.05);
  });
});

describe('draftOps — offset', () => {
  it('offsets a horizontal segment perpendicular to its direction', () => {
    const seg = { start: { x: 0, y: 0 }, end: { x: 100, y: 0 } };
    const o = offsetSegment(seg, 10);
    expect(o.start.y).toBeCloseTo(10);
    expect(o.end.y).toBeCloseTo(10);
    const o2 = offsetSegment(seg, -10);
    expect(o2.start.y).toBeCloseTo(-10);
  });

  it('offsets a polyline corner so neighbour edges meet at a miter', () => {
    const out = offsetPolyline(
      [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
      ],
      10
    );
    expect(out).toHaveLength(3);
    // Left-of-direction (CCW) offset moves the L inward: the corner
    // miter sits at (90, 10), 10mm in from each original edge.
    expect(out[1]!.x).toBeCloseTo(90);
    expect(out[1]!.y).toBeCloseTo(10);
  });
});

describe('draftOps — intersection', () => {
  it('finds infinite line intersection and respects parallels', () => {
    const a = { start: { x: 0, y: 0 }, end: { x: 100, y: 0 } };
    const b = { start: { x: 50, y: -50 }, end: { x: 50, y: 50 } };
    const p = lineLineIntersection(a, b);
    expect(p).not.toBeNull();
    expect(p!.x).toBeCloseTo(50);
    expect(p!.y).toBeCloseTo(0);
    const par = { start: { x: 0, y: 10 }, end: { x: 100, y: 10 } };
    expect(lineLineIntersection(a, par)).toBeNull();
  });

  it('strict segment intersection rejects out-of-range hits', () => {
    const a = { start: { x: 0, y: 0 }, end: { x: 100, y: 0 } };
    const b = { start: { x: 200, y: -50 }, end: { x: 200, y: 50 } };
    expect(segmentSegmentIntersection(a, b)).toBeNull();
  });
});

describe('draftOps — trim & extend', () => {
  it('trims the end of the target nearest the pick point', () => {
    const target = { start: { x: 0, y: 0 }, end: { x: 200, y: 0 } };
    const cutter = { start: { x: 100, y: -50 }, end: { x: 100, y: 50 } };
    const trimmed = trimSegment(target, cutter, { x: 180, y: 5 });
    expect(trimmed.start.x).toBeCloseTo(100);
    expect(trimmed.end.x).toBeCloseTo(200);
  });

  it('extends a segment to land on the cutter line', () => {
    const target = { start: { x: 0, y: 0 }, end: { x: 50, y: 0 } };
    const boundary = { start: { x: 100, y: -50 }, end: { x: 100, y: 50 } };
    const extended = extendSegment(target, boundary, { x: 49, y: 0 });
    expect(extended.end.x).toBeCloseTo(100);
  });
});

describe('draftOps — fillet', () => {
  it('fillets a 90° corner with the requested radius', () => {
    const a = { start: { x: 0, y: 0 }, end: { x: 100, y: 0 } };
    const b = { start: { x: 100, y: 0 }, end: { x: 100, y: 100 } };
    const result = filletSegments(a, b, 20);
    expect(result).not.toBeNull();
    expect(result!.arc.radius).toBeCloseTo(20);
    expect(result!.a.end.x).toBeCloseTo(80);
    expect(result!.b.start.y).toBeCloseTo(20);
  });

  it('rejects fillets larger than the available segment length', () => {
    const a = { start: { x: 0, y: 0 }, end: { x: 10, y: 0 } };
    const b = { start: { x: 10, y: 0 }, end: { x: 10, y: 10 } };
    expect(filletSegments(a, b, 50)).toBeNull();
  });
});

describe('draftOps — polygon', () => {
  it('computes polygon area for an axis-aligned rect', () => {
    const ring = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 50 },
      { x: 0, y: 50 },
    ];
    expect(polygonArea(ring)).toBeCloseTo(5000);
  });
});
