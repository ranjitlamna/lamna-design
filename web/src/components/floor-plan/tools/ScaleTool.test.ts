import { describe, expect, it, beforeEach, vi } from 'vitest';

import { toast } from 'sonner';

import { useDesignStore, type DesignStore } from '../../../stores/design.store';

import { useWorkspaceStore } from '../../../stores/workspace.store';

import type { ToolContext } from './types';

import { decorBBoxCorners, resetScaleTool, scaleTool } from './ScaleTool';



vi.mock('sonner', () => ({

  toast: { message: vi.fn() },

}));



const toolCtx = {

  roomId: 'room-1',

  setHud: () => {},

} as unknown as ToolContext;



describe('ScaleTool', () => {

  beforeEach(() => {

    vi.mocked(toast.message).mockClear();

    resetScaleTool();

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

            decor: [{ id: 'd1', x: 100, y: 100, scale: 1, catalogId: 'chair' }],

          },

        ],

      },

      selectedRoomId: 'room-1',

      revision: 0,

      lastSavedRevision: 0,

    } as unknown as DesignStore);

  });



  it('shows toast and makes no change for catalog modules', () => {

    useWorkspaceStore.setState({

      selection: { kind: 'module', id: 'm1', parentId: 'room-1' },

    });

    const revBefore = useDesignStore.getState().revision;

    scaleTool.onPointerDown!({ x: 0, y: 0 }, toolCtx);

    expect(toast.message).toHaveBeenCalled();

    expect(useDesignStore.getState().revision).toBe(revBefore);

  });



  it('two-click corner scale grows decor uniformly', () => {

    useWorkspaceStore.setState({

      selection: { kind: 'decor', id: 'd1', parentId: 'room-1' },

    });

    const corners = decorBBoxCorners({ x: 100, y: 100 }, 400);

    scaleTool.onPointerDown!(corners[2]!, toolCtx);

    scaleTool.onPointerDown!({ x: corners[2]!.x + 200, y: corners[2]!.y + 200 }, toolCtx);

    const decor = useDesignStore.getState().state.rooms[0].decor![0];

    expect(decor.scale).toBeGreaterThan(1);

  });



  it('resetScaleTool restores pre-drag scale on cancel', () => {

    useWorkspaceStore.setState({

      selection: { kind: 'decor', id: 'd1', parentId: 'room-1' },

    });

    const corners = decorBBoxCorners({ x: 100, y: 100 }, 400);

    scaleTool.onPointerDown!(corners[0]!, toolCtx);

    scaleTool.onPointerMove!({ x: corners[0]!.x + 300, y: corners[0]!.y + 300 }, toolCtx);

    resetScaleTool();

    expect(useDesignStore.getState().state.rooms[0].decor![0].scale).toBe(1);

  });

});


