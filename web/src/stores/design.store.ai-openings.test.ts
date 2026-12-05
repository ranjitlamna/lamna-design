import { beforeEach, describe, expect, it } from 'vitest';
import { useDesignStore } from './design.store';

describe('design.store applyAiOpenings (D2)', () => {
  beforeEach(() => {
    useDesignStore.getState().setState(
      {
        designName: 'openings',
        rooms: [
          {
            id: 'r1',
            name: 'Room',
            walls: [{ id: 'w1', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, thickness: 100, height: 2700 }],
            modules: [],
          },
        ],
      },
      { resetHistory: true }
    );
  });

  it('applies door and window patches in one undo step', () => {
    useDesignStore.getState().applyAiOpenings([
      {
        roomId: 'r1',
        door: { id: 'd1', wallId: 'w1', position: 400, width: 900, height: 2100 },
      },
      {
        roomId: 'r1',
        window: { id: 'win1', wallId: 'w1', position: 1600, width: 1200, height: 1200, sillHeight: 900 },
      },
    ]);
    const room = useDesignStore.getState().state.rooms[0]!;
    expect(room.doors).toHaveLength(1);
    expect(room.doors?.[0]?.leverFinish).toBe('brushed-steel');
    expect(room.windows).toHaveLength(1);
    expect(room.windows?.[0]?.sillHeight).toBe(900);
  });

  it('preserves an intentional handle choice on created doors', () => {
    const store = useDesignStore.getState();
    store.applyAiOpenings([{
      roomId: 'r1',
      door: { id: 'd1', wallId: 'w1', position: 400, width: 900, height: 2100, leverFinish: 'none' },
    }]);
    store.addDoor('r1', { id: 'd2', wallId: 'w1', position: 1600, width: 900, height: 2100 });
    expect(useDesignStore.getState().state.rooms[0]?.doors?.map(door => door.leverFinish))
      .toEqual(['none', 'brushed-steel']);
  });
});
