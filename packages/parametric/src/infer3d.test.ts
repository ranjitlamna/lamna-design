import { describe, expect, it } from 'vitest';
import { infer3d, inferPushPullDistance, type Infer3dInputs } from './infer3d.js';

const empty: Infer3dInputs = { points: [], segments: [] };

describe('infer3d', () => {
  it('returns free point when nothing in range', () => {
    const r = infer3d({ x: 100, y: 0, z: 100 }, empty, { tolMm: 10 });
    expect(r.kind).toBe('free');
    expect(r.point).toEqual({ x: 100, y: 0, z: 100 });
  });

  it('snaps to an endpoint within tolerance', () => {
    const ctx: Infer3dInputs = {
      points: [{ p: { x: 0, y: 0, z: 0 }, ref: 'm1', role: 'vertex' }],
      segments: [],
    };
    const r = infer3d({ x: 5, y: 0, z: 3 }, ctx, { tolMm: 10 });
    expect(r.kind).toBe('endpoint');
    expect(r.point).toEqual({ x: 0, y: 0, z: 0 });
    expect(r.refs).toEqual(['m1']);
  });

  it('ignores endpoint outside tolerance', () => {
    const ctx: Infer3dInputs = {
      points: [{ p: { x: 0, y: 0, z: 0 }, role: 'vertex' }],
      segments: [],
    };
    const r = infer3d({ x: 50, y: 0, z: 0 }, ctx, { tolMm: 10 });
    expect(r.kind).toBe('free');
  });

  it('prefers endpoint over midpoint when both in range', () => {
    const ctx: Infer3dInputs = {
      points: [{ p: { x: 0, y: 0, z: 0 }, role: 'vertex' }],
      segments: [{ a: { x: -4, y: 0, z: 0 }, b: { x: 4, y: 0, z: 0 } }], // midpoint at origin
    };
    const r = infer3d({ x: 1, y: 0, z: 0 }, ctx, { tolMm: 10 });
    expect(r.kind).toBe('endpoint');
  });

  it('finds segment midpoint', () => {
    const ctx: Infer3dInputs = {
      points: [],
      segments: [{ a: { x: 0, y: 0, z: 0 }, b: { x: 100, y: 0, z: 0 }, ref: 'e1' }],
    };
    const r = infer3d({ x: 52, y: 3, z: 0 }, ctx, { tolMm: 10 });
    expect(r.kind).toBe('midpoint');
    expect(r.point.x).toBeCloseTo(50);
    expect(r.refs).toEqual(['e1']);
  });

  it('snaps on-edge (clamped) when off the midpoint', () => {
    const ctx: Infer3dInputs = {
      points: [],
      segments: [{ a: { x: 0, y: 0, z: 0 }, b: { x: 100, y: 0, z: 0 } }],
    };
    const r = infer3d({ x: 20, y: 2, z: 0 }, ctx, { tolMm: 10 });
    expect(r.kind).toBe('on-edge');
    expect(r.point.x).toBeCloseTo(20);
    expect(r.point.y).toBeCloseTo(0);
  });

  it('locks to world X axis from an anchor', () => {
    const r = infer3d({ x: 300, y: 4, z: 2 }, empty, {
      tolMm: 10,
      from: { x: 0, y: 0, z: 0 },
    });
    expect(r.kind).toBe('axis-x');
    expect(r.point).toMatchObject({ y: 0, z: 0 });
    expect(r.point.x).toBeCloseTo(300);
    expect(r.guide).toBeDefined();
  });

  it('locks to world Z axis from an anchor', () => {
    const r = infer3d({ x: 3, y: 1, z: 500 }, empty, {
      tolMm: 10,
      from: { x: 0, y: 0, z: 0 },
    });
    expect(r.kind).toBe('axis-z');
    expect(r.point.z).toBeCloseTo(500);
  });

  it('infers parallel to a reference edge from the anchor', () => {
    const ctx: Infer3dInputs = {
      points: [],
      segments: [{ a: { x: 0, y: 0, z: 0 }, b: { x: 100, y: 0, z: 0 }, ref: 'edge' }],
    };
    const r = infer3d({ x: 200, y: 3, z: 50 }, ctx, {
      tolMm: 10,
      from: { x: 0, y: 0, z: 50 },
      enabled: { 'axis-x': false, 'axis-y': false, 'axis-z': false },
    });
    expect(r.kind).toBe('parallel');
    expect(r.point.z).toBeCloseTo(50);
    expect(r.point.y).toBeCloseTo(0);
  });

  it('infers perpendicular from anchor to a reference edge', () => {
    const ctx: Infer3dInputs = {
      points: [],
      segments: [{ a: { x: 0, y: 0, z: 0 }, b: { x: 100, y: 0, z: 0 }, ref: 'edge' }],
    };
    const r = infer3d({ x: 12, y: 5, z: 30 }, ctx, {
      tolMm: 10,
      from: { x: 10, y: 0, z: 20 },
      enabled: {
        parallel: false,
        midpoint: false,
        'on-edge': false,
        'axis-x': false,
        'axis-y': false,
        'axis-z': false,
      },
    });
    expect(r.kind).toBe('perpendicular');
    expect(r.point.x).toBeCloseTo(10);
    expect(r.point.z).toBeCloseTo(30);
  });

  it('respects disabled kinds', () => {
    const ctx: Infer3dInputs = {
      points: [{ p: { x: 0, y: 0, z: 0 }, role: 'vertex' }],
      segments: [],
    };
    const r = infer3d({ x: 2, y: 0, z: 0 }, ctx, { tolMm: 10, enabled: { endpoint: false } });
    expect(r.kind).toBe('free');
  });

  it('snaps to intersection of two crossing segments', () => {
    const ctx: Infer3dInputs = {
      points: [],
      segments: [
        { a: { x: 0, y: 0, z: 0 }, b: { x: 100, y: 0, z: 0 }, ref: 'a' },
        { a: { x: 50, y: -50, z: 0 }, b: { x: 50, y: 50, z: 0 }, ref: 'b' },
      ],
    };
    const r = infer3d({ x: 52, y: 2, z: 1 }, ctx, { tolMm: 15 });
    expect(r.kind).toBe('intersection');
    expect(r.point.x).toBeCloseTo(50, 0);
    expect(r.point.y).toBeCloseTo(0, 0);
    expect(r.guide).toBeDefined();
    expect(r.guide2).toBeDefined();
  });

  it('snaps push/pull distance to an inferred endpoint on the drag axis', () => {
    const ctx: Infer3dInputs = {
      points: [{ p: { x: 0, y: 0, z: 300 }, ref: 'top', role: 'vertex' }],
      segments: [],
    };
    const { distanceMm, inference } = inferPushPullDistance(
      { x: 5, y: 0, z: 295 },
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 0, z: 1 },
      ctx,
      { tolMm: 20 }
    );
    expect(inference.kind).toBe('endpoint');
    expect(distanceMm).toBeCloseTo(300, 0);
  });
});
