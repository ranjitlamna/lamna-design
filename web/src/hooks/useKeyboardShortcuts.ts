import { activateEditorTool } from '../lib/activateEditorTool';
import { useEffect } from 'react';
import { toast } from 'sonner';
import { groupDesignHistory, temporalStore, useDesignStore } from '../stores/design.store';
import {
  useWorkspaceStore,
  selectionKey,
  type PanelId,
  type Tool,
  type ViewMode,
  type Selection,
} from '../stores/workspace.store';
import type { Module, Space } from '@lamna/types';
import { newId } from '../lib/ids';
import { moduleCopyRefusal } from '../lib/catalogPlacement';
import { placeModule, placementWarningsField } from '../lib/modulePlacement';
import {
  LAMNA_SHORTCUTS,
  SHORTCUTS,
  VIEW_KEYS,
  panelToggleForKey,
  shortcutsForProfile,
  toolKeysForProfile,
} from '../lib/keymaps';
import { commitMoveDistanceMm, isMoveToolPlacing, moveNeedsDirection, toggleMoveCopy } from '../components/floor-plan/tools/MoveTool';
import { applyRotateDegrees, isRotateToolSweeping } from '../components/floor-plan/tools/RotateTool';
import { canCorrectCabinetMove, clearMoveCorrection, commitMovePlanCoordinates, setMoveToolAxis, setMoveInferenceLock } from '../components/floor-plan/tools/MoveTool';
import { commitWallLengthMm, isWallToolDrawing } from '../components/floor-plan/tools/WallTool';
import { commitArcWallRadiusMm, isArcWallToolDrawing } from '../components/floor-plan/tools/ArcWallTool';
import { commitSplineVcbPoint } from '../components/floor-plan/tools/DraftTools';
import { parseMeasurementLengthMm } from '../lib/lengthDisplay';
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
    case 'decor':
      ds.removeDecor(roomId, id);
      break;
    case 'comment':
      ds.removeLeader(roomId, id);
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
  'draft-spline',
]);

/**
 * Apply the typed VCB value for the active tool. Exported so the
 * MeasurementHUD input can commit on Enter (the global keydown handler
 * ignores events originating inside inputs).
 */
