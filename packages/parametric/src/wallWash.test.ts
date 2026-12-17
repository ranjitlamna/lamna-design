import type { LightFixture } from '@lamna/types';
import { describe, expect, it } from 'vitest';
import { wallWashDistribution, wallWashIes, wallWashSetbackMm } from './wallWash.js';

const fixture = {
  id: 'wall-wash-lamp', kind: 'wall-wash', x: 970, y: 1801, z: 2705,
  wallWash: { x: 970, y: 751, z: 1320, widthMm: 700, heightMm: 2380, angleDeg: 0 },
} satisfies LightFixture;

function incident(light: typeof fixture, point: [number, number, number], normal: [number, number]) {
  const offset = [point[0] - light.x, point[1] - light.y, point[2] - light.z];
  const distance = Math.hypot(...offset);
  const [x, y, z] = offset.map(value => value / distance) as [number, number, number];
  const distribution = wallWashDistribution(light)!;
  return distribution(x,y,z) * Math.abs(x * normal[0] + y * normal[1]) / (distance / 1000) ** 2;
}

describe('wall wash optics', () => {
  it('compensates distance and incidence and feathers to darkness outside the intended surface', () => {
    const middle = incident(fixture, [970, 751, 1320], [0, 1]);
    expect(middle).toBeGreaterThan(50);
    expect(incident(fixture, [1170, 751, 600], [0, 1])).toBeCloseTo(middle);
    const edge = incident(fixture, [1355, 751, 1320], [0, 1]);
    expect(edge).toBeGreaterThan(0);
    expect(edge).toBeLessThan(middle);
    expect(incident(fixture, [1450, 751, 1320], [0, 1])).toBe(0);
    expect(wallWashDistribution(fixture)!(0, 1, 0)).toBe(0);
  });

  it('rotates the receiver independent of the lamp position', () => {
    const turned = { ...fixture, x: -fixture.y, y: fixture.x,
      wallWash: { ...fixture.wallWash, x: -fixture.wallWash.y, y: fixture.wallWash.x, angleDeg: 90 } };
    expect(wallWashSetbackMm(turned)).toBeCloseTo(1050);
    expect(incident(turned, [-751,1170,600], [1,0])).toBeCloseTo(incident(fixture,[1170,751,600],[0,1]));
  });

  it('exports a periodic Type C table and resolves a far, narrow beam', () => {
    const small = {...fixture, wallWash: {...fixture.wallWash, y: -17000, widthMm: 120, heightMm: 100}};
    const lines = wallWashIes(small)!.trim().split('\n');
    const [, , , verticalCount, horizontalCount, type] = lines[3]!.split(' ').map(Number);
    expect(type).toBe(1);
    expect(lines[5]!.split(' ')).toHaveLength(verticalCount!);
    expect(lines[6]!.split(' ')).toHaveLength(horizontalCount!);
    expect(lines[6]!.split(' ').at(-1)).toBe('360');
    const rows = lines.slice(7);
    expect(rows).toHaveLength(horizontalCount!);
    expect(rows[0]).toBe(rows.at(-1));
    expect(rows.flatMap(row => row.split(' ').map(Number)).some(value => value > 0)).toBe(true);
  });

  it('leaves existing fixture profiles alone and cannot shine from a coplanar source', () => {
    expect(wallWashIes({...fixture, wallWash: undefined})).toBeUndefined();
    expect(wallWashIes({...fixture, kind: 'spot'})).toBeUndefined();
    expect(wallWashIes({...fixture, y: fixture.wallWash.y})).toBeUndefined();
  });
});
