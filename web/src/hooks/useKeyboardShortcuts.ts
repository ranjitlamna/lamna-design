import { useEffect } from 'react';
import { toast } from 'sonner';
import { temporalStore, useDesignStore } from '../stores/design.store';
import {
  useWorkspaceStore,
  selectionKey,
  type PanelId,
  type Tool,
  type ViewMode,
  type Selection,
} from '../stores/workspace.store';
import type { Space } from '@lamna/types';
import {
  LAMNA_SHORTCUTS,
  SHORTCUTS,
  VIEW_KEYS,
  panelToggleForKey,
  shortcutsForProfile,
  toolKeysForProfile,
} from '../lib/keymaps';
import { commitMoveDistanceMm } from '../components/floor-plan/tools/MoveTool';
import { applyRotateDegrees } from '../components/floor-plan/tools/RotateTool';
import { setMoveToolAxis } from '../components/floor-plan/tools/MoveTool';
import { commitWallLengthMm } from '../components/floor-plan/tools/WallTool';
import { commitArcWallRadiusMm } from '../components/floor-plan/tools/ArcWallTool';
import { commitSplineVcbPoint } from '../components/floor-plan/tools/DraftTools';
import { runCsgBooleanFromSelection } from '../lib/csgSelection';

export type { ShortcutEntry } from '../lib/keymaps';
export { LAMNA_SHORTCUTS, SHORTCUTS, shortcutsForProfile };

function removeDesignItem(
  ds: ReturnType<typeof useDesignStore.getState>,
  item: Selection,
  roomId: string,
  room: Space
): void {
  const { kind, id } = item;
  switch (kind) {
    case 'module':
      if (room.modules.some((m) => m.id === id)) ds.removeModule(roomId, id);
      else if (room.sectionPlanes?.some((p) => p.id === id)) ds.removeSectionPlane(roomId, id);
      else if (room.lights?.some((l) => l.id === id)) ds.removeLight(roomId, id);
      break;
    case 'stair':
      if (room.stairs?.some((s) => s.id === id)) ds.removeStair(roomId, id);
      break;
    case 'wall':
      ds.removeWall(roomId, id);
      break;
    case 'door':
      ds.removeDoor(roomId, id);
      break;
    case 'window':
      ds.removeWindow(roomId, id);
      break;
    case 'column':
      ds.removeColumn(roomId, id);
      break;
    case 'beam':
      ds.removeBeam(roomId, id);
      break;
    case 'sweep-solid':
      ds.removeSweepSolid(roomId, id);
      break;
    case 'dimension':
      if (room.dimensions?.some((d) => d.id === id)) ds.removeDimension(roomId, id);
      else if (room.angularDims?.some((d) => d.id === id)) ds.removeAngularDim(roomId, id);
      else if (room.areaTags?.some((t) => t.id === id)) ds.removeAreaTag(roomId, id);
      break;
    case 'tiling':
      ds.removeFloorTiling(roomId, id);
      break;
    case 'filler':
      ds.removeFiller(roomId, id);
      break;
    case 'worktop':
      ds.removeWorktop(roomId, id);
      break;
    default:
      break;
  }
}

const DELETE_KIND_ORDER: Partial<Record<Selection['kind'], number>> = {
  dimension: 0,
  tiling: 1,
  door: 2,
  window: 3,
  filler: 4,
  worktop: 4,
  module: 5,
  'module-face': 5,
  'module-door-leaf': 5,
  stair: 5,
  column: 6,
  beam: 7,
  'sweep-solid': 7,
  wall: 10,
};

function togglePanelById(ws: ReturnType<typeof useWorkspaceStore.getState>, id: PanelId) {
  ws.openPanel(id);
}

/** Tools that consume the VCB measurements box. */
export const VCB_TOOLS: ReadonlySet<Tool> = new Set([
  'wall',
  'arc-wall',
  'move',
  'rotate',
  'measure',
  'draft-spline',
  'sweep',
]);

/**
 * Apply the typed VCB value for the active tool. Exported so the
 * MeasurementHUD input can commit on Enter (the global keydown handler
 * ignores events originating inside inputs).
 */
export function applyVcbEnter(ws = useWorkspaceStore.getState()) {
  const raw = ws.vcbDraft.trim();
  if (!raw) return;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return;
  const tool = ws.activeTool;
  const roomId = useDesignStore.getState().selectedRoomId;
  if (tool === 'wall' && roomId) {
    if (commitWallLengthMm(roomId, n)) ws.setVcbDraft('');
    return;
  }
  if (tool === 'arc-wall' && roomId) {
    if (commitArcWallRadiusMm(roomId, n)) ws.setVcbDraft('');
    return;
  }
  if (tool === 'move' && roomId) {
    if (commitMoveDistanceMm(roomId, n)) ws.setVcbDraft('');
    return;
  }
  if (tool === 'rotate') {
    if (applyRotateDegrees(n)) ws.setVcbDraft('');
    return;
  }
  if (tool === 'draft-spline' && roomId && raw.includes(',')) {
    if (commitSplineVcbPoint(raw, roomId)) ws.setVcbDraft('');
    return;
  }
}

