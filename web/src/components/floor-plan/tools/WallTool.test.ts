import { describe, expect, it, beforeEach } from 'vitest';
import { useDesignStore, type DesignStore } from '../../../stores/design.store';
import { commitWallLengthMm, resetWallTool, wallTool } from './WallTool';
import type { ToolContext } from './types';

const toolCtx = {
  roomId: 'room-1',
  snapDetail: (p: { x: number; y: number }) => ({ point: p, kind: 'free' }),
  setHud: () => {},
} as unknown as ToolContext;

describe('WallTool VCB', () => {
  beforeEach(() => {
    resetWallTool();
    useDesignStore.setState({
      state: {
        designName: 'Test',
        rooms: [{ id: 'room-1', name: 'Room', walls: [], modules: [] }],
      },
      selectedRoomId: 'room-1',
      revision: 0,
      lastSavedRevision: 0,
    } as unknown as DesignStore);
  });

  it('commitWallLengthMm creates wall at exact typed length', () => {
    wallTool.onPointerDown!({ x: 0, y: 0 }, toolCtx);
    wallTool.onPointerMove!({ x: 1000, y: 0 }, toolCtx);
    expect(commitWallLengthMm('room-1', 3000)).toBe(true);
    const walls = useDesignStore.getState().state.rooms[0].walls;
    expect(walls).toHaveLength(1);
    const len = Math.hypot(
      walls[0].end.x - walls[0].start.x,
      walls[0].end.y - walls[0].start.y
    );
    expect(Math.round(len)).toBe(3000);
  });
});
