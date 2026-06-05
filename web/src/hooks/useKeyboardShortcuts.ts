import { useEffect } from 'react';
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
  wall: 10,
};

export interface ShortcutEntry {
  combo: string;
  description: string;
  scope: 'global' | 'tool' | 'view' | 'edit' | 'panel';
}

export const SHORTCUTS: ShortcutEntry[] = [
  { combo: 'V', description: 'Select tool', scope: 'tool' },
  { combo: 'W', description: 'Wall tool', scope: 'tool' },
  { combo: 'D', description: 'Door tool', scope: 'tool' },
  { combo: 'N', description: 'Window tool', scope: 'tool' },
  { combo: 'T', description: 'Tile tool', scope: 'tool' },
  { combo: 'M', description: 'Measure tool', scope: 'tool' },
  { combo: 'K', description: 'Sketcher tool', scope: 'tool' },
  { combo: 'F', description: 'Furnish tool', scope: 'tool' },
  { combo: 'Space', description: 'Pan (hold)', scope: 'tool' },
  { combo: '1', description: 'Plan view', scope: 'view' },
  { combo: '2', description: '3D view', scope: 'view' },
  { combo: '3', description: 'Split view', scope: 'view' },
  { combo: '0', description: 'Plan + elevation view', scope: 'view' },
  { combo: '4', description: 'Elevation view', scope: 'view' },
  { combo: '5', description: 'Section view', scope: 'view' },
  { combo: '6', description: 'Quad view', scope: 'view' },
  { combo: '7', description: 'Walk-through view', scope: 'view' },
  { combo: '8', description: 'Triple view (plan + 3D + elevation)', scope: 'view' },
  { combo: 'C', description: 'Column tool', scope: 'tool' },
  { combo: 'Q', description: 'Beam tool', scope: 'tool' },
  { combo: 'B', description: 'Massing (3D push/pull)', scope: 'tool' },
  { combo: 'E', description: '3D sketch on face → massing', scope: 'tool' },
  { combo: 'Ctrl+K / ⌘K', description: 'Command palette', scope: 'global' },
  { combo: 'Shift+L', description: 'Toggle Floors panel', scope: 'panel' },
  { combo: 'Shift+I', description: 'Toggle Inspector panel', scope: 'panel' },
  { combo: 'Shift+C', description: 'Toggle Catalog panel', scope: 'panel' },
  { combo: 'O', description: 'Worktop tool', scope: 'tool' },
  { combo: 'Y', description: 'Comment tool', scope: 'tool' },
  { combo: 'I', description: 'CAD Line tool', scope: 'tool' },
  { combo: 'P', description: 'CAD Polyline tool', scope: 'tool' },
  {
    combo: 'H',
    description:
      'Hatch tool (other tools); in Select: H hide selection, Shift+H isolate, Alt+H unhide all',
    scope: 'tool',
  },
  { combo: 'J', description: 'Offset tool', scope: 'tool' },
  { combo: 'R', description: 'Fillet tool', scope: 'tool' },
  { combo: 'X', description: 'Trim tool', scope: 'tool' },
  { combo: 'Ctrl+Z', description: 'Undo', scope: 'edit' },
  { combo: 'Ctrl+Shift+Z / Ctrl+Y', description: 'Redo', scope: 'edit' },
  {
    combo: 'Delete / Backspace',
    description:
      'Remove selected item (module, wall, door, window, column, beam, dimension, wardrobe insert)',
    scope: 'edit',
  },
  { combo: 'Esc', description: 'Cancel current action', scope: 'global' },
  { combo: '?', description: 'Show shortcuts', scope: 'global' },
];

const TOOL_KEYS: Record<string, Tool> = {
  v: 'select',
  w: 'wall',
  d: 'door',
  n: 'window',
  t: 'tile',
  m: 'measure',
  k: 'sketcher',
  f: 'furnish',
  c: 'column',
  q: 'beam',
  b: 'massing',
  e: 'sketch-3d',
  s: 'section',
  l: 'filler',
  g: 'angular',
  o: 'worktop',
  y: 'comment',
  // Batch 4 — CAD draft primitives.
  i: 'draft-line',
  p: 'draft-polyline',
  h: 'hatch',
  j: 'offset',
  r: 'fillet',
  x: 'trim',
};

