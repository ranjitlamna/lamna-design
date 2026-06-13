import { describe, expect, it, beforeEach } from 'vitest';
import { CameraBookmarkSchema, DesignStateSchema } from '@lamna/types';
import { useWorkspaceStore } from '../stores/workspace.store';
import { useDesignStore } from '../stores/design.store';
import { sanitizeToolForView } from '../lib/toolContext';

describe('sketchUp phase A — workspace', () => {
  beforeEach(() => {
    useWorkspaceStore.setState({
      activeTool: 'select',
      activeStage: 'design',
      viewMode: 'split',
      keymap: 'lamna',
      editorLayout: 'staged',
    });
  });

  it('setActiveStage preserves wall tool across stage round-trip', () => {
    useWorkspaceStore.getState().setTool('wall');
    useWorkspaceStore.getState().setActiveStage('customize');
    expect(useWorkspaceStore.getState().activeTool).toBe('wall');
    useWorkspaceStore.getState().setActiveStage('design');
    expect(useWorkspaceStore.getState().activeTool).toBe('wall');
  });

  it('setViewMode falls back massing to select on plan-only view', () => {
    useWorkspaceStore.getState().setTool('massing');
    useWorkspaceStore.getState().setViewMode('plan');
    expect(useWorkspaceStore.getState().activeTool).toBe('select');
  });

  it('setKeymap persists sketchup profile in store', () => {
    useWorkspaceStore.getState().setKeymap('sketchup');
    expect(useWorkspaceStore.getState().keymap).toBe('sketchup');
  });

  it('setEditorLayout notifies subscribers (regression: silent mutation)', () => {
    let notified = 0;
    const unsub = useWorkspaceStore.subscribe(() => {
      notified += 1;
    });
    useWorkspaceStore.getState().setEditorLayout('sketchup');
    unsub();
    expect(notified).toBe(1);
    expect(useWorkspaceStore.getState().editorLayout).toBe('sketchup');
  });

  it('setEditorLayout sketchup switches plan view to 3d', () => {
    useWorkspaceStore.setState({ viewMode: 'plan' });
    useWorkspaceStore.getState().setEditorLayout('sketchup');
    expect(useWorkspaceStore.getState().viewMode).toBe('3d');
    // Non-plan views are preserved.
    useWorkspaceStore.setState({ viewMode: 'split', editorLayout: 'staged' });
    useWorkspaceStore.getState().setEditorLayout('sketchup');
    expect(useWorkspaceStore.getState().viewMode).toBe('split');
  });

  it('tray collapse toggle round-trips', () => {
    const before = useWorkspaceStore.getState().trayCollapsed;
    useWorkspaceStore.getState().toggleTrayCollapsed();
    expect(useWorkspaceStore.getState().trayCollapsed).toBe(!before);
    useWorkspaceStore.getState().toggleTrayCollapsed();
    expect(useWorkspaceStore.getState().trayCollapsed).toBe(before);
  });

  it('sanitizeToolForView matches setViewMode fallback for 3d-only tools', () => {
    const tool = 'massing';
    useWorkspaceStore.getState().setTool(tool);
    useWorkspaceStore.getState().setViewMode('elevation');
    expect(useWorkspaceStore.getState().activeTool).toBe(
      sanitizeToolForView(tool, 'elevation')
    );
  });
});

describe('scene bookmark actions (rename / update / reorder)', () => {
  const seed = () => {
    useDesignStore.setState({
      state: {
        designName: 'Test',
        rooms: [{ id: 'r1', name: 'Room', walls: [], modules: [] }],
        cameraBookmarks: [
          { id: 'a', name: 'Scene 1', position: [0, 1, 2], target: [0, 0, 0], fov: 45, viewMode: 'perspective' },
          { id: 'b', name: 'Scene 2', position: [3, 1, 2], target: [0, 0, 0], fov: 45, viewMode: 'perspective' },
          { id: 'c', name: 'Scene 3', position: [6, 1, 2], target: [0, 0, 0], fov: 45, viewMode: 'perspective' },
        ],
      },
      revision: 0,
    } as unknown as Parameters<typeof useDesignStore.setState>[0]);
  };

  it('updateCameraBookmark renames in place', () => {
    seed();
    useDesignStore.getState().updateCameraBookmark('b', { name: 'Kitchen iso' });
    expect(useDesignStore.getState().state.cameraBookmarks?.[1]?.name).toBe('Kitchen iso');
  });

  it('moveCameraBookmark reorders and clamps at edges', () => {
    seed();
    useDesignStore.getState().moveCameraBookmark('c', -1);
    expect(useDesignStore.getState().state.cameraBookmarks?.map((b) => b.id)).toEqual(['a', 'c', 'b']);
    useDesignStore.getState().moveCameraBookmark('a', -1);
    expect(useDesignStore.getState().state.cameraBookmarks?.map((b) => b.id)).toEqual(['a', 'c', 'b']);
  });

  it('each scene action bumps revision exactly once', () => {
    seed();
    const r0 = useDesignStore.getState().revision;
    useDesignStore.getState().updateCameraBookmark('a', { name: 'X' });
    expect(useDesignStore.getState().revision).toBe(r0 + 1);
    useDesignStore.getState().moveCameraBookmark('a', 1);
    expect(useDesignStore.getState().revision).toBe(r0 + 2);
  });
});

describe('move/rotate/scale availability in 3D (gizmo tools)', () => {
  it('move and rotate survive a switch to pure 3D view', () => {
    expect(sanitizeToolForView('move', '3d')).toBe('move');
    expect(sanitizeToolForView('rotate', '3d')).toBe('rotate');
    expect(sanitizeToolForView('scale', '3d')).toBe('scale');
  });
});

describe('CameraBookmark schema backward compat', () => {
  it('parses legacy bookmark without new scene fields', () => {
    const legacy = {
      id: 'cam_1',
      name: 'View 1',
      position: [1, 2, 3],
      target: [0, 0, 0],
      fov: 45,
      viewMode: 'perspective',
    };
    expect(CameraBookmarkSchema.parse(legacy).editorViewMode).toBeUndefined();
  });

  it('parses design state with extended scene bookmarks', () => {
    const state = DesignStateSchema.parse({
      designName: 'Test',
      rooms: [{ id: 'r1', name: 'Room', walls: [], modules: [] }],
      cameraBookmarks: [
        {
          id: 'cam_1',
          name: 'Scene 1',
          position: [0, 5, 10],
          target: [0, 0, 0],
          fov: 50,
          viewMode: 'perspective',
          editorViewMode: '3d',
          layerVisibility: { layer_dims: false },
        },
      ],
    });
    expect(state.cameraBookmarks?.[0]?.layerVisibility?.layer_dims).toBe(false);
  });
});
