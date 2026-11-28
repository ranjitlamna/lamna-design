import { describe, expect, it } from 'vitest';
import type { Module, Space } from '@lamna/types';
import { buildKitchenRunModules } from './kitchenRunKit';
import {
  findBestKitchenRunEdge,
  findGalleyWallPair,
  findLShapeWallCorner,
  findPolygonCornerPair,
  layoutModulesOnWallEdge,
  collectRunModuleIds,
  rebalanceWallRun,
} from './wallRunPlacement';

describe('wallRunPlacement (rev 13 P0)', () => {
  it('counts the inserted cabinet once and declines to rebalance a run that cannot fit', () => {
    const wardrobe: Module = { id: 'wardrobe', type: 'base', x: 60, y: 60, width: 2400,
      height: 2400, depth: 600, thick: 18, shelves: 2, drawers: 2, material: 'mdf-18' };
    const room: Space = { id: 'r', name: 'Bedroom', modules: [wardrobe], doors: [], windows: [],
      walls: [{ id: 'top', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, thickness: 120, height: 2700 },
        { id: 'opposite', start: { x: 4000, y: 3000 }, end: { x: 0, y: 3000 }, thickness: 120, height: 2700 }] };
    expect(collectRunModuleIds(room, wardrobe)).toEqual(['wardrobe']);
    expect(rebalanceWallRun(room, ['wardrobe', 'wardrobe'])?.positions).toHaveLength(1);
    const neighbour = { ...wardrobe, id: 'neighbour', x: 2480, width: 600 };
    room.modules.push(neighbour);
    const ids = collectRunModuleIds(room, neighbour);
    expect(ids).toEqual(['wardrobe', 'neighbour']);
    expect(rebalanceWallRun(room, ids)?.positions).toHaveLength(2);
    neighbour.width = 1800;
    expect(rebalanceWallRun(room, ids)).toBeNull();
  });

  it('findBestKitchenRunEdge picks vertical span ≥1200 mm', () => {
    const room: Space = {
      id: 'r1',
      name: 'L',
      walls: [{ id: 'w1', start: { x: 0, y: 0 }, end: { x: 0, y: 4800 }, thickness: 100, height: 2700 }],
      modules: [],
      doors: [],
      windows: [],
    };
    const edge = findBestKitchenRunEdge(room);
    expect(edge).not.toBeNull();
    expect(edge!.axis).toBe('v');
  });

  it('findGalleyWallPair detects parallel horizontal walls', () => {
    const room: Space = {
      id: 'g1',
      name: 'Galley',
      walls: [
        { id: 'w1', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, thickness: 100, height: 2700 },
        { id: 'w2', start: { x: 0, y: 2400 }, end: { x: 4000, y: 2400 }, thickness: 100, height: 2700 },
      ],
      modules: [],
      doors: [],
      windows: [],
    };
    const pair = findGalleyWallPair(room);
    expect(pair).not.toBeNull();
    expect(pair!.primary.axis).toBe('h');
    expect(pair!.secondary.axis).toBe('h');
  });

  it('findLShapeWallCorner detects perpendicular legs at shared corner', () => {
    const room: Space = {
      id: 'l1',
      name: 'L kitchen',
      walls: [
        { id: 'w1', start: { x: 0, y: 0 }, end: { x: 4200, y: 0 }, thickness: 100, height: 2700 },
        { id: 'w2', start: { x: 0, y: 0 }, end: { x: 0, y: 3000 }, thickness: 100, height: 2700 },
      ],
      modules: [],
      doors: [],
      windows: [],
    };
    const corner = findLShapeWallCorner(room);
    expect(corner).not.toBeNull();
    expect(corner!.primary.axis).not.toBe(corner!.secondary.axis);
  });

  it('findBestKitchenRunEdge picks oblique wall ≥1200 mm (rev 15 P0.2)', () => {
    const room: Space = {
      id: 'o1',
      name: 'Angled',
      walls: [{ id: 'w1', start: { x: 0, y: 0 }, end: { x: 4000, y: 4000 }, thickness: 100, height: 2700 }],
      modules: [],
      doors: [],
      windows: [],
    };
    const edge = findBestKitchenRunEdge(room);
    expect(edge).not.toBeNull();
    expect(edge!.axis).toBe('o');
  });

  it('layoutModulesOnWallEdge places modules with orientation on oblique wall', () => {
    const room: Space = {
      id: 'o2',
      name: 'Angled',
      walls: [{ id: 'w1', start: { x: 0, y: 0 }, end: { x: 4800, y: 0 }, thickness: 100, height: 2700 }],
      modules: [],
      doors: [],
      windows: [],
    };
    const edge = findBestKitchenRunEdge(room)!;
    const layout = layoutModulesOnWallEdge(edge, [
      { id: 'a', width: 600, depth: 560, orientation: 0 },
      { id: 'b', width: 600, depth: 560, orientation: 0 },
    ]);
    expect(layout.positions).toHaveLength(2);
    expect(layout.positions[0]!.x).toBeLessThan(layout.positions[1]!.x);
  });
});

describe('kitchenRunKit oblique (rev 15 P0.2)', () => {
  it('buildKitchenRunModules on 45° wall span', () => {
    const room: Space = {
      id: 'o3',
      name: 'Diagonal kitchen',
      walls: [{ id: 'w1', start: { x: 0, y: 0 }, end: { x: 5000, y: 5000 }, thickness: 100, height: 2700 }],
      modules: [],
      doors: [],
      windows: [],
    };
    const result = buildKitchenRunModules(room, undefined, { baseCount: 2, baseWidthMm: 600 });
    expect(result).not.toBeNull();
    expect(result!.baseModules.length).toBe(2);
    expect(result!.baseModules[0]!.orientation).not.toBe(0);
  });

  it('buildKitchenRunModules on polygon L with oblique leg (rev 16 P0)', () => {
    const room: Space = {
      id: 'poly-l',
      name: 'Polygon L',
      walls: [
        { id: 'w1', start: { x: 0, y: 0 }, end: { x: 4200, y: 0 }, thickness: 100, height: 2700 },
        { id: 'w2', start: { x: 0, y: 0 }, end: { x: 1800, y: 2800 }, thickness: 100, height: 2700 },
      ],
      modules: [],
      doors: [],
      windows: [],
    };
    expect(findLShapeWallCorner(room)).toBeNull();
    const pair = findPolygonCornerPair(room);
    expect(pair).not.toBeNull();
    const result = buildKitchenRunModules(room, undefined, { baseCount: 2, galleyOppositeRun: false });
    expect(result).not.toBeNull();
    expect(result!.baseModules.length).toBeGreaterThanOrEqual(2);
  });
});
