import { describe, expect, it } from 'vitest';
import type { Building, Space } from '@lamna/types';
import { cloneBuilding, DEFAULT_CLONE_OFFSET_MM, mergeFloorSlab } from './hierarchyOps';

const room: Space = {
  id: 'r1',
  name: 'Kitchen',
  walls: [{ id: 'w1', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, height: 2700, thickness: 100 }],
  modules: [
    {
      id: 'm1',
      type: 'base',
      x: 0,
      y: 0,
      width: 600,
      height: 720,
      depth: 560,
      thick: 18,
      shelves: 0,
      drawers: 0,
      material: 'mdf-18',
    },
  ],
};

const src: Building = {
  id: 'bldg-main',
  name: 'Main Building',
  origin: { x: 1000, y: 200 },
  rotationDeg: 15,
  floors: [
    {
      id: 'floor-ground',
      name: 'Ground',
      elevation: 0,
      height: 2700,
      rooms: [room],
      slab: { thickness: 150, material: 'concrete' },
    },
  ],
};

let n = 0;
function nextId(prefix: string) {
  n += 1;
  return `${prefix}-${n}`;
}

describe('cloneBuilding', () => {
  it('new building/floor/room ids, keeps geometry, offsets origin', () => {
    n = 0;
    const copy = cloneBuilding(src, nextId);
    expect(copy.id).toBe('bldg-1');
    expect(copy.id).not.toBe(src.id);
    expect(copy.name).toBe('Main Building copy');
    expect(copy.origin).toEqual({
      x: 1000 + DEFAULT_CLONE_OFFSET_MM,
      y: 200,
    });
    expect(copy.rotationDeg).toBe(15);
    expect(copy.floors[0]!.id).toBe('floor-2');
    expect(copy.floors[0]!.id).not.toBe('floor-ground');
    expect(copy.floors[0]!.rooms[0]!.id).toBe('room-3');
    expect(copy.floors[0]!.rooms[0]!.name).toBe('Kitchen');
    expect(copy.floors[0]!.rooms[0]!.walls[0]!.id).toBe('w1');
    expect(copy.floors[0]!.slab?.thickness).toBe(150);
    expect(src.id).toBe('bldg-main');
  });

  it('does not suffix copy twice', () => {
    n = 0;
    const once = cloneBuilding(src, nextId);
    n = 10;
    const twice = cloneBuilding(once, nextId);
    expect(twice.name).toBe('Main Building copy');
  });
});

describe('mergeFloorSlab', () => {
  it('fills concrete 150 mm defaults', () => {
    expect(mergeFloorSlab(undefined, {})).toEqual({ thickness: 150, material: 'concrete' });
  });

  it('patches thickness without dropping material', () => {
    expect(mergeFloorSlab({ thickness: 150, material: 'rcc' }, { thickness: 200 })).toEqual({
      thickness: 200,
      material: 'rcc',
    });
  });
});
