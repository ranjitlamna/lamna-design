import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { CAMERA_BOOKMARK_MAP, CAMERA_ORDER_MAP, STOCK_SELECTION_MAP, sheetScheduleKey, type ProjectSheet } from '@lamna/types';
import { mergeCollabMapsIntoState, seedYDocFromDesignState } from './yjsSnapshot.js';

describe('yjs JSON snapshot', () => {
  it('merges separate camera poses, applies scene order and removes a deleted view', () => {
    const doc = new Y.Doc();
    const poses = doc.getMap(CAMERA_BOOKMARK_MAP);
    const order = doc.getMap(CAMERA_ORDER_MAP);
    const a = { id: 'cam-a', name: 'Island', target: [0, 0, 0], position: [1, 2, 3], fov: 45, viewMode: 'perspective' };
    const b = { ...a, id: 'cam-b', name: 'Entry', position: [6, 2, 1] };
    poses.set(b.id, b); order.set(b.id, 0); order.set(a.id, 1);
    const merged = mergeCollabMapsIntoState({ cameraBookmarks: [a] }, doc)!.next;
    expect(merged.cameraBookmarks).toEqual([b, a]);
    poses.set(b.id, null);
    const cleared = mergeCollabMapsIntoState(merged, doc)!.next;
    expect(cleared.cameraBookmarks).toEqual([a]);
    expect(mergeCollabMapsIntoState(cleared, doc)?.changed).toBe(false);
  });
  it('persists only addressed sheet changes, including a withdrawal, without any room update', () => {
    const a: ProjectSheet = { projectId: 731, materialId: 401, catalogueName: 'Ash 8', finish: 'Ash', core: 'BWR',
      thick: 8, width: 1220, length: 2440, hasGrain: true };
    const b = { ...a, materialId: 402, thick: 18 };
    const doc = new Y.Doc();
    const stock = doc.getMap(STOCK_SELECTION_MAP);
    stock.set(sheetScheduleKey(b.finish, b.core, b.thick), b);
    stock.set('wrong key', a);
    const merged = mergeCollabMapsIntoState({ rooms: [], stockSelections: [a] }, doc)!.next;
    expect(merged.stockSelections).toEqual(expect.arrayContaining([a, b]));
    expect(merged.stockSelections).toHaveLength(2);
    stock.set(sheetScheduleKey(a.finish, a.core, a.thick), null);
    const cleared = mergeCollabMapsIntoState(merged, doc)!.next;
    expect(cleared.stockSelections).toEqual([b]);
    expect(mergeCollabMapsIntoState(cleared, doc)?.changed).toBe(false);
  });
  it('persists edits on different floors without adding either room to the other floor', () => {
    const doc = new Y.Doc();
    const kitchen = { id: 'k', modules: [{ id: 'base', width: 600 }] };
    const bedroom = { id: 'b', modules: [{ id: 'robe', width: 800 }] };
    const state = { activeFloorId: 'ground', rooms: [kitchen], floors: [
      { id: 'ground', rooms: [kitchen] }, { id: 'upper', rooms: [bedroom] },
    ] };
    seedYDocFromDesignState(doc, JSON.stringify(state));
    doc.getMap('module-fields/["b","robe"]').set('width', [850]);
    doc.getMap('module-fields/["k","base"]').set('width', [650]);
    const updatedKitchen = { id: 'k', modules: [{ id: 'base', width: 650 }] };
    const updatedBedroom = { id: 'b', modules: [{ id: 'robe', width: 850 }] };
    const next = mergeCollabMapsIntoState(state, doc)?.next;
    expect(next).toEqual({ ...state, rooms: [updatedKitchen], floors: [
      { id: 'ground', rooms: [updatedKitchen] }, { id: 'upper', rooms: [updatedBedroom] },
    ] });
    expect(mergeCollabMapsIntoState(next, doc)?.changed).toBe(false);
  });
  it('removes a retired room from every saved copy including an otherwise empty room map', () => {
    const doc = new Y.Doc();
    const retired = { id: 'option' }, kept = { id: 'kitchen' };
    const floor = { id: 'ground', rooms: [retired, kept] };
    doc.getMap('deleted-rooms').set('option', true);
    const result = mergeCollabMapsIntoState({
      rooms: [retired, kept], floors: [floor], buildings: [{ id: 'house', floors: [floor] }],
    }, doc);
    const expectedFloor = { ...floor, rooms: [kept] };
    expect(result).toEqual({ changed: true, next: {
      rooms: [kept], floors: [expectedFloor], buildings: [{ id: 'house', floors: [expectedFloor] }],
    } });
    expect(mergeCollabMapsIntoState(result!.next, doc)?.changed).toBe(false);
  });

  it('persists cabinet edits and removals over a legacy room baseline', () => {
    const doc = new Y.Doc();
    const room = { id: 'k', modules: [{ id: 'pantry', width: 600 }, { id: 'old' }] };
    seedYDocFromDesignState(doc, JSON.stringify({ rooms: [room] }));
    const changes = doc.getMap('room-modules/k');
    changes.set('pantry', { id: 'pantry', width: 650 });
    changes.set('old', null);
    changes.set('sink', { id: 'sink', width: 800 });
    doc.getMap('module-fields/["k","pantry"]').set('height', [2100]);
    const merged = mergeCollabMapsIntoState({ rooms: [room] }, doc);
    expect(merged?.next.rooms).toEqual([{ id: 'k', modules: [
      { id: 'pantry', width: 650, height: 2100 }, { id: 'sink', width: 800 },
    ] }]);
  });

  it('merges a renamed room into DesignState and leaves other rooms', () => {
    const doc = new Y.Doc();
    doc.getMap<string>('rooms').set('r1', JSON.stringify({ id: 'r1', name: 'Renamed', walls: [] }));
    const merged = mergeCollabMapsIntoState(
      { designName: 'D', rooms: [{ id: 'r1', name: 'Old', walls: [{ id: 'w' }] }, { id: 'r2', name: 'Keep' }] },
      doc
    );
    expect(merged?.changed).toBe(true);
    expect(merged?.next.rooms).toEqual([
      { id: 'r1', name: 'Renamed', walls: [] },
      { id: 'r2', name: 'Keep' },
    ]);
    expect(merged?.next.designName).toBe('D');
  });

  it('keeps nested floor rooms when the collab payload omits them', () => {
    const doc = new Y.Doc();
    doc.getMap<string>('floors').set('f1', JSON.stringify({ id: 'f1', name: 'Level 2', elevation: 3000, height: 2700 }));
    const merged = mergeCollabMapsIntoState(
      { rooms: [], floors: [{ id: 'f1', name: 'Level 1', elevation: 0, height: 2700, rooms: [{ id: 'r1' }] }] },
      doc
    );
    expect(merged?.next.floors).toEqual([
      { id: 'f1', name: 'Level 2', elevation: 3000, height: 2700, rooms: [{ id: 'r1' }] },
    ]);
  });

  it('does not report a change when the maps match the saved state', () => {
    const doc = new Y.Doc();
    const room = { id: 'r1', name: 'Same' };
    doc.getMap<string>('rooms').set('r1', JSON.stringify(room));
    const merged = mergeCollabMapsIntoState({ rooms: [room] }, doc);
    expect(merged?.changed).toBe(false);
  });

  it('seeds an empty doc from JSON and does not touch a yjs: blob', () => {
    const doc = new Y.Doc();
    seedYDocFromDesignState(
      doc,
      JSON.stringify({
        rooms: [{ id: 'r1', name: 'Room' }],
        floors: [{ id: 'f1', name: 'G', elevation: 0, height: 2700, rooms: [{ id: 'r1' }] }],
        buildings: [{ id: 'b1', name: 'Block', floors: [{ id: 'f1' }] }],
      })
    );
    expect(doc.getMap('rooms').get('r1')).toContain('Room');
    const floor = JSON.parse(String(doc.getMap('floors').get('f1'))) as { rooms?: unknown };
    expect(floor.rooms).toBeUndefined();
    const building = JSON.parse(String(doc.getMap('buildings').get('b1'))) as { floors?: unknown };
    expect(building.floors).toBeUndefined();

    const binary = new Y.Doc();
    seedYDocFromDesignState(binary, 'yjs:aaaa');
    expect(binary.getMap('rooms').size).toBe(0);
  });
});
