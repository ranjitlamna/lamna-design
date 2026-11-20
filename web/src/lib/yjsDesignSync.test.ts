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
