import { describe, expect, it } from 'vitest';
import {
  latheSolid,
  maxEdgeUsage,
  resolveSweepProfile,
  revolveProfile,
  sweepProfile,
} from './sweep.js';

describe('sweepProfile', () => {
  it('sweeps a square profile along an L-path with watertight side mesh', () => {
    const profile = resolveSweepProfile('rectangle', null, 40);
    const path = [
      { x: 0, y: 0, z: 0 },
      { x: 1000, y: 0, z: 0 },
      { x: 1000, y: 0, z: 800 },
    ];
    const mesh = sweepProfile(profile, path, { closedProfile: true, capEnds: true });
    const vertCount = mesh.positions.length / 3;
    expect(vertCount).toBe(12); // 3 stations × 4 profile corners
    expect(mesh.indices.length % 3).toBe(0);
    expect(maxEdgeUsage(mesh.positions, mesh.indices)).toBe(2);
  });

  it.each([false, true])('winds the sides and both caps outward with reversed profile %s', reverse => {
    const profile = resolveSweepProfile('rectangle', null, 40);
    const mesh = sweepProfile(reverse ? [...profile].reverse() : profile, [
      { x: 0, y: 0, z: 0 },
      { x: 100, y: 0, z: 0 },
    ]);

    let signedVolume = 0;
    const edgeDirections = new Map<string, number>();
    for (let i = 0; i < mesh.indices.length; i += 3) {
      const face = mesh.indices.slice(i, i + 3);
      const [a, b, c] = face.map(index => mesh.positions.slice(index * 3, index * 3 + 3)) as [
        [number, number, number], [number, number, number], [number, number, number],
      ];
      signedVolume += (
        a[0] * (b[1] * c[2] - b[2] * c[1]) +
        a[1] * (b[2] * c[0] - b[0] * c[2]) +
        a[2] * (b[0] * c[1] - b[1] * c[0])
      ) / 6;
      for (let j = 0; j < face.length; j++) {
        const from = face[j]!;
        const to = face[(j + 1) % face.length]!;
        const key = String(Math.min(from, to)) + ':' + Math.max(from, to);
        edgeDirections.set(key, (edgeDirections.get(key) ?? 0) + (from < to ? 1 : -1));
      }
    }
    expect(signedVolume).toBeCloseTo(100 * 40 * 40);
    expect([...edgeDirections.values()].every(balance => balance === 0)).toBe(true);
  });

  it('closed path loop skips end caps', () => {
    const profile = resolveSweepProfile('rectangle', null, 30);
    const path = [
      { x: 0, y: 0, z: 0 },
      { x: 500, y: 0, z: 0 },
      { x: 500, y: 0, z: 500 },
      { x: 0, y: 0, z: 500 },
    ];
    const mesh = sweepProfile(profile, path, { closedPath: true, capEnds: true });
    expect(mesh.positions.length).toBeGreaterThan(0);
    expect(maxEdgeUsage(mesh.positions, mesh.indices)).toBe(2);
  });
});

describe('latheSolid / revolveProfile', () => {
  it('revolves a rectangle profile into a cylinder-like solid', () => {
    const profile = [
      { u: 0, v: 0 },
      { u: 50, v: 0 },
      { u: 50, v: 400 },
      { u: 0, v: 400 },
    ];
    const center = { x: 0, y: 0, z: 0 };
    const mesh = latheSolid(profile, center, 32);
    expect(mesh.positions.length).toBeGreaterThan(0);

    const r = 50;
    const h = 400;
    let minY = Infinity;
    let maxY = -Infinity;
    let maxR = 0;
    for (let i = 0; i < mesh.positions.length; i += 3) {
      const x = mesh.positions[i]!;
      const y = mesh.positions[i + 1]!;
      const z = mesh.positions[i + 2]!;
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
      maxR = Math.max(maxR, Math.hypot(x - center.x, z - center.z));
    }
    expect(minY).toBeCloseTo(0, 0);
    expect(maxY).toBeCloseTo(h, 0);
    expect(maxR).toBeCloseTo(r, 0);

    expect(mesh.positions.length).toBeGreaterThan(100);
    expect(maxEdgeUsage(mesh.positions, mesh.indices)).toBeLessThanOrEqual(2);
  });

  it('matches revolveProfile alias', () => {
    const profile = resolveSweepProfile('quarter-round', null, 40);
    const center = { x: 100, y: 50, z: 200 };
    expect(revolveProfile(profile, center, 16).positions.length).toBe(
      latheSolid(profile, center, 16).positions.length
    );
  });
});