import { describe, expect, it } from 'vitest';
import { autoDimensionElevation, autoDimensionWall } from './autoDim.js';

describe('autoDimensionWall', () => {
  it('emits overall wall chain', () => {
    const dims = autoDimensionWall({
      id: 'w1',
      start: { x: 0, y: 0 },
      end: { x: 4000, y: 0 },
      thickness: 100,
      height: 2700,
    });
    expect(dims.length).toBeGreaterThanOrEqual(1);
    expect(dims[0]!.offset).toBe(600);
  });
});

describe('autoDimensionElevation', () => {
  it('chains module widths, carcass heights, shelf pitches, opening head/sill', () => {
    const dims = autoDimensionElevation({
      wallLength: 4000,
      wallHeight: 2700,
      modules: [
        {
          x: 200,
          w: 900,
          z: 0,
          h: 2100,
          shelfZs: [600, 1200],
        },
      ],
      openings: [{ x: 1300, w: 900, z: 0, h: 2100 }],
    });

    const kinds = dims.map((d) => d.kind);
    expect(kinds.filter((k) => k === 'overall').length).toBeGreaterThanOrEqual(2);
    expect(kinds.filter((k) => k === 'module').length).toBeGreaterThanOrEqual(2);
    expect(kinds.filter((k) => k === 'shelf').length).toBeGreaterThanOrEqual(2);
    expect(kinds.filter((k) => k === 'opening').length).toBeGreaterThanOrEqual(3);
    expect(dims.length).toBeGreaterThanOrEqual(8);

    const shelfZs = dims.filter((d) => d.kind === 'shelf' && d.axis === 'z');
    expect(shelfZs.some((d) => Math.abs(d.end - d.start - 600) < 1)).toBe(true);

    const sill = dims.find((d) => d.kind === 'opening' && d.axis === 'z' && d.start === 0);
    expect(sill).toBeDefined();
    const head = dims.find((d) => d.kind === 'opening' && d.axis === 'z' && d.start === 2100);
    expect(head).toBeDefined();
    expect(head!.end).toBe(2700);
  });

  it('emits hinge / handle / system32 hardware centre chains (A3-HW)', () => {
    const dims = autoDimensionElevation({
      wallLength: 4000,
      wallHeight: 2700,
      modules: [{ x: 200, w: 900, z: 0, h: 2100, shelfZs: [] }],
      hardware: [
        { x: 232, z: 100, kind: 'hinge' },
        { x: 232, z: 2000, kind: 'hinge' },
        { x: 1060, z: 1050, kind: 'handle' },
        { x: 237, z: 37, kind: 'system32' },
      ],
    });
    const hw = dims.filter((d) => d.kind === 'hardware');
    expect(hw.length).toBeGreaterThanOrEqual(4);
    expect(hw.some((d) => Math.abs(d.start - 1060) < 1 || Math.abs(d.end - 1060) < 1)).toBe(true);
  });
});
