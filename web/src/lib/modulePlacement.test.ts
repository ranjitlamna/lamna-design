import { describe, expect, it } from 'vitest';
import { placeModule } from './modulePlacement';
import type { Module, Space } from '@lamna/types';

const room: Space = {
  id: 'r1',
  name: 'Rect',
  walls: [
    { id: 'w1', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, height: 2700, thickness: 100 },
    { id: 'w2', start: { x: 4000, y: 0 }, end: { x: 4000, y: 3000 }, height: 2700, thickness: 100 },
    { id: 'w3', start: { x: 4000, y: 3000 }, end: { x: 0, y: 3000 }, height: 2700, thickness: 100 },
    { id: 'w4', start: { x: 0, y: 3000 }, end: { x: 0, y: 0 }, height: 2700, thickness: 100 },
  ],
  modules: [],
};

function mkMod(id: string, x: number, y: number, w = 600, d = 600): Module {
  return {
    id,
    type: 'base',
    x, y,
    width: w,
    height: 720,
    depth: d,
    thick: 18,
    shelves: 0,
    drawers: 0,
    material: 'mdf-18',
    orientation: 0,
  };
}

describe('placeModule', () => {
  it('snaps a module dropped near the top wall to the inside face of that wall', () => {
    const out = placeModule({
      desired: { x: 1000, y: 200 },
      width: 600,
      depth: 600,
      room,
    });
    // Wall thickness is 100 → the inside face is 50mm into the room.
    expect(out.y).toBe(50);
    expect(out.snappedTo).toBe('wall');
  });

  it('clips a module that would otherwise spill past the right wall', () => {
    const out = placeModule({
      desired: { x: 3800, y: 1500 },
      width: 600,
      depth: 600,
      room,
    });
    // 100mm wall → 50mm inset, so right interior edge is at 3950.
    expect(out.x).toBeLessThanOrEqual(4000 - 600 - 50);
  });

  it('parks a corner-targeted module flush in the corner without clipping the perpendicular wall', () => {
    const out = placeModule({
      desired: { x: 0, y: 0 },
      width: 600,
      depth: 600,
      room,
      wallSnapMm: 1_000_000,
    });
    // Top wall thickness = 100, left wall thickness = 100 → interior corner
    // is at (50, 50). The cabinet should sit *exactly* at that corner.
    expect(out.x).toBe(50);
    expect(out.y).toBe(50);
  });

  it('slides next to an existing module instead of overlapping it', () => {
    // Existing cabinet placed at the wall-inset y=50 to mimic real placement.
    const occupied: Space = { ...room, modules: [mkMod('a', 0, 50, 600, 600)] };
    const out = placeModule({
      desired: { x: 100, y: 100 },
      width: 600,
      depth: 600,
      room: occupied,
    });
    expect(out.y).toBe(50);
    expect(out.x).toBeGreaterThanOrEqual(600);
    expect(out.snappedTo).toBe('wall+modules');
  });

  it('allows wall module at same X as base (separate elevation bands)', () => {
    const baseMod = mkMod('base1', 50, 50, 600, 600);
    (baseMod as { type: string }).type = 'base';
    const occupied: Space = { ...room, modules: [baseMod] };
    const out = placeModule({
      desired: { x: 100, y: 100 },
      width: 600,
      depth: 350,
      room: occupied,
      wallSnapMm: 1_000_000,
      candidateType: 'wall',
    });
    expect(out.x).toBe(50);
    expect(out.y).toBe(50);
  });

  it('with autoRotateNearWall returns a suggestedOrientation (0/90/180/270)', () => {
    const out = placeModule({
      desired: { x: 1000, y: 200 },
      width: 600,
      depth: 600,
      room,
      autoRotateNearWall: true,
    });
    expect(out.suggestedOrientation).toBeDefined();
    expect([0, 90, 180, 270]).toContain(out.suggestedOrientation);
  });

  it('T-W7b corner-snaps when desired is within cornerSnapThresholdMm of an interior corner', () => {
    const out = placeModule({
      desired: { x: 55, y: 55 },
      width: 600,
      depth: 600,
      room,
      wallSnapMm: 8,
      cornerSnapThresholdMm: 100,
    });
    expect(out.cornerSnapped).toBe(true);
    expect(out.x).toBe(50);
    expect(out.y).toBe(50);
  });

  it('T-W7b suppressCornerSnap skips corner snap', () => {
    const out = placeModule({
      desired: { x: 55, y: 55 },
      width: 600,
      depth: 600,
      room,
      wallSnapMm: 8,
      cornerSnapThresholdMm: 100,
      suppressCornerSnap: true,
    });
    expect(out.cornerSnapped).toBeUndefined();
  });

  it('places the third module past the second along the wall', () => {
    const occupied: Space = {
      ...room,
      modules: [mkMod('a', 0, 50, 600, 600), mkMod('b', 600, 50, 600, 600)],
    };
    const out = placeModule({
      desired: { x: 200, y: 200 },
      width: 600,
      depth: 600,
      room: occupied,
      gapMm: 0,
    });
    expect(out.y).toBe(50);
    expect(out.x).toBeGreaterThanOrEqual(1200);
  });

  it('T3 flags outside-room when footprint exits an L-shaped polygon', () => {
    const lRoom: Space = {
      id: 'l1',
      name: 'L',
      walls: [
        { id: 'w1', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, height: 2700, thickness: 100 },
        { id: 'w2', start: { x: 4000, y: 0 }, end: { x: 4000, y: 2000 }, height: 2700, thickness: 100 },
        { id: 'w3', start: { x: 4000, y: 2000 }, end: { x: 2000, y: 2000 }, height: 2700, thickness: 100 },
        { id: 'w4', start: { x: 2000, y: 2000 }, end: { x: 2000, y: 4000 }, height: 2700, thickness: 100 },
        { id: 'w5', start: { x: 2000, y: 4000 }, end: { x: 0, y: 4000 }, height: 2700, thickness: 100 },
        { id: 'w6', start: { x: 0, y: 4000 }, end: { x: 0, y: 0 }, height: 2700, thickness: 100 },
      ],
      modules: [],
    };
    const out = placeModule({
      desired: { x: 3200, y: 3200 },
      width: 600,
      depth: 600,
      room: lRoom,
      wallSnapMm: 8,
    });
    expect(out.placementWarnings).toContain('outside-room');
  });

  it('T3 valid kitchen placement has no outside-room warning', () => {
    const out = placeModule({
      desired: { x: 400, y: 400 },
      width: 600,
      depth: 580,
      room,
      wallSnapMm: 600,
    });
    expect(out.placementWarnings ?? []).not.toContain('outside-room');
  });
});
