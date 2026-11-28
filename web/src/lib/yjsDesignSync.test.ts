import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import type { Building, Floor, Space } from '@lamna/types';
import {
  buildingsFromDoc,
  floorsFromDoc,
  getRoomsMap,
  parseBuilding,
  parseFloor,
  parseRoom,
  publishBuilding,
  publishFloor,
  publishRoom,
  publishRoomEdits,
  publishRooms,
  roomsFromDoc,
  YJS_LOCAL_ORIGIN,
} from './yjsDesignSync';

function room(id: string, name: string): Space {
  return {
    id,
    name,
    walls: [{ id: `${id}-w`, start: { x: 0, y: 0 }, end: { x: 1000, y: 0 }, height: 2700, thickness: 100 }],
    modules: [],
  };
}

describe('yjsDesignSync (D8)', () => {
  it('merges independent furniture coordinates from an older whole-position edit', () => {
    const a = new Y.Doc(), b = new Y.Doc();
    const sofa = { id: 'sofa', catalogItemId: 'built-in:decor:sofa-2seat', position: { x: 10, y: 20 }, z: 0, scale: 1, orientation: 0 };
    const living = { ...room('r', 'Living'), decor: [sofa] };
    publishRoom(a, living);
    a.getMap('decor-fields/' + JSON.stringify(['r', 'sofa'])).set('position', [{ x: 30, y: 40 }]);
    const prior = roomsFromDoc(a)[0]!;
    expect(prior.decor![0]!.position).toEqual({ x: 30, y: 40 });
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    publishRoomEdits(a, [{ ...prior, decor: [{ ...sofa, position: { x: 0, y: 40 } }] }], [prior]);
    publishRoomEdits(b, [{ ...prior, decor: [{ ...sofa, position: { x: 30, y: -25 } }] }], [prior]);
    Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    for (const doc of [a, b]) expect(roomsFromDoc(doc)[0]!.decor![0]!.position).toEqual({ x: 0, y: -25 });
  });
  it('keeps a deleted room absent across a concurrent rename until explicit restoration', () => {
    const a = new Y.Doc(), b = new Y.Doc();
    const retired = room('study', 'Study');
    publishRoom(a, retired);
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    publishRoomEdits(a, [], [retired]);
    publishRoomEdits(b, [{ ...retired, name: 'Office' }], [retired]);
    Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    expect(roomsFromDoc(a)).toEqual([]);
    expect(roomsFromDoc(b)).toEqual([]);
    publishRoomEdits(a, [retired], []);
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    expect(roomsFromDoc(b)).toEqual([retired]);
  });

  it('does not delete rooms when switching the active floor', () => {
    const doc = new Y.Doc();
    const prior = room('lower', 'Lower study'), next = room('upper', 'Upper study');
    publishRoom(doc, prior);
    publishRoomEdits(doc, [next], [prior], false);
    expect(roomsFromDoc(doc).map(r => r.id).sort()).toEqual(['lower', 'upper']);
  });

  it('keeps a resized window on its new host after a concurrent wall split', () => {
    const a = new Y.Doc(), b = new Y.Doc();
    const base = room('k', 'Kitchen');
    const wall = base.walls[0]!;
    const window = { id: 'glass', wallId: wall.id, position: 600, width: 300, height: 900, sillHeight: 900 };
    base.windows = [window];
    publishRoom(a, base);
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    const split = { x: 500, y: 0 };
    publishRoomEdits(a, [{ ...base, walls: [
      { ...wall, end: split }, { ...wall, id: 'return', start: split },
    ], windows: [{ ...window, wallId: 'return', position: 100 }] }], [base]);
    publishRoomEdits(b, [{ ...base, windows: [{ ...window, width: 350 }] }], [base]);
    Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    for (const doc of [a, b]) {
      const merged = roomsFromDoc(doc)[0]!;
      expect(merged.walls.map(w => w.id)).toEqual([wall.id, 'return']);
      expect(merged.windows).toEqual([{ ...window, wallId: 'return', position: 100, width: 350 }]);
    }
  });
  it('merges first sample dimensions independently and retains the slab outline edit', () => {
    const a = new Y.Doc(), b = new Y.Doc();
    const slab = { id: 'top', polygon: [{ x: 0, y: 0 }, { x: 900, y: 0 }, { x: 900, y: 600 }],
      material: 'Quartz', thickness: 30, topZ: 900, overhang: 20, edgeProfile: 'square' as const };
    const base = { ...room('k', 'Kitchen'), worktops: [slab] };
    const polygon = [...slab.polygon, { x: 0, y: 600 }];
    publishRoom(a, base);
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    publishRoomEdits(a, [{ ...base, worktops: [{ ...slab, polygon, finishRepeat: { widthMm: 500, heightMm: 1000 } }] }], [base]);
    publishRoomEdits(b, [{ ...base, worktops: [{ ...slab, finishRepeat: { widthMm: 1000, heightMm: 250 } }] }], [base]);
    Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    for (const doc of [a, b]) expect(roomsFromDoc(doc)[0]?.worktops).toEqual([
      { ...slab, polygon, finishRepeat: { widthMm: 500, heightMm: 250 } },
    ]);
  });

  it('keeps concurrent drafting annotations and edits on a shared section plane', () => {
    const a = new Y.Doc(), b = new Y.Doc();
    const start = {x: 0, y: 0}, end = {x: 1200, y: 0};
    const section = {id: 'S1', start, end, viewDirection: 'right' as const};
    const base = { ...room('k', 'Kitchen'), sectionPlanes: [section] };
    publishRoom(a, base);
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    for (const [doc, id] of [[a, 'A'], [b, 'B']] as const) {
      publishRoomEdits(doc, [{ ...base,
        dimensions: [{id, start, end}],
        angularDims: [{id, vertex: start, from: end, to: {x: 0, y: 900}}],
        drafts: [{id, kind: 'line', start, end}],
        leaders: [{id, anchor: start, textPos: end, text: 'Fit ' + id}],
        sectionPlanes: [{ ...section, ...(id === 'A' ? {name: 'Service cut'} : {viewDirection: 'left' as const}) }],
      }], [base]);
    }
    Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    for (const doc of [a, b]) {
      const merged = roomsFromDoc(doc)[0]!;
      for (const group of [merged.dimensions, merged.angularDims, merged.drafts, merged.leaders])
        expect(group?.map(item => item.id).sort()).toEqual(['A', 'B']);
      expect(merged.sectionPlanes).toEqual([{ ...section, name: 'Service cut', viewDirection: 'left' }]);
    }
  });

  it('retains independent tile width and rotation edits from the same room revision', () => {
    const a = new Y.Doc(), b = new Y.Doc();
    const tile = {
      id: 'floor', polygon: [{ x: 0, y: 0 }, { x: 800, y: 0 }, { x: 0, y: 800 }],
      tileWidth: 600, tileHeight: 300, grout: 5, color: '#777777',
    };
    const base = { ...room('k', 'Kitchen'), floorTilings: [tile] };
    publishRoom(a, base);
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    publishRoomEdits(a, [{ ...base, floorTilings: [{ ...tile, tileWidth: 595 }] }], [base]);
    publishRoomEdits(b, [{ ...base, floorTilings: [{ ...tile, rotation: 30 }] }], [base]);
    Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    for (const doc of [a, b]) {
      expect(roomsFromDoc(doc)[0]?.floorTilings).toEqual([{ ...tile, tileWidth: 595, rotation: 30 }]);
    }
  });

  it('merges disconnected edits to width and height and keeps a concurrent deletion', () => {
    const a = new Y.Doc();
    const b = new Y.Doc();
    const module = { id: 'sink', width: 900, height: 720 } as Space['modules'][number];
    const base = { ...room('k', 'Kitchen'), modules: [module] };
    publishRoom(a, base);
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    publishRoomEdits(a, [{ ...base, modules: [{ ...module, width: 800 }] }], [base]);
    publishRoomEdits(b, [{ ...base, modules: [{ ...module, height: 750 }] }], [base]);
    Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    const merged = roomsFromDoc(a)[0]!;
    expect(merged.modules).toEqual([{ id: 'sink', width: 800, height: 750 }]);
    publishRoomEdits(a, [{ ...merged, modules: [] }], [merged]);
    publishRoomEdits(b, [{ ...merged, modules: [{ ...merged.modules[0]!, width: 850 }] }], [merged]);
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
    for (const doc of [a, b]) expect(roomsFromDoc(doc)[0]!.modules).toEqual([]);
  });

  it('retains independent edits made before either peer receives the other update', () => {
    const a = new Y.Doc();
    const b = new Y.Doc();
    const base = { ...room('k', 'Kitchen'), modules: [
      { id: 'pantry', width: 600 }, { id: 'sink', width: 900 },
    ] } as Space;
    publishRoom(a, base);
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    publishRoomEdits(a, [{ ...base, modules: [{ ...base.modules[0]!, width: 650 }, base.modules[1]!] }], [base]);
    publishRoomEdits(b, [{ ...base, modules: [base.modules[0]!, { ...base.modules[1]!, width: 800 }] }], [base]);
    const pendingA = Y.encodeStateAsUpdate(a);
    Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
    Y.applyUpdate(b, pendingA);
    for (const doc of [a, b]) {
      expect(roomsFromDoc(doc)[0]?.modules.map(m => m.width)).toEqual([650, 800]);
    }
  });

  it('two docs: kitchen rename on A does not drop dining on B', () => {
    const a = new Y.Doc();
    const b = new Y.Doc();
    a.on('update', (u: Uint8Array, origin: unknown) => {
      if (origin === YJS_LOCAL_ORIGIN) Y.applyUpdate(b, u, 'net');
    });
    b.on('update', (u: Uint8Array, origin: unknown) => {
      if (origin === YJS_LOCAL_ORIGIN) Y.applyUpdate(a, u, 'net');
    });

    publishRooms(a, [room('k', 'Kitchen'), room('d', 'Dining')]);
    expect(roomsFromDoc(b).map((r) => r.name).sort()).toEqual(['Dining', 'Kitchen']);

    publishRoom(a, { ...room('k', 'Kitchen A'), name: 'Kitchen A' });
    const names = Object.fromEntries(roomsFromDoc(b).map((r) => [r.id, r.name]));
    expect(names.k).toBe('Kitchen A');
    expect(names.d).toBe('Dining');
  });

  it('publishRoom is a no-op when JSON already matches', () => {
    const doc = new Y.Doc();
    const r = room('k', 'Kitchen');
    expect(publishRoom(doc, r)).toBe(true);
    expect(publishRoom(doc, r)).toBe(false);
    expect(getRoomsMap(doc).size).toBe(1);
  });

  it('parseRoom rejects junk', () => {
    expect(parseRoom(null)).toBeNull();
    expect(parseRoom('{"nope":1}')).toBeNull();
    expect(parseRoom('not-json')).toBeNull();
  });

  it('F1 two docs: floor elevation rename on A does not drop other floor on B', () => {
    const a = new Y.Doc();
    const b = new Y.Doc();
    a.on('update', (u: Uint8Array, origin: unknown) => {
      if (origin === YJS_LOCAL_ORIGIN) Y.applyUpdate(b, u, 'net');
    });
    b.on('update', (u: Uint8Array, origin: unknown) => {
      if (origin === YJS_LOCAL_ORIGIN) Y.applyUpdate(a, u, 'net');
    });

    const ground: Floor = { id: 'fl-g', name: 'Ground', elevation: 0, height: 2700, rooms: [] };
    const first: Floor = { id: 'fl-1', name: 'First', elevation: 3000, height: 3000, rooms: [] };
    publishFloor(a, ground);
    publishFloor(a, first);
    expect(floorsFromDoc(b).map((f) => f.id).sort()).toEqual(['fl-1', 'fl-g']);

    publishFloor(a, { ...ground, name: 'Ground A', elevation: 150 });
    const byId = Object.fromEntries(floorsFromDoc(b).map((f) => [f.id, f]));
    expect(byId['fl-g']?.name).toBe('Ground A');
    expect(byId['fl-g']?.elevation).toBe(150);
    expect(byId['fl-1']?.name).toBe('First');
  });

  it('F1 two docs: building origin on A reaches B', () => {
    const a = new Y.Doc();
    const b = new Y.Doc();
    a.on('update', (u: Uint8Array, origin: unknown) => {
      if (origin === YJS_LOCAL_ORIGIN) Y.applyUpdate(b, u, 'net');
    });
    const villa: Building = {
      id: 'bldg-a',
      name: 'Villa',
      origin: { x: 0, y: 0 },
      floors: [],
    };
    publishBuilding(a, villa);
    publishBuilding(a, { ...villa, origin: { x: 4000, y: 0 }, name: 'Villa East' });
    const got = buildingsFromDoc(b)[0];
    expect(got?.name).toBe('Villa East');
    expect(got?.origin?.x).toBe(4000);
  });

  it('parseFloor / parseBuilding reject junk', () => {
    expect(parseFloor(null)).toBeNull();
    expect(parseFloor('{"id":"x"}')).toBeNull();
    expect(parseBuilding('not-json')).toBeNull();
  });
});
