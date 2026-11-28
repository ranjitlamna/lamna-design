import { beforeEach, describe, expect, it } from 'vitest';
import { measuredApartment, wallLength, wallPointAtDistance } from '@lamna/parametric';
import { useDesignStore } from './design.store';

describe('measured apartment in the design store', () => {
  beforeEach(() => {
    useDesignStore.getState().setState(measuredApartment(), { resetHistory: true });
  });

  it('offsets, splits, undoes, redoes, moves the window, and drops it with the wall', () => {
    const store = useDesignStore.getState();
    expect(store.translateWall('kitchen', 'north', 0, -100)).toBe(true);
    const north = useDesignStore.getState().state.rooms[0]!.walls.find(wall => wall.id === 'north')!;
    expect(wallLength(north)).toBeCloseTo(4000, 4);
    expect(north.start.y).toBeCloseTo(3500, 4);
    expect(useDesignStore.getState().state.rooms[0]!.columns?.[0]?.x).toBe(2800);

    store.splitWall('kitchen', 'south', 2500);
    expect(useDesignStore.getState().state.rooms[0]!.walls.length).toBe(5);
    useDesignStore.temporal.getState().undo();
    expect(useDesignStore.getState().state.rooms[0]!.walls.length).toBe(4);
    useDesignStore.temporal.getState().redo();
    expect(useDesignStore.getState().state.rooms[0]!.walls.length).toBe(5);

    useDesignStore.getState().updateWindow('kitchen', 'win-north', { position: 900 });
    const reopened = JSON.parse(JSON.stringify(useDesignStore.getState().state));
    useDesignStore.getState().setState(reopened, { resetHistory: false });
    const room = useDesignStore.getState().state.rooms[0]!;
    const host = room.walls.find(item => item.id === 'north')!;
    const opening = room.windows!.find(item => item.id === 'win-north')!;
    expect(opening.position).toBe(900);
    const moved = wallPointAtDistance(host, opening.position);
    const previous = wallPointAtDistance(host, 400);
    expect(Math.hypot(moved.x - previous.x, moved.y - previous.y)).toBeCloseTo(500, 3);

    useDesignStore.getState().removeWall('kitchen', 'north');
    expect(useDesignStore.getState().state.rooms[0]!.windows ?? []).toEqual([]);
    useDesignStore.temporal.getState().undo();
    expect(useDesignStore.getState().state.rooms[0]!.windows?.some(item => item.id === 'win-north')).toBe(true);
    expect(useDesignStore.getState().state.floors?.map(floor => floor.id)).toEqual(['f1', 'f2']);
  });
});
