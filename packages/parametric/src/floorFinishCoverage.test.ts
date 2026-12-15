import { expect, it } from 'vitest';
import type { DesignState, FloorTiling, Space, Stair } from '@lamna/types';
import { floorRegionsAroundStairs, floorTileCoverageMesh, isLegacyFullRoomBoardLayout, stairsOpeningOntoRoom, visibleFloorTileRegions } from './floorFinishCoverage.js';
import { tileJointOrigin } from './floorTileSetout.js';
import { patternedFloorTiles } from './patternedFloorTiles.js';
import { collectFloorRollouts } from './floorRollouts.js';

const rect = [{x:0,y:0},{x:5000,y:0},{x:5000,y:3200},{x:0,y:3200}];
const legacy = {polygon:rect, pattern:'running-bond' as const, tileWidth:165, tileHeight:1250};

it('uses the live active-building floor stack instead of its older building snapshot', () => {
  const stair: Stair = { id: 'stair', kind: 'straight', position: { x: 500, y: 700 }, orientation: 0,
    steps: 10, treadDepth: 260, riserHeight: 180, width: 900, toFloorId: 'upper' };
  const room = (id: string): Space => ({ id, name: id, walls: [], modules: [] });
  const lower = { id: 'lower', name: 'Lower', elevation: 0, height: 1800, rooms: [{ ...room('base'), stairs: [stair] }] };
  const upper = { id: 'upper', name: 'Upper', elevation: 1800, height: 1800, rooms: [room('landing')] };
  const design: DesignState = {
    designName: 'Stair alignment test',
    activeBuildingId: 'building', activeFloorId: 'upper', rooms: upper.rooms,
    floors: [lower, upper], buildings: [{ id: 'building', name: 'Building', floors: [{ ...lower, rooms: [] }] }],
  };
  expect(stairsOpeningOntoRoom(design, 'landing')).toEqual([stair]);
  expect(collectFloorRollouts(design)).toMatchObject([
    { floorId: 'lower', elevationMm: 0, rooms: [{ id: 'base' }] },
    { floorId: 'upper', elevationMm: 1800, rooms: [{ id: 'landing' }] },
  ]);
});

it('cuts the linked stair run out of an upper surface without losing existing voids', () => {
  const existing = [{ x: 3400, y: 500 }, { x: 3900, y: 500 }, { x: 3900, y: 900 }, { x: 3400, y: 900 }];
  const regions = floorRegionsAroundStairs(rect, [{
    id: 'stair', kind: 'straight', position: { x: 500, y: 700 }, orientation: 0,
    steps: 10, treadDepth: 260, riserHeight: 180, width: 900, toFloorId: 'upper',
  }], [existing]);
  expect(regions).toHaveLength(1);
  const holes = regions[0]!.cutouts;
  expect(holes).toHaveLength(2);
  expect(holes[0]).toEqual(expect.arrayContaining([{ x: 500, y: 700 }, { x: 3100, y: 1600 }]));
  expect(holes[1]).toEqual(expect.arrayContaining(existing));
});

it('matches coverage despite wall splits, starting vertex changes and reversed winding', () => {
  expect(isLegacyFullRoomBoardLayout(legacy, [
    {x:2000,y:0},rect[0]!,rect[3]!,rect[2]!,rect[1]!,
  ])).toBe(true);
  expect(isLegacyFullRoomBoardLayout({...legacy, polygon:[...rect].reverse()}, rect)).toBe(true);
});

it('rejects insets, equal-area different shapes, explicit finishes and ceramic layouts', () => {
  const inset = rect.map(p=>({x:p.x*.99+25,y:p.y*.99+16}));
  const translated = rect.map(p=>({...p,x:p.x+1}));
  expect(isLegacyFullRoomBoardLayout({...legacy, polygon:inset}, rect)).toBe(false);
  expect(isLegacyFullRoomBoardLayout({...legacy, polygon:translated}, rect)).toBe(false);
  expect(isLegacyFullRoomBoardLayout({...legacy, surfaceMaterial:'ceramic'}, rect)).toBe(false);
  expect(isLegacyFullRoomBoardLayout({...legacy, tileHeight:230}, rect)).toBe(false);
  expect(isLegacyFullRoomBoardLayout({...legacy, pattern:'grid'}, rect)).toBe(false);
});

it('carries the original tile origin through an inset and clips both faces and grout coverage', () => {
  const floor: FloorTiling = {
    ...legacy, id: 'oak', pattern: 'herringbone', color: '#888888', grout: 3, rotation: 37,
  };
  const inset = { ...floor, id: 'stone', pattern: 'grid' as const,
    polygon: [{ x: 1200, y: 800 }, { x: 2600, y: 800 }, { x: 2600, y: 2400 }, { x: 1200, y: 2400 }] };
  const [base, top] = visibleFloorTileRegions([floor, inset]);
  expect(top).toBe(inset);
  expect(base!.cutouts).toHaveLength(1);
  expect(base!.origin).toEqual(tileJointOrigin(floor));
  const { positions, indices } = floorTileCoverageMesh(base!);
  let area = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = indices.slice(i, i + 3).map(j => [positions[j * 2]!, positions[j * 2 + 1]!]);
    const cross = (b![0]! - a![0]!) * (c![1]! - a![1]!) - (b![1]! - a![1]!) * (c![0]! - a![0]!);
    expect(cross).toBeLessThan(0);
    area -= cross / 2;
  }
  expect(area).toBeCloseTo(5_000 * 3_200 - 1_400 * 1_600);
  const faces = patternedFloorTiles(base!, base!.origin!, true).positions;
  expect(faces.length).toBeGreaterThan(0);
  for (let i = 0; i < faces.length; i += 2) {
    const x = faces[i]!, y = faces[i + 1]!;
    expect(x > 1200.01 && x < 2599.99 && y > 800.01 && y < 2399.99).toBe(false);
  }
});

it('splits a crossed region and retains original identity when regions only touch', () => {
  const floor: FloorTiling = { ...legacy, id: 'floor', color: '#888888', grout: 3 };
  const strip = { ...floor, id: 'strip', polygon: [
    { x: 1200, y: 0 }, { x: 2600, y: 0 }, { x: 2600, y: 3200 }, { x: 1200, y: 3200 },
  ] };
  const [left, right, top] = visibleFloorTileRegions([floor, strip]);
  expect(left!.id).toBe('floor');
  expect(right!.id).toBe('floor');
  expect(left!.origin).toEqual(right!.origin);
  expect(top).toBe(strip);
  const adjacent = { ...floor, polygon: rect.map(p => ({ x: p.x + 5000, y: p.y })) };
  expect(visibleFloorTileRegions([floor, adjacent])[0]).toBe(floor);
  expect(visibleFloorTileRegions([floor, { ...floor, id: 'replacement' }])).toHaveLength(1);
});
