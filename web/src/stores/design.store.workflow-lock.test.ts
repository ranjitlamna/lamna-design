import { beforeEach, describe, expect, it } from 'vitest';
import { temporalStore, useDesignStore } from './design.store';

const room = {
  id: 'r1',
  name: 'Kitchen',
  walls: [{ id: 'w1', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, thickness: 100, height: 2700 }],
  modules: [],
};

describe('design.store workflow lock', () => {
  beforeEach(() => {
    useDesignStore.getState().setWorkflowLocked(false);
    useDesignStore.getState().setState({ designName: 'lock', rooms: [] }, { resetHistory: true });
  });

  it('freezes content edits and undo, and still allows selection and server hydrate', () => {
    useDesignStore.getState().addRoom(room);
    expect(useDesignStore.getState().state.rooms).toHaveLength(1);

    useDesignStore.getState().setWorkflowLocked(true);
    useDesignStore.getState().addRoom({ ...room, id: 'r2', name: 'Bath' });
    expect(useDesignStore.getState().state.rooms.map((r) => r.id)).toEqual(['r1']);

    useDesignStore.getState().selectRoom('r1');
    expect(useDesignStore.getState().selectedRoomId).toBe('r1');

    useDesignStore.setState((s) => {
      const hit = s.state.rooms[0];
      if (!hit) return;
      hit.name = 'Moved';
      s.revision += 1;
    });
    expect(useDesignStore.getState().state.rooms[0]?.name).toBe('Kitchen');

    temporalStore.getState().undo();
    expect(useDesignStore.getState().state.rooms).toHaveLength(1);

    useDesignStore.getState().hydrateFromServer(
      { designName: 'from-server', rooms: [{ ...room, id: 'server' }] },
      4
    );
    expect(useDesignStore.getState().state.rooms.map((r) => r.id)).toEqual(['r1']);
    expect(useDesignStore.getState().pendingServerRevision).toBe(4);
    useDesignStore.getState().applyPendingServerState();
    expect(useDesignStore.getState().serverRevision).toBe(4);
    expect(useDesignStore.getState().state.rooms.map((r) => r.id)).toEqual(['server']);
    expect(useDesignStore.getState().workflowLocked).toBe(true);

    useDesignStore.getState().setWorkflowLocked(false);
    useDesignStore.getState().addRoom({ ...room, id: 'r3', name: 'Study' });
    expect(useDesignStore.getState().state.rooms.map((r) => r.id)).toEqual(['server', 'r3']);
  });
});
