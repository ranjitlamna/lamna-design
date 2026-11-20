import { describe, expect, it, beforeEach } from 'vitest';
import { wallLength } from '@lamna/parametric';
import { useDesignStore, type DesignStore } from '../../../stores/design.store';
import {
  arcWallTool,
  commitArcWallRadiusMm,
  resetArcWallTool,
} from './ArcWallTool';
import type { ToolContext } from './types';

const toolCtx = {
  roomId: 'room-1',
  snapDetail: (p: { x: number; y: number }) => ({ point: p, kind: 'free' }),
  setHud: () => {},
} as unknown as ToolContext;

describe('ArcWallTool (D5)', () => {
  beforeEach(() => {
    resetArcWallTool();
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

  it('three clicks commit an arc wall through the apex', () => {
    arcWallTool.onPointerDown!({ x: 0, y: 0 }, toolCtx);
    arcWallTool.onPointerDown!({ x: 2000, y: 0 }, toolCtx);
    arcWallTool.onPointerDown!({ x: 1000, y: 400 }, toolCtx);
    const walls = useDesignStore.getState().state.rooms[0]!.walls;
    expect(walls).toHaveLength(1);
    expect(walls[0]!.shape).toBe('arc');
    expect(walls[0]!.arc?.bulge).toBeCloseTo(400, 0);
    expect(wallLength(walls[0]!)).toBeGreaterThan(2000);
  });

  it('VCB radius after chord commits minor-arc bulge', () => {
    arcWallTool.onPointerDown!({ x: 0, y: 0 }, toolCtx);
    arcWallTool.onPointerDown!({ x: 2000, y: 0 }, toolCtx);
    arcWallTool.onPointerMove!({ x: 1000, y: 200 }, toolCtx);
    expect(commitArcWallRadiusMm('room-1', 1450)).toBe(true);
    const walls = useDesignStore.getState().state.rooms[0]!.walls;
    expect(walls).toHaveLength(1);
    expect(walls[0]!.arc?.bulge).toBeCloseTo(400, 0);
  });
});
