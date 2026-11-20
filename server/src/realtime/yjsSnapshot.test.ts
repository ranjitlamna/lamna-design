import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { mergeCollabMapsIntoState, seedYDocFromDesignState } from './yjsSnapshot.js';

describe('yjs JSON snapshot', () => {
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
