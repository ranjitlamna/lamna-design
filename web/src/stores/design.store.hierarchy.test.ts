import { beforeEach, describe, expect, it } from 'vitest';
import { useDesignStore } from './design.store';
import { useWorkspaceStore } from './workspace.store';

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

  it('keeps the floor sample size with its selected finish', () => {
    const { setRoomFloorFinish, setRoomFloorFinishRepeat, setRoomFloorFinishMirror } = useDesignStore.getState();
    const room = () => useDesignStore.getState().state.rooms[0];
    const dimensions = { widthMm: 1800, heightMm: 900 };
    setRoomFloorFinish('r1', 'mat-oak');
    setRoomFloorFinishRepeat('r1', dimensions);
    setRoomFloorFinishMirror('r1', true);
    setRoomFloorFinish('r1', 'mat-oak', 'Oak');
    expect(room()).toMatchObject({ floorFinishId: 'mat-oak', floorFinishRepeat: dimensions, floorFinishMirror: true });
    setRoomFloorFinishRepeat('r1', undefined);
    expect(room()?.floorFinishId).toBe('mat-oak');
    expect(room()?.floorFinishRepeat).toBeUndefined();
    expect(room()?.floorFinishMirror).toBe(true);
    setRoomFloorFinishRepeat('r1', dimensions);
    setRoomFloorFinish('r1', 'mat-stone');
    expect(room()?.floorFinishId).toBe('mat-stone');
    expect(room()?.floorFinishRepeat).toBeUndefined();
    expect(room()?.floorFinishMirror).toBeUndefined();
    setRoomFloorFinish('r1', undefined);
    expect(room()?.floorFinishId).toBeUndefined();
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

  it('keeps a closed wall loop in the empty room being drawn', () => {
    useDesignStore.getState().addWall('r1', {
      id: 'w2',
      start: { x: 4000, y: 0 },
      end: { x: 4000, y: 3000 },
      thickness: 100,
      height: 2700,
    });
    const before = useDesignStore.getState().state.rooms.length;
    const created = useDesignStore.getState().extractWallsToRoom('r1', ['w1', 'w2']);
    expect(created).toBeNull();
    expect(useDesignStore.getState().state.rooms).toHaveLength(before);
    expect(useDesignStore.getState().state.rooms[0]?.walls.map((w) => w.id)).toEqual(['w1', 'w2']);
  });

  it('moves openings with walls extracted out of a furnished room', () => {
    useDesignStore.getState().addWall('r1', {
      id: 'w2',
      start: { x: 4000, y: 0 },
      end: { x: 4000, y: 3000 },
      thickness: 100,
      height: 2700,
    });
    useDesignStore.getState().addWall('r1', {
      id: 'w3',
      start: { x: 4000, y: 3000 },
      end: { x: 0, y: 3000 },
      thickness: 100,
      height: 2700,
    });
    useDesignStore.getState().addModule('r1', {
      id: 'm1',
      type: 'base',
      x: 100,
      y: 100,
      width: 600,
      height: 720,
      depth: 560,
      thick: 18,
      shelves: 0,
      drawers: 0,
      material: 'mdf-18',
    });
    useDesignStore.getState().addDoor('r1', {
      id: 'd1',
      wallId: 'w2',
      position: 400,
      width: 900,
      height: 2100,
    });
    const created = useDesignStore.getState().extractWallsToRoom('r1', ['w2', 'w3']);
    expect(created).toBeTruthy();
    const rooms = useDesignStore.getState().state.rooms;
    expect(rooms).toHaveLength(2);
    expect(rooms[0]?.walls.map((w) => w.id)).toEqual(['w1']);
    expect(rooms[0]?.doors ?? []).toHaveLength(0);
    expect(rooms[1]?.doors?.[0]?.id).toBe('d1');
  });

  it('keeps an opening in place when the wall start moves', () => {
    useDesignStore.getState().addDoor('r1', {
      id: 'd1',
      wallId: 'w1',
      position: 900,
      width: 900,
      height: 2100,
    });
    useDesignStore.getState().updateWall('r1', 'w1', { start: { x: 100, y: 0 } });
    expect(useDesignStore.getState().state.rooms[0]?.doors?.[0]?.position).toBeCloseTo(800, 5);
  });

  it('saves undo and redo as new edits and keeps a late acknowledgement from marking redo clean', () => {
    const store = useDesignStore;
    store.getState().renameRoom('r1', 'Kitchen survey');
    const edit = store.getState().revision;
    store.getState().markSaved(2, edit);
    store.temporal.getState().undo();
    const undone = store.getState().revision;
    expect(undone).toBeGreaterThan(edit);
    expect(store.getState().serverRevision).toBe(2);
    expect(store.getState().state.rooms[0]!.name).toBe('Kitchen');
    expect(store.getState().hasUnsavedChanges()).toBe(true);
    store.temporal.getState().redo();
    store.getState().markSaved(3, undone);
    expect(store.getState().state.rooms[0]!.name).toBe('Kitchen survey');
    expect(store.getState().revision).toBeGreaterThan(undone);
    expect(store.getState().hasUnsavedChanges()).toBe(true);
    store.getState().markSaved(4, store.getState().revision);
    expect(store.getState().hasUnsavedChanges()).toBe(false);
  });

  it('prunes a selected cabinet removed by undo without dropping a surviving selection', () => {
    const store = useDesignStore;
    const original = {
      id: 'cabinet-a', type: 'base' as const, x: 0, y: 0,
      width: 600, height: 720, depth: 580, thick: 18, shelves: 1, drawers: 0, material: 'BWR',
    };
    const copy = { ...original, id: 'cabinet-b', x: 700 };
    const initialSelection = { kind: 'module' as const, id: original.id, parentId: 'r1' };
    const copySelection = { ...initialSelection, id: copy.id };
    const workspace = useWorkspaceStore.getState();
    try {
      store.getState().addModule('r1', original);
      store.getState().addModule('r1', copy);
      workspace.setMarqueeSelection([initialSelection, copySelection]);

      store.temporal.getState().undo();
      expect(useWorkspaceStore.getState().selectionMulti).toEqual([initialSelection]);
      expect(useWorkspaceStore.getState().selection).toEqual(initialSelection);

      store.temporal.getState().redo();
      expect(store.getState().state.rooms[0]?.modules.map(module => module.id)).toEqual([original.id, copy.id]);
      expect(useWorkspaceStore.getState().selectionMulti).toEqual([initialSelection]);
    } finally {
      workspace.clearSelection();
    }
  });

  it('does not mark edits made during a save as saved', () => {
    const sent = useDesignStore.getState().revision;
    useDesignStore.getState().renameRoom('r1', 'Kitchen renamed');
    useDesignStore.getState().markSaved(4, sent);
    const ds = useDesignStore.getState();
    expect(ds.serverRevision).toBe(4);
    expect(ds.hasUnsavedChanges()).toBe(true);
    expect(ds.state.rooms[0]?.name).toBe('Kitchen renamed');
  });

  it('keeps unsaved edits and both floors when a different server copy arrives', () => {
    useDesignStore.getState().renameRoom('r1', 'Kept');
    const local = useDesignStore.getState().state;
    useDesignStore.getState().hydrateFromServer(
      {
        ...local,
        rooms: [{ ...local.rooms[0]!, name: 'Server' }],
        floors: [
          { id: 'fl-g', name: 'Ground', elevation: 0, height: 2700, rooms: [] },
          {
            id: 'fl-1',
            name: 'First',
            elevation: 3000,
            height: 2700,
            rooms: [{ id: 'r-up', name: 'Bed', walls: [], modules: [] }],
          },
        ],
      },
      9,
    );
    expect(useDesignStore.getState().state.rooms[0]?.name).toBe('Kept');
    expect(useDesignStore.getState().pendingServerRevision).toBe(9);
    expect(useDesignStore.getState().pendingServerState?.floors?.map((f) => f.id)).toEqual(['fl-g', 'fl-1']);
  });

  it('loads a clean two-floor file with the same room ids', () => {
    const base = useDesignStore.getState().state;
    useDesignStore.getState().hydrateFromServer(
      {
        ...base,
        activeFloorId: 'fl-g',
        floors: [
          { id: 'fl-g', name: 'Ground', elevation: 0, height: 2700, rooms: base.rooms },
          {
            id: 'fl-1',
            name: 'First',
            elevation: 3000,
            height: 2700,
            rooms: [{ id: 'r-up', name: 'Bed', walls: [], modules: [] }],
          },
        ],
      },
      2,
    );
    const floors = useDesignStore.getState().state.floors ?? [];
    expect(floors.map((f) => f.id)).toEqual(['fl-g', 'fl-1']);
    expect(floors[1]?.rooms[0]?.id).toBe('r-up');
    expect(useDesignStore.getState().state.rooms[0]?.id).toBe('r1');
  });
});