export function useKeyboardShortcuts() {
  useEffect(() => {
    let spaceDown = false;

    function isTypingTarget(target: EventTarget | null): boolean {
      const el = target as HTMLElement | null;
      if (!el) return false;
      return (
        el.tagName === 'INPUT' ||
        el.tagName === 'TEXTAREA' ||
        el.tagName === 'SELECT' ||
        el.isContentEditable
      );
    }

    function onKey(e: KeyboardEvent) {
      if (isTypingTarget(e.target)) return;
      const meta = e.ctrlKey || e.metaKey;
      const ws = useWorkspaceStore.getState();
      const profile = ws.keymap;
      const toolKeys = toolKeysForProfile(profile);

      if (e.key === 'Enter' && ws.vcbDraft.trim()) {
        applyVcbEnter(ws);
        return;
      }

      // Edit
      if (meta && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        temporalStore.getState().undo();
        return;
      }
      if (meta && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        e.preventDefault();
        temporalStore.getState().redo();
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        const ds = useDesignStore.getState();
        const sel = ws.selection;
        if (sel.kind === 'wardrobe-internal' && sel.parentId && sel.id) {
          const room = ds.state.rooms.find((r) => r.id === sel.parentId);
          const wi = room?.wardrobeInternals?.find((w) => w.id === sel.id);
          if (wi) {
            e.preventDefault();
            ds.removeWardrobeInternal(sel.parentId, sel.id);
            ds.selectRoom(sel.parentId);
            ds.selectModule(wi.moduleId);
            ws.select({ kind: 'module', id: wi.moduleId, parentId: sel.parentId });
            return;
          }
        }
        const multi = ws.selectionMulti;
        if (multi.length > 0) {
          const sorted = [...multi].sort(
            (a, b) => (DELETE_KIND_ORDER[a.kind] ?? 99) - (DELETE_KIND_ORDER[b.kind] ?? 99)
          );
          let removed = false;
          for (const item of sorted) {
            const roomId = item.parentId ?? ds.selectedRoomId;
            if (!item.id || !roomId) continue;
            const room = ds.state.rooms.find((r) => r.id === roomId);
            if (!room) continue;
            removeDesignItem(ds, item, roomId, room);
            removed = true;
          }
          if (removed) {
            e.preventDefault();
            ws.clearSelection();
            return;
          }
        }
        const roomId = sel.parentId ?? ds.selectedRoomId;
        const id = sel.id || ds.selectedModuleId;
        if (!id || !roomId) return;

        if (sel.kind === 'module-face' || sel.kind === 'module-door-leaf') {
          const modId = ds.selectedModuleId;
          if (modId && roomId) {
            e.preventDefault();
            ds.removeModule(roomId, modId);
            ws.clearSelection();
          }
          return;
        }

        const removers: Partial<Record<typeof sel.kind, (rid: string, x: string) => void>> = {
          module: ds.removeModule,
          stair: ds.removeStair,
          wall: ds.removeWall,
          door: ds.removeDoor,
          window: ds.removeWindow,
          column: ds.removeColumn,
          beam: ds.removeBeam,
          'sweep-solid': ds.removeSweepSolid,
          dimension: ds.removeDimension,
          tiling: ds.removeFloorTiling,
        };
        const kind = sel.kind !== 'none' ? sel.kind : 'module';
        const remove = removers[kind];
        if (!remove) return;
        e.preventDefault();
        remove(roomId, id);
        ws.clearSelection();
        return;
      }

      if (e.key === 'Escape') {
        if (ws.zoomWindowActive) {
          ws.setZoomWindowActive(false);
          return;
        }
        if (ws.activeTool === 'sketch-3d') ws.clearSketch3d();
        ws.setInfer3dAxisLock(null);
        ws.setOrbitNavActive(false);
        ws.setTool('select');
        ws.clearSelection();
        ws.setVcbDraft('');
        useDesignStore.getState().selectModule(null);
        return;
      }

      if (
        e.shiftKey &&
        !meta &&
        !e.altKey &&
        (ws.activeTool === 'massing' || ws.activeTool === 'select' || ws.activeTool === 'sketch-3d')
      ) {
        if (e.code === 'ArrowRight') {
          e.preventDefault();
          ws.setInfer3dAxisLock('x');
          ws.setHud({ snap: 'On X axis (locked)' });
          return;
        }
        if (e.code === 'ArrowUp') {
          e.preventDefault();
          ws.setInfer3dAxisLock('y');
          ws.setHud({ snap: 'On Y axis (locked)' });
          return;
        }
        if (e.code === 'ArrowLeft') {
          e.preventDefault();
          ws.setInfer3dAxisLock('z');
          ws.setHud({ snap: 'On Z axis (locked)' });
          return;
        }
        if (e.code === 'ArrowDown') {
          e.preventDefault();
          ws.setInfer3dAxisLock(null);
          ws.setHud({ snap: null });
          return;
        }
      }

      if (ws.activeTool === 'move' && !meta && !e.shiftKey && !e.altKey) {
        if (e.code === 'ArrowRight' || e.code === 'ArrowLeft') {
          e.preventDefault();
          setMoveToolAxis('x');
          return;
        }
        if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
          e.preventDefault();
          setMoveToolAxis('y');
          return;
        }
      }

      if (e.key === '?' && !meta) {
        e.preventDefault();
        ws.setShortcutsOpen(true);
        return;
      }

      // Pan modifier — Lamna only: hold Space to pan
      if (profile === 'lamna' && e.code === 'Space' && !meta && !spaceDown) {
        e.preventDefault();
        spaceDown = true;
        ws.pushTool('pan');
        return;
      }

      // SketchUp: Space selects
      if (profile === 'sketchup' && e.code === 'Space' && !meta) {
        e.preventDefault();
        ws.setTool('select');
        return;
      }

      if (ws.activeTool === 'select' && e.code === 'KeyH' && !meta) {
        const ds = useDesignStore.getState();
        if (e.altKey) {
          e.preventDefault();
          ds.unhideAllPlanEntities();
          return;
        }
        const hasPick =
          ws.selectionMulti.length > 0 || (ws.selection.kind !== 'none' && !!ws.selection.id);
        if (hasPick && profile === 'lamna') {
          const planHideKinds = new Set<Selection['kind']>([
            'wall',
            'module',
            'module-face',
            'module-door-leaf',
            'stair',
            'door',
            'window',
            'tiling',
            'dimension',
            'column',
            'beam',
            'comment',
            'filler',
            'worktop',
          ]);
          const picked = ws.selectionMulti.length > 0 ? ws.selectionMulti : [ws.selection];
          const usable = picked.filter((s) => planHideKinds.has(s.kind));
          const usableKeys = usable.map(selectionKey);
          if (usableKeys.length > 0) {
            const roomId =
              usable.find((s) => s.parentId)?.parentId ??
              picked.find((s) => s.parentId)?.parentId ??
              ds.selectedRoomId ??
              '';
            if (roomId) {
              e.preventDefault();
              if (e.shiftKey) ds.isolatePlanSelection(roomId, usableKeys);
              else ds.hidePlanSelection(roomId, usableKeys);
              return;
            }
          }
        }
      }

      const panelId = panelToggleForKey(profile, e.key.toLowerCase(), e.shiftKey);
      if (panelId) {
        e.preventDefault();
        togglePanelById(ws, panelId);
        return;
      }

      if (!meta && !e.altKey) {
        if (e.key.toLowerCase() === 'z' && e.shiftKey) {
          e.preventDefault();
          ws.setZoomWindowActive(true);
          return;
        }
        if (e.key.toLowerCase() === 'z' && !e.shiftKey) {
          e.preventDefault();
          ws.requestZoomExtents();
          return;
        }
      }

      if (!meta && !e.shiftKey && !e.altKey) {
        if (profile === 'sketchup' && e.key.toLowerCase() === 'b') {
          e.preventDefault();
          ws.openPanel('materials');
          return;
        }
        if (profile === 'sketchup' && e.key.toLowerCase() === 'o') {
          e.preventDefault();
          ws.setViewMode('3d');
          ws.setOrbitNavActive(true);
          return;
        }

        const key = e.code === 'Space' ? ' ' : e.key.toLowerCase();
        const tool = toolKeys[key] as Tool | undefined;
        if (tool) {
          e.preventDefault();
          if (tool === 'orbit') {
            ws.setViewMode('3d');
            ws.setOrbitNavActive(true);
          } else {
            ws.setTool(tool);
            if (tool !== 'pan') ws.setOrbitNavActive(false);
          }
          return;
        }
        const view = VIEW_KEYS[e.key];
        if (view) {
          e.preventDefault();
          ws.setViewMode(view);
          return;
        }
      }
    }

    function onUp(e: KeyboardEvent) {
      if (profile === 'lamna' && e.code === 'Space' && spaceDown) {
        spaceDown = false;
        useWorkspaceStore.getState().popTool();
      }
    }

    let profile = useWorkspaceStore.getState().keymap;

    function onKeyWrapped(e: KeyboardEvent) {
      profile = useWorkspaceStore.getState().keymap;
      onKey(e);
    }

    function onUpWrapped(e: KeyboardEvent) {
      profile = useWorkspaceStore.getState().keymap;
      onUp(e);
    }

    window.addEventListener('keydown', onKeyWrapped);
    window.addEventListener('keyup', onUpWrapped);
    return () => {
      window.removeEventListener('keydown', onKeyWrapped);
      window.removeEventListener('keyup', onUpWrapped);
    };
  }, []);
}
