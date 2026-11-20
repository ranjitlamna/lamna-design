import { describe, expect, it } from 'vitest';
import type { Wall } from '@lamna/types';
import { wallLength } from '@lamna/parametric';
import {
  openingCenterOnWall,
  openingPositionFromWorld,
  snapToWalls,
} from './geometry';

const ARC: Wall = {
  id: 'arc1',
  start: { x: 0, y: 0 },
  end: { x: 2000, y: 0 },
  height: 2700,
  thickness: 100,
  shape: 'arc',
  arc: { bulge: 400 },
};

describe('snapToWalls on arc (D5)', () => {
  it('projects onto the arc, not the chord', () => {
    const hit = snapToWalls({ x: 1000, y: 800 }, [ARC], 900);
    expect(hit).not.toBeNull();
    expect(Math.abs(hit!.point.y)).toBeCloseTo(400, 0);
    expect(hit!.offsetAlong).toBeCloseTo(wallLength(ARC) / 2, 0);
  });
});

describe('openingPositionFromWorld on arc (D5)', () => {
  it('stores arc-length position so elevation can unroll', () => {
    const pos = openingPositionFromWorld(ARC, 900, { x: 1000, y: 400 });
    expect(pos).toBeCloseTo(wallLength(ARC) / 2 - 450, 0);
  });
});

describe('openingCenterOnWall on arc (D5)', () => {
  it('places the leaf on the curve', () => {
    const L = wallLength(ARC);
    const c = openingCenterOnWall(ARC, { position: L / 2 - 450, width: 900 });
    expect(c).not.toBeNull();
    expect(Math.abs(c!.y)).toBeCloseTo(400, 0);
  });
});
