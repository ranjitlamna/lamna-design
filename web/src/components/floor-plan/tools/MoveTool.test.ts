import { describe, expect, it, beforeEach } from 'vitest';
import { temporalStore, useDesignStore, type DesignStore } from '../../../stores/design.store';
import { useWorkspaceStore } from '../../../stores/workspace.store';
import type { ToolContext } from './types';
import { snap as snapEngine } from '@lamna/parametric';
import {
  commitMoveDistanceMm,
  moveDeltaForDistanceMm,
  moveTool,
  resetMoveTool,
  setMoveToolAxis,
} from './MoveTool';
import {
  applyRotateDegrees,
  resetRotateTool,
  rotateTool,
  rotatePointAround,
  snapRotateAngle,
} from './RotateTool';

const toolCtx = {
  roomId: 'room-1',
  snapDetail: (p: { x: number; y: number }) => ({ point: p, kind: 'free' }),
  setHud: () => {},
} as unknown as ToolContext;

function seedTwoModules() {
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
              x: 100,
              y: 200,
              width: 600,
              depth: 560,
              height: 720,
              orientation: 0,
            },
            {
              id: 'm2',
              type: 'base',
              x: 400,
              y: 200,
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
}

describe('MoveTool', () => {
  beforeEach(() => {
    resetMoveTool();
    resetRotateTool();
    temporalStore.getState().clear();
    seedTwoModules();
    useWorkspaceStore.setState({
      activeTool: 'move',
      selection: { kind: 'none', id: '' },
      selectionMulti: [
        { kind: 'module', id: 'm1', parentId: 'room-1' },
        { kind: 'module', id: 'm2', parentId: 'room-1' },
      ],
    });
  });

  it('undo restores pre-move positions after commit', () => {
    moveTool.onPointerDown!({ x: 100, y: 200 }, toolCtx);
    moveTool.onPointerMove!({ x: 100, y: 450 }, toolCtx);
    moveTool.onPointerDown!({ x: 100, y: 450 }, toolCtx);
    let m1 = useDesignStore.getState().state.rooms[0].modules.find((m) => m.id === 'm1')!;
    expect(m1.y).toBe(450);
    temporalStore.getState().undo();
    m1 = useDesignStore.getState().state.rooms[0].modules.find((m) => m.id === 'm1')!;
    expect(m1.y).toBe(200);
  });

  it('keeps relative offsets for multi-select rigid translate', () => {
    moveTool.onPointerDown!({ x: 100, y: 200 }, toolCtx);
    moveTool.onPointerMove!({ x: 100, y: 250 }, toolCtx);
    moveTool.onPointerDown!({ x: 100, y: 250 }, toolCtx);
    const room = useDesignStore.getState().state.rooms[0];
    const m1 = room.modules.find((m) => m.id === 'm1')!;
    const m2 = room.modules.find((m) => m.id === 'm2')!;
    expect(m1.y).toBe(250);
    expect(m2.y).toBe(250);
    expect(m2.x - m1.x).toBe(300);
  });

  it('axis lock: right-arrow lock moves only on X', () => {
    moveTool.onPointerDown!({ x: 0, y: 0 }, toolCtx);
    setMoveToolAxis('x');
    moveTool.onPointerMove!({ x: 80, y: 120 }, toolCtx);
    const d = moveDeltaForDistanceMm(250);
    expect(d).toEqual({ dx: 250, dy: 0 });
  });

  it('VCB commitMoveDistanceMm displaces exactly typed distance', () => {
    useWorkspaceStore.setState({
      selectionMulti: [{ kind: 'module', id: 'm1', parentId: 'room-1' }],
    });
    moveTool.onPointerDown!({ x: 0, y: 0 }, toolCtx);
    moveTool.onPointerMove!({ x: 100, y: 0 }, toolCtx);
    expect(commitMoveDistanceMm('room-1', 250)).toBe(true);
    const m1 = useDesignStore.getState().state.rooms[0].modules.find((m) => m.id === 'm1')!;
    expect(m1.x).toBe(350);
    expect(m1.y).toBe(200);
  });

  it('commits endpoint snap from snap engine during move', () => {
    useDesignStore.setState({
      state: {
        designName: 'Test',
        rooms: [
          {
            id: 'room-1',
            name: 'Room',
            walls: [{ id: 'w1', start: { x: 0, y: 0 }, end: { x: 3000, y: 0 }, height: 2700, thickness: 100 }],
            modules: [
              {
                id: 'm1',
                type: 'base',
                x: 100,
                y: 200,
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
      selectionMulti: [{ kind: 'module', id: 'm1', parentId: 'room-1' }],
    });
    const snapCtx = {
      ...toolCtx,
      snapDetail: (p: { x: number; y: number }, extra?: { from?: { x: number; y: number } }) => {
        const room = useDesignStore.getState().state.rooms[0];
        return snapEngine(p, { walls: room.walls, modules: room.modules }, {
          gridMm: 50,
          pullPx: 12,
          scale: 1,
          from: extra?.from,
        });
      },
    } as unknown as ToolContext;
    moveTool.onPointerDown!({ x: 100, y: 200 }, snapCtx);
    moveTool.onPointerMove!({ x: 2990, y: 40 }, snapCtx);
    moveTool.onPointerDown!({ x: 2990, y: 40 }, snapCtx);
    const m1 = useDesignStore.getState().state.rooms[0].modules.find((m) => m.id === 'm1')!;
    expect(m1.y).toBe(0);
  });

  it('translates a selected wall rigidly', () => {
    useDesignStore.setState({
      state: {
        designName: 'Test',
        rooms: [
          {
            id: 'room-1',
            name: 'Room',
            walls: [{ id: 'w1', start: { x: 0, y: 0 }, end: { x: 1000, y: 0 }, height: 2700, thickness: 100 }],
            modules: [],
          },
        ],
      },
      selectedRoomId: 'room-1',
      revision: 0,
      lastSavedRevision: 0,
    } as unknown as DesignStore);
    useWorkspaceStore.setState({
      selectionMulti: [{ kind: 'wall', id: 'w1', parentId: 'room-1' }],
    });
    moveTool.onPointerDown!({ x: 0, y: 0 }, toolCtx);
    moveTool.onPointerMove!({ x: 0, y: 500 }, toolCtx);
    moveTool.onPointerDown!({ x: 0, y: 500 }, toolCtx);
    const w = useDesignStore.getState().state.rooms[0].walls[0];
    expect(w.start.y).toBe(500);
    expect(w.end.y).toBe(500);
  });

  it('resetMoveTool restores pre-drag positions (Esc cancel path)', () => {
    useWorkspaceStore.setState({
      selectionMulti: [{ kind: 'module', id: 'm1', parentId: 'room-1' }],
    });
    moveTool.onPointerDown!({ x: 0, y: 0 }, toolCtx);
    moveTool.onPointerMove!({ x: 0, y: 500 }, toolCtx);
    resetMoveTool();
    const m1 = useDesignStore.getState().state.rooms[0].modules.find((m) => m.id === 'm1')!;
    expect(m1.x).toBe(100);
    expect(m1.y).toBe(200);
  });

  it('slides a door along its host wall with end clamping', () => {
    useDesignStore.setState({
      state: {
        designName: 'Test',
        rooms: [
          {
            id: 'room-1',
            name: 'Room',
            walls: [{ id: 'w1', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, height: 2700, thickness: 100 }],
            doors: [
              {
                id: 'd1',
                wallId: 'w1',
                position: 1000,
                width: 900,
                height: 2100,
              },
            ],
            modules: [],
          },
        ],
      },
      selectedRoomId: 'room-1',
      revision: 0,
      lastSavedRevision: 0,
    } as unknown as DesignStore);
    useWorkspaceStore.setState({
      selectionMulti: [{ kind: 'door', id: 'd1', parentId: 'room-1' }],
    });
    moveTool.onPointerDown!({ x: 1450, y: 0 }, toolCtx);
    moveTool.onPointerMove!({ x: 3800, y: 400 }, toolCtx);
    moveTool.onPointerDown!({ x: 3800, y: 400 }, toolCtx);
    const door = useDesignStore.getState().state.rooms[0].doors![0];
    expect(door.position).toBe(3100);
  });

  it('undo restores door position after wall-slide commit', () => {
    useDesignStore.setState({
      state: {
        designName: 'Test',
        rooms: [
          {
            id: 'room-1',
            name: 'Room',
            walls: [{ id: 'w1', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, height: 2700, thickness: 100 }],
            doors: [
              {
                id: 'd1',
                wallId: 'w1',
                position: 500,
                width: 900,
                height: 2100,
              },
            ],
            modules: [],
          },
        ],
      },
      selectedRoomId: 'room-1',
      revision: 0,
      lastSavedRevision: 0,
    } as unknown as DesignStore);
    useWorkspaceStore.setState({
      selectionMulti: [{ kind: 'door', id: 'd1', parentId: 'room-1' }],
    });
    moveTool.onPointerDown!({ x: 950, y: 0 }, toolCtx);
    moveTool.onPointerMove!({ x: 1950, y: 0 }, toolCtx);
    moveTool.onPointerDown!({ x: 1950, y: 0 }, toolCtx);
    expect(useDesignStore.getState().state.rooms[0].doors![0].position).toBe(1500);
    temporalStore.getState().undo();
    expect(useDesignStore.getState().state.rooms[0].doors![0].position).toBe(500);
  });

  it('slides a window along its host wall', () => {
    useDesignStore.setState({
      state: {
        designName: 'Test',
        rooms: [
          {
            id: 'room-1',
            name: 'Room',
            walls: [{ id: 'w1', start: { x: 0, y: 0 }, end: { x: 3000, y: 0 }, height: 2700, thickness: 100 }],
            windows: [
              {
                id: 'win1',
                wallId: 'w1',
                position: 400,
                width: 1200,
                height: 1200,
              },
            ],
            modules: [],
          },
        ],
      },
      selectedRoomId: 'room-1',
      revision: 0,
      lastSavedRevision: 0,
    } as unknown as DesignStore);
    useWorkspaceStore.setState({
      selectionMulti: [{ kind: 'window', id: 'win1', parentId: 'room-1' }],
    });
    moveTool.onPointerDown!({ x: 1000, y: 0 }, toolCtx);
    moveTool.onPointerMove!({ x: 1600, y: 0 }, toolCtx);
    moveTool.onPointerDown!({ x: 1600, y: 0 }, toolCtx);
    expect(useDesignStore.getState().state.rooms[0].windows![0].position).toBe(1000);
  });
});

describe('RotateTool', () => {
  beforeEach(() => {
    resetMoveTool();
    resetRotateTool();
    temporalStore.getState().clear();
    seedTwoModules();
    useWorkspaceStore.setState({
      activeTool: 'rotate',
      selection: { kind: 'module', id: 'm1', parentId: 'room-1' },
      selectionMulti: [],
    });
  });

  it('snaps sweep delta to 90° increments', () => {
    expect(snapRotateAngle(88)).toBe(90);
    expect(snapRotateAngle(92)).toBe(90);
  });

  it('applyRotateDegrees commits typed angle delta', () => {
    rotateTool.onPointerDown!({ x: 0, y: 0 }, toolCtx);
    rotateTool.onPointerDown!({ x: 100, y: 0 }, toolCtx);
    expect(applyRotateDegrees(45)).toBe(true);
    const m1 = useDesignStore.getState().state.rooms[0].modules.find((m) => m.id === 'm1')!;
    expect(m1.orientation).toBe(45);
  });

  it('undo restores pre-rotate orientation after commit', () => {
    rotateTool.onPointerDown!({ x: 0, y: 0 }, toolCtx);
    rotateTool.onPointerDown!({ x: 100, y: 0 }, toolCtx);
    rotateTool.onPointerMove!({ x: 100, y: 100 }, toolCtx);
    rotateTool.onPointerDown!({ x: 100, y: 100 }, toolCtx);
    let m1 = useDesignStore.getState().state.rooms[0].modules.find((m) => m.id === 'm1')!;
    expect(m1.orientation).not.toBe(0);
    temporalStore.getState().undo();
    m1 = useDesignStore.getState().state.rooms[0].modules.find((m) => m.id === 'm1')!;
    expect(m1.orientation).toBe(0);
  });

  it('multi-select rigid rotation preserves relative offsets', () => {
    useWorkspaceStore.setState({
      selection: { kind: 'none', id: '' },
      selectionMulti: [
        { kind: 'module', id: 'm1', parentId: 'room-1' },
        { kind: 'module', id: 'm2', parentId: 'room-1' },
      ],
    });
    const pivot = { x: 250, y: 200 };
    rotateTool.onPointerDown!(pivot, toolCtx);
    rotateTool.onPointerDown!({ x: pivot.x + 100, y: pivot.y }, toolCtx);
    rotateTool.onPointerMove!({ x: pivot.x, y: pivot.y + 100 }, toolCtx);
    rotateTool.onPointerDown!({ x: pivot.x, y: pivot.y + 100 }, toolCtx);
    const room = useDesignStore.getState().state.rooms[0];
    const m1 = room.modules.find((m) => m.id === 'm1')!;
    const m2 = room.modules.find((m) => m.id === 'm2')!;
    const expectedM1 = rotatePointAround({ x: 100, y: 200 }, pivot, 90);
    const expectedM2 = rotatePointAround({ x: 400, y: 200 }, pivot, 90);
    expect(m1.x).toBe(Math.round(expectedM1.x));
    expect(m1.y).toBe(Math.round(expectedM1.y));
    expect(m2.x).toBe(Math.round(expectedM2.x));
    expect(m2.y).toBe(Math.round(expectedM2.y));
    expect(Math.hypot(m2.x - m1.x, m2.y - m1.y)).toBe(300);
  });
});
