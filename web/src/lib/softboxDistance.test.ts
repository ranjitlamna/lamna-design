import { describe, expect, it } from 'vitest';
import { shortenSoftboxDistance } from './softboxDistance';

const box = { widthMm: 400, heightMm: 1200, fixedPowerW: 10, reflections: true,
  roomPosition: { x: 1600, y: 200, z: 1800 }, roomTarget: { x: 1000, y: 200, z: 1000 },
  sideMm: 0, forwardMm: 0, riseMm: 0, rollDeg: 37 };

describe('pinned softbox distance', () => {
  it('retains its target, incidence angle, apparent size and watts per area', () => {
    const result = shortenSoftboxDistance(box, 400)!;
    expect(result).toMatchObject({ roomTarget: box.roomTarget, rollDeg: 37,
      roomPosition: { x: 1240, y: 200, z: 1320 }, widthMm: 160, heightMm: 480 });
    expect(result.fixedPowerW).toBeCloseTo(1.6);
  });
  it('declines an invalid size, outward move, coincident source or metered power', () => {
    for (const distance of [100, 1200, NaN]) expect(shortenSoftboxDistance(box, distance)).toBeUndefined();
    expect(shortenSoftboxDistance({ ...box, roomPosition: box.roomTarget }, 400)).toBeUndefined();
    expect(shortenSoftboxDistance({ ...box, fixedPowerW: undefined }, 400)).toBeUndefined();
  });
});