const VIEW_KEYS: Record<string, ViewMode> = {
  '0': 'split-pe',
  '1': 'plan',
  '2': '3d',
  '3': 'split',
  '4': 'elevation',
  '5': 'section',
  '6': 'quad',
  '7': 'walkthrough',
  '8': 'triple',
};

// Defer to the unified workspace opener so rail / palette / shortcut all
// produce the same surface (wide dialog vs right dock) for a given panel.
function togglePanelById(ws: ReturnType<typeof useWorkspaceStore.getState>, id: PanelId) {
  ws.openPanel(id);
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
        // The workspace selection is the source of truth for *what kind* of
        // thing is selected (wall, door, dimension, …). The legacy
        // ds.selectedModuleId path stays as a fallback for tools that only
        // touch the design store.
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
          dimension: ds.removeDimension,
          tiling: ds.removeFloorTiling,
        };
        // Prefer the typed selection; if it's `none` (e.g. user only used the
        // legacy module-click path that never set ws.selection), fall back to
        // removing the selected module.
        const kind = sel.kind !== 'none' ? sel.kind : 'module';
        const remove = removers[kind];
        if (!remove) return;
        e.preventDefault();
        remove(roomId, id);
        ws.clearSelection();
        return;
      }

      // Esc — cancel current action / drop back to select
      if (e.key === 'Escape') {
        if (ws.activeTool === 'sketch-3d') {
          ws.clearSketch3d();
          ws.setHud({ snap: null });
        }
        ws.setTool('select');
        ws.clearSelection();
        useDesignStore.getState().selectModule(null);
        return;
      }

      // ? cheat-sheet
      if (e.key === '?' && !meta) {
        e.preventDefault();
        ws.setShortcutsOpen(true);
        return;
      }

      // Pan modifier — hold space to pan, release to revert
      if (e.code === 'Space' && !meta && !spaceDown) {
        e.preventDefault();
        spaceDown = true;
        ws.pushTool('pan');
        return;
      }

      // H — in Select: hide / isolate / unhide plan entities (Infurnia-style).
      // Otherwise `h` activates Hatch (`TOOL_KEYS.h`).
      if (e.code === 'KeyH' && !meta && ws.activeTool === 'select') {
        const ds = useDesignStore.getState();
        if (e.altKey) {
          e.preventDefault();
          ds.unhideAllPlanEntities();
          return;
        }
        const hasPick =
          ws.selectionMulti.length > 0 || (ws.selection.kind !== 'none' && !!ws.selection.id);
        if (!hasPick) {
          // fall through to hatch when plain H with no selection
        } else {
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
          const picked =
            ws.selectionMulti.length > 0 ? ws.selectionMulti : [ws.selection];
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

      // Panel toggles use Shift+letter so they never collide with the
      // single-key tool map below. (UX-G21 fix: previously plain 'L' was
      // advertised for Floors but the Filler tool always won.)
      if (e.shiftKey && !meta && !e.altKey) {
        const k = e.key.toLowerCase();
        if (k === 'l') {
          e.preventDefault();
          ws.openPanel('floors');
          return;
        }
        if (k === 'i') {
          e.preventDefault();
          togglePanelById(ws, 'inspector');
          return;
        }
        if (k === 'c') {
          e.preventDefault();
          togglePanelById(ws, 'catalog');
          return;
        }
      }

      // Tool single-key shortcuts (only when no modifier)
      if (!meta && !e.shiftKey && !e.altKey) {
        const tool = TOOL_KEYS[e.key.toLowerCase()];
        if (tool) {
          e.preventDefault();
          ws.setTool(tool);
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
      if (e.code === 'Space' && spaceDown) {
        spaceDown = false;
        useWorkspaceStore.getState().popTool();
      }
    }

    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onUp);
    };
  }, []);
}
