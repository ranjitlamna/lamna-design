import { describe, expect, it, beforeEach } from 'vitest';
import { useDesignStore, type DesignStore } from '../stores/design.store';
import { useWorkspaceStore } from '../stores/workspace.store';
import { applyVcbEnter } from './useKeyboardShortcuts';
import { resetWallTool, wallTool } from '../components/floor-plan/tools/WallTool';
import { resetArcWallTool, arcWallTool } from '../components/floor-plan/tools/ArcWallTool';
import { resetMoveTool, moveTool } from '../components/floor-plan/tools/MoveTool';
import { resetRotateTool, rotateTool, applyRotateDegrees } from '../components/floor-plan/tools/RotateTool';
import type { ToolContext } from '../components/floor-plan/tools/types';

const toolCtx = {
  roomId: 'room-1',
  snapDetail: (p: { x: number; y: number }) => ({ point: p, kind: 'free' }),
  setHud: () => {},
} as unknown as ToolContext;

describe('applyVcbEnter (VCB commit path used by MeasurementHUD input)', () => {
  beforeEach(() => {
    resetWallTool();
    resetArcWallTool();
    resetMoveTool();
    resetRotateTool();
    useDesignStore.setState({
      state: {
        designName: 'Test',
        rooms: [{ id: 'room-1', name: 'Room', walls: [], modules: [] }],
      },
      selectedRoomId: 'room-1',
      revision: 0,
      lastSavedRevision: 0,
    } as unknown as DesignStore);
    useWorkspaceStore.setState({ activeTool: 'wall', vcbDraft: '' });
  });

  it('commits in-flight wall at typed length and clears the draft', () => {
    wallTool.onPointerDown!({ x: 0, y: 0 }, toolCtx);
    wallTool.onPointerMove!({ x: 500, y: 0 }, toolCtx);
    useWorkspaceStore.getState().setVcbDraft('3000');
    applyVcbEnter();
    const walls = useDesignStore.getState().state.rooms[0].walls;
    expect(walls).toHaveLength(1);
    const len = Math.hypot(walls[0].end.x - walls[0].start.x, walls[0].end.y - walls[0].start.y);
    expect(Math.round(len)).toBe(3000);
    expect(useWorkspaceStore.getState().vcbDraft).toBe('');
  });

  it('commits arc-wall VCB radius after chord (D5)', () => {
    useWorkspaceStore.setState({ activeTool: 'arc-wall', vcbDraft: '' });
    arcWallTool.onPointerDown!({ x: 0, y: 0 }, toolCtx);
    arcWallTool.onPointerDown!({ x: 2000, y: 0 }, toolCtx);
    arcWallTool.onPointerMove!({ x: 1000, y: 200 }, toolCtx);
    useWorkspaceStore.getState().setVcbDraft('1450');
    applyVcbEnter();
    const walls = useDesignStore.getState().state.rooms[0]!.walls;
    expect(walls).toHaveLength(1);
    expect(walls[0]!.shape).toBe('arc');
    expect(walls[0]!.arc?.bulge).toBeCloseTo(400, 0);
    expect(useWorkspaceStore.getState().vcbDraft).toBe('');
  });

  it('is a safe no-op with no in-flight action', () => {
    useWorkspaceStore.getState().setVcbDraft('250');
    expect(() => applyVcbEnter()).not.toThrow();
    expect(useDesignStore.getState().state.rooms[0].walls).toHaveLength(0);
    // Draft retained — nothing consumed it.
    expect(useWorkspaceStore.getState().vcbDraft).toBe('250');
  });

  it('ignores invalid input', () => {
    wallTool.onPointerDown!({ x: 0, y: 0 }, toolCtx);
    useWorkspaceStore.getState().setVcbDraft('abc');
    applyVcbEnter();
    expect(useDesignStore.getState().state.rooms[0].walls).toHaveLength(0);
  });

  it('commits move at typed mm via VCB', () => {
    useDesignStore.setState({
      state: {
        designName: 'Test',
        rooms: [
          {
            id: 'room-1',
            name: 'Room',
            walls: [],
            modules: [
              {
                id: 'm1',
                type: 'base',
                x: 0,
                y: 0,
                width: 600,
                depth: 560,
                height: 720,
                orientation: 0,
              },
            ],
          },
        ],
      },
      selectedRoomId: 'room-1',
      revision: 0,
      lastSavedRevision: 0,
    } as unknown as DesignStore);
    useWorkspaceStore.setState({
      activeTool: 'move',
      vcbDraft: '',
      selectionMulti: [{ kind: 'module', id: 'm1', parentId: 'room-1' }],
    });
    moveTool.onPointerDown!({ x: 0, y: 0 }, toolCtx);
    moveTool.onPointerMove!({ x: 100, y: 0 }, toolCtx);
    useWorkspaceStore.getState().setVcbDraft('250');
    applyVcbEnter();
    const m1 = useDesignStore.getState().state.rooms[0].modules[0];
    expect(m1.x).toBe(250);
    expect(useWorkspaceStore.getState().vcbDraft).toBe('');
  });

  it('commits rotate at typed degrees via VCB', () => {
    useDesignStore.setState({
      state: {
        designName: 'Test',
        rooms: [
          {
            id: 'room-1',
            name: 'Room',
            walls: [],
            modules: [
              {
                id: 'm1',
                type: 'base',
                x: 0,
                y: 0,
                width: 600,
                depth: 560,
                height: 720,
                orientation: 0,
              },
            ],
          },
        ],
      },
      selectedRoomId: 'room-1',
      revision: 0,
      lastSavedRevision: 0,
    } as unknown as DesignStore);
    useWorkspaceStore.setState({
      activeTool: 'rotate',
      vcbDraft: '',
      selection: { kind: 'module', id: 'm1', parentId: 'room-1' },
    });
    rotateTool.onPointerDown!({ x: 0, y: 0 }, toolCtx);
    rotateTool.onPointerDown!({ x: 100, y: 0 }, toolCtx);
    useWorkspaceStore.getState().setVcbDraft('45');
    applyVcbEnter();
    expect(useDesignStore.getState().state.rooms[0].modules[0].orientation).toBe(45);
    expect(useWorkspaceStore.getState().vcbDraft).toBe('');
  });
});
