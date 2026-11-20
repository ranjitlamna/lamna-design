import { beforeEach, describe, expect, it } from 'vitest';
import { useDesignStore } from './design.store';

describe('design.store hierarchy (D7)', () => {
  beforeEach(() => {
    useDesignStore.getState().setState(
      {
        designName: 'd7',
        rooms: [
          {
            id: 'r1',
            name: 'Kitchen',
            category: 'kitchen',
            walls: [{ id: 'w1', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, thickness: 100, height: 2700 }],
            modules: [],
          },
        ],
      },
      { resetHistory: true }
    );
  });

  it('setFloorSlab ensures a ground floor then writes thickness/material', () => {
    expect(useDesignStore.getState().state.floors).toBeUndefined();
    useDesignStore.getState().setFloorSlab('floor-ground', { thickness: 200, material: 'rcc' });
    const floors = useDesignStore.getState().state.floors;
    expect(floors).toHaveLength(1);
    expect(floors?.[0]?.id).toBe('floor-ground');
    expect(floors?.[0]?.slab).toEqual({ thickness: 200, material: 'rcc' });
    expect(useDesignStore.getState().state.rooms[0]?.id).toBe('r1');
  });

  it('updateFloor patches height, elevation, and baseShape', () => {
    useDesignStore.getState().setFloorSlab('floor-ground', { thickness: 150, material: 'concrete' });
    useDesignStore.getState().updateFloor('floor-ground', {
      height: 3000,
      elevation: 1500,
      baseShape: [
        { x: 0, y: 0 },
        { x: 4000, y: 0 },
        { x: 4000, y: 3000 },
        { x: 0, y: 3000 },
      ],
    });
    const f = useDesignStore.getState().state.floors?.[0];
    expect(f?.height).toBe(3000);
    expect(f?.elevation).toBe(1500);
    expect(f?.baseShape).toHaveLength(4);
  });

  it('setRoomFloorFinish writes Space.floorFinishId', () => {
    useDesignStore.getState().setRoomFloorFinish('r1', 'mat-oak');
    expect(useDesignStore.getState().state.rooms[0]?.floorFinishId).toBe('mat-oak');
    useDesignStore.getState().setRoomFloorFinish('r1', undefined);
    expect(useDesignStore.getState().state.rooms[0]?.floorFinishId).toBeUndefined();
  });

  it('cloneBuilding duplicates floors/rooms with new ids and offset origin', () => {
    useDesignStore.getState().addBuilding({
      id: 'bldg-a',
      name: 'Villa A',
      floors: [
        {
          id: 'fl-1',
          name: 'Ground',
          elevation: 0,
          height: 2700,
          rooms: useDesignStore.getState().state.rooms,
        },
      ],
    });
    useDesignStore.getState().updateBuilding('bldg-a', { origin: { x: 0, y: 0 }, rotationDeg: 0 });
    useDesignStore.getState().cloneBuilding('bldg-a');
    const buildings = useDesignStore.getState().state.buildings ?? [];
    expect(buildings.length).toBeGreaterThanOrEqual(2);
    const copy = buildings.find((b) => b.id !== 'bldg-a' && b.id !== 'bldg-main');
    expect(copy).toBeDefined();
    expect(copy!.name).toMatch(/copy$/);
    expect(copy!.origin?.x).toBeGreaterThan(0);
    expect(copy!.floors[0]!.rooms[0]!.id).not.toBe('r1');
  });

  it('updateBuilding writes origin and rotationDeg', () => {
    useDesignStore.getState().addBuilding({
      id: 'bldg-a',
      name: 'Villa A',
      floors: [{ id: 'fl-1', name: 'Ground', elevation: 0, height: 2700, rooms: [] }],
    });
    useDesignStore.getState().updateBuilding('bldg-a', { origin: { x: 2500, y: -800 }, rotationDeg: 30 });
    const b = useDesignStore.getState().state.buildings?.find((x) => x.id === 'bldg-a');
    expect(b?.origin).toEqual({ x: 2500, y: -800 });
    expect(b?.rotationDeg).toBe(30);
  });

  it('applyCollabRoom replaces a room without duplicating id', () => {
    useDesignStore.getState().applyCollabRoom({
      id: 'r1',
      name: 'Kitchen A',
      walls: [{ id: 'w1', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, thickness: 100, height: 2700 }],
      modules: [],
    });
    const rooms = useDesignStore.getState().state.rooms;
    expect(rooms).toHaveLength(1);
    expect(rooms[0]!.name).toBe('Kitchen A');
  });

  it('applyCollabFloor patches elevation and keeps rooms', () => {
    useDesignStore.getState().setFloorSlab('floor-ground', { thickness: 150, material: 'concrete' });
    useDesignStore.getState().applyCollabFloor({
      id: 'floor-ground',
      name: 'Ground A',
      elevation: 1500,
      height: 2700,
    });
    const f = useDesignStore.getState().state.floors?.[0];
    expect(f?.name).toBe('Ground A');
    expect(f?.elevation).toBe(1500);
    expect(f?.rooms[0]?.id).toBe('r1');
  });

  it('hydrate copies a floors-only file onto the active room list', () => {
    useDesignStore.getState().hydrateFromServer(
      {
        designName: 'floors-only',
        rooms: [],
        floors: [
          {
            id: 'ground',
            name: 'Ground floor',
            elevation: 0,
            height: 3000,
            rooms: [
              {
                id: 'hall',
                name: 'Hall',
                walls: [],
                modules: [],
              },
            ],
          },
        ],
      },
      3
    );
    const state = useDesignStore.getState().state;
    expect(state.activeFloorId).toBe('ground');
    expect(state.rooms.map((r) => r.id)).toEqual(['hall']);
    expect(useDesignStore.getState().selectedRoomId).toBe('hall');
  });
});