export function applyVcbEnter(ws = useWorkspaceStore.getState()) {
  const raw = ws.vcbDraft.trim();
  if (!raw) return false;
  const tool = ws.activeTool;
  if (ws.viewMode === "3d" && (tool === "move" || tool === "rotate")) return false;
  const roomId = useDesignStore.getState().selectedRoomId;
  const finish = () => {
    ws.setVcbDraft("");
    ws.setHud({ length: null, angle: null, snap: null, snapBadge: null });
    return true;
  };
  if (tool === "draft-spline" && roomId) return commitSplineVcbPoint(raw, roomId) && finish();
  if (tool === "rotate") {
    const degrees = Number(raw.replace(/\s*(?:°|deg)$/i, ""));
    if (Number.isFinite(degrees) && degrees !== 0 && applyRotateDegrees(degrees)) return finish();
    toast.error("Pick a pivot and a reference point, then enter a nonzero angle.");
    return false;
  }
  if (!roomId || !["wall", "arc-wall", "move"].includes(tool)) return false;
  if (tool === "move" && ws.keymap === 'sketchup' && /^[<\[]/.test(raw)) {
    const relative = raw.startsWith('<');
    const components = raw.slice(1, -1).split(',').map(value => value.trim());
    const readCoordinate = (value: string) => {
      if (/^[+-]?0+(?:\.0+)?(?:\s*(?:mm|cm|m|ft|in|'|"))?$/.test(value)) return 0;
      const mm = parseMeasurementLengthMm(value.replace(/^[+-]/, ''));
      return mm === null ? NaN : value.startsWith('-') ? -mm : mm;
    };
    const [x, y, z = 0] = components.map(readCoordinate);
    if (!raw.endsWith(relative ? '>' : ']') || components.length < 2 || components.length > 3 ||
        !Number.isFinite(x) || !Number.isFinite(y) || z !== 0) {
      toast.error('Use [x, y] for a Plan point or <dx, dy> for a Plan offset. Z must be zero.');
      return false;
    }
    if (commitMovePlanCoordinates(roomId, x, y, relative)) return finish();
    toast.error('Start a Move in Plan before entering coordinates.');
    return false;
  }
  if (tool === "move" && moveNeedsDirection()) {
    toast.message("Aim the pointer in the move direction on the plan, then press Enter.");
    return false;
  }
  const sign = tool === "move" && raw.startsWith("-") ? -1 : 1;
  const mm = parseMeasurementLengthMm(sign < 0 ? raw.slice(1) : raw);
  if (mm === null) {
    toast.error(tool === "move" ? "Enter a positive length, such as 305 mm or 1 ft." : "Enter a positive length, such as 305 mm or 1 ft.");
    return false;
  }
  const commit = tool === "wall" ? commitWallLengthMm
    : tool === "arc-wall" ? commitArcWallRadiusMm : commitMoveDistanceMm;
  if (commit(roomId, sign * mm)) return finish();
  toast.error("Start the tool on the plan and check that the requested distance is valid.");
  return false;
}

function isEnteringMeasurement(tool: Tool) {
  return (tool === "move" && isMoveToolPlacing()) ||
    (tool === "move" && useWorkspaceStore.getState().keymap === "sketchup" &&
      canCorrectCabinetMove(useDesignStore.getState().selectedRoomId ?? '')) ||
    (tool === "rotate" && isRotateToolSweeping()) ||
    (tool === "wall" && isWallToolDrawing()) ||
    (tool === "arc-wall" && isArcWallToolDrawing());
}
export function useKeyboardShortcuts() {
  useEffect(() => {
    let spaceDown = false;
    let moveCopyModifier = false;
    let cabinetClipboard: {
      module: Module;
      style?: NonNullable<Space['moduleStyles']>[number];
      inserts: NonNullable<Space['wardrobeInternals']>;
    }[] = [];
    let pastePending = false;
    let pasteCount = 0;

    async function pasteCabinets() {
      const store = useDesignStore.getState();
      const room = store.state.rooms.find(item => item.id === store.selectedRoomId);
      if (!room || store.workflowLocked || pastePending) return;
      pastePending = true;
      const copied = cabinetClipboard;
      try {
        for (const sku of new Set(copied.map(entry => entry.module.catalogItemId).filter(Boolean))) {
          const reason = await moduleCopyRefusal(sku!);
          if (reason) { toast.error(reason); return; }
        }
        const current = useDesignStore.getState();
        if (current.workflowLocked || current.selectedRoomId !== room.id ||
          !current.state.rooms.includes(room) || copied !== cabinetClipboard) return;
        const left = Math.min(...copied.map(({ module }) => module.x));
        const right = Math.max(...copied.map(({ module }) => module.x + module.width));
        const offset = (pasteCount + 1) * (right - left + 150);
        const single = copied.length === 1;
        const pasted: Selection[] = [];
        groupDesignHistory(() => {
          for (const entry of copied) {
            const source = entry.module;
            const id = newId('module');
            const desired = { x: source.x + offset, y: source.y };
            const placed = single ? placeModule({
              room, desired, width: source.width, depth: source.depth, orientation: source.orientation, candidateType: source.type,
            }) : null;
            current.addModule(room.id, { ...structuredClone(source), ...desired, id,
              ...(placed && { x: placed.x, y: placed.y, ...placementWarningsField(placed) }) });
            if (!useDesignStore.getState().state.rooms.find(item => item.id === room.id)?.modules.some(item => item.id === id)) continue;
            pasted.push({ kind: 'module', id, parentId: room.id });
            if (entry.style) current.setModuleStyle(room.id, { ...structuredClone(entry.style), moduleId: id });
            for (const insert of entry.inserts) {
              current.addWardrobeInternal(room.id, { ...structuredClone(insert), id: newId('wardrobe'), moduleId: id });
            }
          }
        });
        if (pasted.length) {
          pasteCount++;
          useWorkspaceStore.getState().setMarqueeSelection(pasted);
          current.selectModule(single ? pasted[0].id : null);
        }
      } catch {
        toast.error('Could not paste cabinets.');
      } finally {
        pastePending = false;
      }
    }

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
      if (e.key !== "Control") moveCopyModifier = false;
      if (e.defaultPrevented || isTypingTarget(e.target) ||
        document.querySelector('[role="dialog"][aria-modal="true"]:not([hidden])')) return;
      const meta = e.ctrlKey || e.metaKey;
      const ws = useWorkspaceStore.getState();
      if (ws.presentMode) return;
      const profile = ws.keymap;
      const toolKeys = toolKeysForProfile(profile);

      if (e.key === 'Enter' && ws.vcbDraft.trim()) {
        applyVcbEnter(ws);
        return;
      }

      if (!meta && !e.altKey && !(ws.viewMode === "3d" && (ws.activeTool === "move" || ws.activeTool === "rotate")) &&
          isEnteringMeasurement(ws.activeTool) && (/^[0-9.+-]$/.test(e.key) ||
            (profile === 'sketchup' && ws.activeTool === 'move' && (e.key === '[' || e.key === '<')))) {
        e.preventDefault();
        ws.setVcbDraft(ws.vcbDraft + e.key);
        document.querySelector<HTMLInputElement>('[data-testid="measurements-hud"] input:not([readonly])')?.focus();
        return;
      }

      if (profile === "sketchup" && e.key === "Control" && !e.repeat && !e.altKey && !e.shiftKey) {
        moveCopyModifier = ws.activeTool === "move" && isMoveToolPlacing();
      }

      // Edit
      if (meta && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'c') {
        if (window.getSelection()?.toString()) return;
        const ds = useDesignStore.getState();
        const selection = ws.selectionMulti.length ? ws.selectionMulti : [ws.selection];
        const picked = selection.flatMap(item => {
          if (item.kind !== 'module') return [];
          const room = ds.state.rooms.find(entry => entry.id === (item.parentId ?? ds.selectedRoomId));
          const module = room?.modules.find(entry => entry.id === item.id);
          if (!room || !module) return [];
          return [{ roomId: room.id, module, style: room.moduleStyles?.find(entry => entry.moduleId === module.id),
            inserts: room.wardrobeInternals?.filter(entry => entry.moduleId === module.id) ?? [] }];
        });
        if (picked.length !== selection.length || new Set(picked.map(item => item.roomId)).size !== 1) return;
        e.preventDefault();
        if (e.repeat) return;
        cabinetClipboard = structuredClone(picked);
        pasteCount = 0;
        toast.success(picked.length === 1 ? 'Cabinet copied' : 'Cabinets copied');
        return;
      }
      if (meta && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'v' && cabinetClipboard.length) {
        e.preventDefault();
        if (!e.repeat) void pasteCabinets();
        return;
      }
      if (meta && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        clearMoveCorrection();
        temporalStore.getState().undo();
        return;
      }
      if (meta && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        e.preventDefault();
        clearMoveCorrection();
        temporalStore.getState().redo();
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        const ds = useDesignStore.getState();
        if (ds.workflowLocked) return;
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
          groupDesignHistory(() => {
            for (const item of sorted) {
              const roomId = item.parentId ?? ds.selectedRoomId;
              if (!item.id || !roomId) continue;
              const room = ds.state.rooms.find((r) => r.id === roomId);
              if (!room) continue;
              removeDesignItem(ds, item, roomId, room);
              removed = true;
            }
          });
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
          decor: ds.removeDecor,
          comment: ds.removeLeader,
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

      if (profile === 'sketchup' && ws.activeTool === 'move' && e.key === 'Shift' && !e.repeat) {
        setMoveInferenceLock(true);
      }
      if (ws.activeTool === 'move' && !meta && !e.shiftKey && !e.altKey) {
        if (profile === 'sketchup') {
          if (e.code === 'ArrowRight' || e.code === 'ArrowLeft' || e.code === 'ArrowDown') {
            e.preventDefault();
            setMoveToolAxis(e.code === 'ArrowRight' ? 'x' : e.code === 'ArrowLeft' ? 'y' : null);
            return;
          }
          // The vertical axis is unavailable in Plan.
          if (e.code === 'ArrowUp') { e.preventDefault(); return; }
        }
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
        activateEditorTool('select');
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
        if (e.key.toLowerCase() === 'z' && e.shiftKey === (profile !== 'sketchup')) {
          e.preventDefault();
          ws.setZoomWindowActive(true, profile === "sketchup");
          return;
        }
        if (e.key.toLowerCase() === 'z') {
          e.preventDefault();
          ws.requestZoomExtents();
          return;
        }
      }

      if (profile === "sketchup" && !meta && !e.altKey && e.shiftKey) {
        if (e.code === "KeyR") { e.preventDefault(); activateEditorTool("furnish"); return; }
        if (e.code === "KeyS") { e.preventDefault(); ws.togglePalette(); return; }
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
            if (profile === "sketchup" && (key === "r" || key === "c")) {
              ws.setSketch3dShape(key === "r" ? "rect" : "circle");
            }
            activateEditorTool(tool);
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
      if (e.key === 'Shift' && profile === 'sketchup' && useWorkspaceStore.getState().activeTool === 'move') {
        setMoveInferenceLock(false);
      }
      if (e.key === "Control") {
        if (moveCopyModifier && !isTypingTarget(e.target)) toggleMoveCopy();
        moveCopyModifier = false;
      }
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
