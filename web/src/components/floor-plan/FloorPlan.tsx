import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Arc, Stage, Layer, Line, Rect, Group, Circle, Image as KonvaImage } from 'react-konva';
import { PlanText as Text } from './PlanText';
import type Konva from 'konva';
import { Grid } from './Grid';
import { useFloorPlanCamera } from './hooks';
import { isPlanMiddlePanPointer, shouldPreventMiddleClickDefault } from '../../lib/sketchupMouse';
import { useDesignStore } from '../../stores/design.store';
import { qaPlanNodeName } from '../../qa/planNodeName';
import {
  useWorkspaceStore,
  useWorkspace,
  type Selection,
  type SelectionKind,
} from '../../stores/workspace.store';
import type {
  BackgroundTrace,
  Beam,
  CameraBookmark,
  Column,
  Dimension,
  Door,
  Module,
  ModuleStyle,
  Space,
  Wall,
  WindowOpening,
} from '@lamna/types';
import { formatLengthMmCompact } from '../../lib/lengthDisplay';
import { catalogPlacementRefusal } from '../../lib/catalogPlacement';
import { toast } from 'sonner';
import { roomFaceAreas, roomPolygon } from '../../lib/geometry';
import { resetRotateTool } from './tools/RotateTool';
import { TOOL_HANDLERS, resetAllTools } from './tools';
import type { ToolContext } from './tools/types';
import { usePlaceDecor, usePlaceLight } from '../../hooks/usePlaceLight';
import { catalogueLightAt } from '../../lib/placeCatalogLight';
import { catalogFurnitureOutline, furnishingMark } from '@lamna/parametric';
import { useFurnishQueue } from './tools/FurnishTool';
import { isMoveToolPlacing, resetMoveTool } from './tools/MoveTool';
import { SnapGuides } from './overlays/SnapGuides';
import { PlanSnapChip } from './SnapBadge';
import { AutoDimensions } from './overlays/AutoDimensions';
import { OpeningSetout } from './overlays/OpeningSetout';
import { FloorTilingShape, WallTreatmentShape, FalseCeilingShape } from './Decorations';
import { DraftLayer } from './DraftLayer';
import { ModuleJaaliPlanGlyphs } from './ModuleJaaliPlanGlyphs';
import { totalJaaliHolesInRoom } from '../../lib/jaaliGlyphs';
import {
  AngularDimShape,
  ArcWallShape,
  AreaTagShape,
  LeaderNoteShape,
  LightFixtureShape,
  SectionPlaneShape,
  StairShape,
} from './DesignShapes';
import { newId } from '../../lib/ids';
import { boundsForRoom, cameraForBounds, type WorldBounds } from '../../lib/planBounds';
import { buildDoorStyleMap, placeModule, placementWarningsField } from '../../lib/modulePlacement';
import { planElevationBand, UPPER_BAND_PLAN_INSET_MM } from '../../lib/planElevationBand';
import {
  applyCatalogModuleDefaults,
  applyKwPrefs,
  catalogDropModuleStyle,
  arcGeometry,
  categoryForCatalogItem,
  getKwPrefs,
  isArcWall,
  snap as snapEngine,
  lCornerExtents,
  localModuleOutline,
  placementDepthMm,
  placeCatalogDecor,
  doorSwingGeometry,
  drawingUnitLabel,
  drawingUnitNumbers,
  wallPointAtDistance,
  type SnapKind,
  panelsOf, rightHandHinge, SHUTTER_GAP_MM,
  dimensionEndpoints,
} from '@lamna/parametric';
import type { Point2D } from '@lamna/types';
import { snapEnabledForMode } from '../../lib/planSnaps';
import type { CatalogItem } from '@lamna/types';
import { useOptionalDesignId } from '../workspace/dock/DesignContext';
import { useComments, usePatchComment } from '../../hooks/useComments';
import { applyCameraBookmark } from '../../lib/previewCameraBookmark';
import { useLayerVisibility } from '../../hooks/useLayerVisibility';
import { ConstraintsLayer } from './ConstraintsLayer';
import { collectMarqueeSelections, normalizeWorldRect, type WorldRect } from '../../lib/planMarquee';
import { useAuthStore } from '../../stores/auth.store';
import { useDesignPresence } from '../collab/DesignPresenceContext';
import { colorForMaterialName, LAMNA_DESIGN_MATERIAL_MIME, type LamnaDesignMaterialDragPayload } from '../../lib/materialDisplay';
import { StockCoreSchema } from '@lamna/types';
import { applyMaterialToFront, applyMaterialToInsert, applyMaterialToModule, applyMaterialToModuleFace, applyMaterialToPanel } from '../../lib/facePaint';
import { isCabinetFaceKey } from '../../stores/workspace.store';

interface FloorPlanProps {
  width: number;
  height: number;
}

function isPlanEntitySelected(
  kind: SelectionKind,
  id: string,
  roomId: string,
  sel: Selection,
  multi: Selection[]
): boolean {
  if (multi.length > 0) {
    return multi.some((m) => m.kind === kind && m.id === id && m.parentId === roomId);
  }
  return sel.kind === kind && sel.id === id && sel.parentId === roomId;
}

function presenceSelectionAnchor(
  room: Space | undefined,
  selection: { kind: string; id: string; roomId?: string } | null | undefined
): { x: number; y: number } | null {
  if (!room || !selection || selection.roomId !== room.id) return null;
  if (selection.kind === 'wall') {
    const wall = room.walls.find((w) => w.id === selection.id);
    if (!wall) return null;
    return { x: (wall.start.x + wall.end.x) / 2, y: (wall.start.y + wall.end.y) / 2 };
  }
  if (selection.kind === 'module') {
    const mod = room.modules.find((m) => m.id === selection.id);
    if (!mod) return null;
    return {
      x: mod.x + (mod.width ?? 0) / 2,
      y: mod.y + (mod.depth ?? 0) / 2,
    };
  }
  return null;
}

const WALL_MATERIAL_DROP_NEAR_MM = 320;

function worldPointInModule(wx: number, wy: number, mod: Module): boolean {
  const w = mod.width ?? 0;
  const d = mod.depth ?? 0;
  const θ = mod.orientation ?? 0;
  if (w <= 0 || d <= 0) return false;
  const cx = mod.x + w / 2;
  const cy = mod.y + d / 2;
  const c = Math.cos(-θ);
  const s = Math.sin(-θ);
  const lx = (wx - cx) * c - (wy - cy) * s;
  const ly = (wx - cx) * s + (wy - cy) * c;
  return lx >= -w / 2 && lx <= w / 2 && ly >= -d / 2 && ly <= d / 2;
}

function distPointToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const apx = px - ax;
  const apy = py - ay;
  const ab2 = abx * abx + aby * aby || 1;
  let t = (apx * abx + apy * aby) / ab2;
  t = Math.max(0, Math.min(1, t));
  const qx = ax + t * abx;
  const qy = ay + t * aby;
  return Math.hypot(px - qx, py - qy);
}

/** IV-C2: drop material from tray onto module / wall / current selection. */
function tryApplyMaterialDrop(
  room: Space,
  world: { x: number; y: number },
  material: Pick<LamnaDesignMaterialDragPayload, 'name' | 'stockCore' | 'laminateMasterId' | 'localMaterialId'>,
  layerVisible: (layerId?: string) => boolean
): boolean {
  const ds = useDesignStore.getState();
  const ws = useWorkspaceStore.getState();
  const { setWallPaint, selectedModuleId } = ds;
  const materialName = material.name;
  const sel = ws.selection;
  const applyToPart = () => {
    if (sel.parentId !== room.id || !selectedModuleId) return false;
    if (sel.kind === 'module-panel') return applyMaterialToPanel(room.id, selectedModuleId, sel.id, materialName, material.stockCore, material.laminateMasterId, material.localMaterialId);
    if (sel.kind === 'module-door-leaf') return applyMaterialToFront(room.id, selectedModuleId, sel.id, materialName, material.stockCore, material.laminateMasterId, material.localMaterialId);
    if (sel.kind === 'module-face' && isCabinetFaceKey(sel.id)) {
      applyMaterialToModuleFace(room.id, selectedModuleId, sel.id, materialName, material.laminateMasterId, material.localMaterialId);
      return true;
    }
    if (sel.kind === 'wardrobe-internal') return applyMaterialToInsert(room.id, sel.id, materialName, material.stockCore);
    return false;
  };

  for (const mod of [...room.modules].reverse()) {
    if (mod.hidden) continue;
    if (!layerVisible(mod.layerId)) continue;
    if (worldPointInModule(world.x, world.y, mod)) {
      if (mod.id === selectedModuleId && (sel.kind === 'module-panel' || sel.kind === 'module-door-leaf' || sel.kind === 'module-face' || sel.kind === 'wardrobe-internal')) return applyToPart();
      applyMaterialToModule(room.id, mod.id, materialName, material.stockCore, material.laminateMasterId, material.localMaterialId);
      return true;
    }
  }

  let bestWall: { id: string; d: number } | null = null;
  for (const wall of room.walls) {
    if (wall.hidden) continue;
    if (!layerVisible(wall.layerId)) continue;
    const d = distPointToSegment(
      world.x,
      world.y,
      wall.start.x,
      wall.start.y,
      wall.end.x,
      wall.end.y
    );
    if (d <= WALL_MATERIAL_DROP_NEAR_MM && (!bestWall || d < bestWall.d)) {
      bestWall = { id: wall.id, d };
    }
  }
  if (bestWall) {
    setWallPaint(room.id, bestWall.id, colorForMaterialName(materialName));
    return true;
  }

  if (sel.kind === 'module' && sel.parentId === room.id) {
    applyMaterialToModule(room.id, sel.id, materialName, material.stockCore, material.laminateMasterId, material.localMaterialId);
    return true;
  }
  if (sel.kind === 'module-panel' || sel.kind === 'module-door-leaf' || sel.kind === 'module-face' || sel.kind === 'wardrobe-internal') return applyToPart();
  if (sel.kind === 'wall' && sel.parentId === room.id) {
    setWallPaint(room.id, sel.id, colorForMaterialName(materialName));
    return true;
  }
  return false;
}

/**
 * 2D floor-plan stage. The Konva stage runs in WORLD coordinates (mm) — we
 * apply scale + translation directly to the stage so child layers receive
 * world coords. This makes tool overlays trivial: they just emit the points
 * the user sees.
 */
export function FloorPlan({ width, height }: FloorPlanProps) {
  const stageRef = useRef<Konva.Stage>(null);
  const { camera, screenToWorld, snap, zoomAt, pan, worldToScreen, setCameraState } =
    useFloorPlanCamera();
  const myUserId = useAuthStore((s) => s.user?.id);
  const { peers: presPeers, sendCursor, sendSelection } = useDesignPresence();
  const room = useDesignStore((s) => {
    const id = s.selectedRoomId ?? s.state.rooms[0]?.id;
    return s.state.rooms.find((r) => r.id === id);
  });
  const selectedModuleId = useDesignStore((s) => s.selectedModuleId);
  const unitNumbers = useMemo(() => room && drawingUnitNumbers(room), [room]);
  const selectModule = useDesignStore((s) => s.selectModule);
  const updateModule = useDesignStore((s) => s.updateModule);
  const updateStair = useDesignStore((s) => s.updateStair);
  const updateSectionPlane = useDesignStore((s) => s.updateSectionPlane);
  const updateLight = useDesignStore((s) => s.updateLight);
  const updateDecor = useDesignStore((s) => s.updateDecor);
  const updateLeader = useDesignStore((s) => s.updateLeader);
  const updateAreaTag = useDesignStore((s) => s.updateAreaTag);
  const updateAngularDim = useDesignStore((s) => s.updateAngularDim);
  const addModule = useDesignStore((s) => s.addModule);
  const wsSelect = useWorkspaceStore((s) => s.select);
  const wsSelection = useWorkspace((s) => s.selection);
  const selectionMulti = useWorkspace((s) => s.selectionMulti);
  const clearWsSelection = useWorkspaceStore((s) => s.clearSelection);
  const [presenceNow, setPresenceNow] = useState(() => Date.now());

  const pick = useCallback((sel: Selection, shiftKey?: boolean) => {
    const ws = useWorkspaceStore.getState();
    if (shiftKey) ws.toggleSelect(sel);
    else ws.select(sel);
  }, []);

  const marqueeDrag = useRef<{
    start: { x: number; y: number };
    end: { x: number; y: number };
    additive: boolean;
  } | null>(null);
  const skipStageClearRef = useRef(false);
  const [marqueeWorld, setMarqueeWorld] = useState<WorldRect | null>(null);
  const setCursor = useWorkspaceStore((s) => s.setCursorWorld);
  const setHud = useWorkspaceStore((s) => s.setHud);
  const planSnapModeIndex = useWorkspace((s) => s.planSnapModeIndex);
  const hudSnapBadge = useWorkspace((s) => s.hudSnapBadge);
  const setPlanViewport = useWorkspaceStore((s) => s.setPlanViewport);
  const activeTool = useWorkspace((s) => s.activeTool);
  const publicViewerMode = useWorkspace((s) => s.publicViewerMode);
  const viewerTool: typeof activeTool =
    publicViewerMode && !['pan', 'measure', 'select'].includes(activeTool) ? 'pan' : activeTool;
  const zoomFitRequestId = useWorkspace((s) => s.zoomFitRequestId);
  const userFramedRef = useRef(false);
  const framedRoomIdRef = useRef<string | null>(null);
  const zoomWindowActive = useWorkspace((s) => s.zoomWindowActive);
  const zoomDragActive = useWorkspace(s => s.zoomDragActive);
  const zoomDragPointer = useRef<{ x: number; y: number; previousY: number } | null>(null);
  const setZoomWindowActive = useWorkspaceStore((s) => s.setZoomWindowActive);
  const middlePanRef = useRef<{ x: number; y: number } | null>(null);
  const zoomWindowDrag = useRef<{ start: { x: number; y: number }; end: { x: number; y: number } } | null>(null);
  const [zoomWindowWorld, setZoomWindowWorld] = useState<WorldBounds | null>(null);
  const showGrid = useWorkspace((s) => s.showGrid);
  const showSnap = useWorkspace((s) => s.showSnapGuides);
  const showAuto = useWorkspace((s) => s.showAutoDimensions);
  const handler = TOOL_HANDLERS[viewerTool];
  const layerViz = useLayerVisibility();

  const polygon = useMemo(() => (room ? roomPolygon(room) : []), [room?.walls]); // eslint-disable-line react-hooks/exhaustive-deps

  /** When a wardrobe BOQ row is picked (3D / inspector), keep the owning module visibly selected on plan. */
  const moduleIdFromWardrobePick = useMemo(() => {
    if (!room || wsSelection.kind !== 'wardrobe-internal' || wsSelection.parentId !== room.id) {
      return null;
    }
    const wi = (room.wardrobeInternals ?? []).find((w) => w.id === wsSelection.id);
    return wi?.moduleId ?? null;
  }, [room, wsSelection]);

  // Smart snap that consults walls/modules + grid via the parametric engine.
  // Falls back to the camera's grid-only `snap` if the engine returns `free`.
  const snapDetail = useCallback(
    (p: Point2D, extra?: { from?: Point2D; gridMm?: number; angleLockDeg?: number }) => {
      const gridMm = extra?.gridMm ?? 50;
      if (!room) {
        const pt = snap(p, gridMm);
        return { point: pt, kind: 'grid' as const, refs: [] };
      }
      const walls = room.walls.filter((w) => !w.hidden);
      const modules = room.modules.filter((m) => !m.hidden);
      const enabled = snapEnabledForMode(planSnapModeIndex);
      return snapEngine(p, { walls, modules }, {
        gridMm,
        pullPx: 12,
        scale: camera.scale,
        from: extra?.from,
        angleLockDeg: extra?.angleLockDeg ?? 15,
        ...(enabled ? { enabled } : {}),
      });
    },
    [room, camera.scale, snap, planSnapModeIndex]
  );

  const smartSnap = useCallback(
    (p: Point2D, gridMm = 50): Point2D => snapDetail(p, { gridMm }).point,
    [snapDetail]
  );

  const placeDecor = usePlaceDecor();
  const placeLight = usePlaceLight();
  const ctx = useMemo<ToolContext | null>(() => {
    if (!room) return null;
    return {
      roomId: room.id,
      placeDecor,
      placeLight,
      camera,
      screenToWorld,
      worldToScreen,
      snap: smartSnap,
      snapDetail,
      planSnapModeIndex,
      setHud,
    };
  }, [room, camera, screenToWorld, worldToScreen, smartSnap, snapDetail, planSnapModeIndex, setHud, placeDecor, placeLight]);

  // BI-D4 — `S` cycles snap mask; `Tab` resets (only while drawing tools are
  // active so we do not steal Tab from the rest of the app).
  useEffect(() => {
    const SNAP_CYCLE_TOOLS = new Set(['wall', 'beam', 'section', 'angular']);
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey ||
          t?.closest('input,textarea,select,[contenteditable="true"]') ||
          document.querySelector('[role="dialog"][aria-modal="true"]:not([hidden])')) return;
      const wt = useWorkspaceStore.getState().activeTool;
      if (!SNAP_CYCLE_TOOLS.has(wt)) return;
      if (e.key === 's' || e.key === 'S') {
        if (e.repeat) return;
        e.preventDefault();
        const ws = useWorkspaceStore.getState();
        ws.setPlanSnapModeIndex(ws.planSnapModeIndex + 1);
      } else if (e.key === 'Tab') {
        e.preventDefault();
        useWorkspaceStore.getState().setPlanSnapModeIndex(0);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Publish the visible world rect to the workspace store so the
  // mini-map can paint a "you are here" overlay. Re-run when camera or
  // viewport size changes.
  useEffect(() => {
    if (!room) {
      setPlanViewport(null);
      return;
    }
    const tl = screenToWorld({ x: 0, y: 0 });
    const br = screenToWorld({ x: width, y: height });
    setPlanViewport({
      roomId: room.id,
      minX: Math.min(tl.x, br.x),
      minY: Math.min(tl.y, br.y),
      maxX: Math.max(tl.x, br.x),
      maxY: Math.max(tl.y, br.y),
    });
  }, [room, camera, width, height, screenToWorld, setPlanViewport]);

  // Frame the room into the current pane until the user pans or zooms.
  // A dock or split that shrinks the canvas would otherwise leave walls
  // outside the visible plan (the default scale is 0.2, about 800 px for 4 m).
  useEffect(() => {
    const roomId = room?.id;
    if (!roomId || width < 40 || height < 40) return;
    if (framedRoomIdRef.current !== roomId) {
      userFramedRef.current = false;
      framedRoomIdRef.current = roomId;
    }
    if (userFramedRef.current) return;
    const cur = useDesignStore.getState().state.rooms.find((r) => r.id === roomId);
    if (!cur) return;
    const b = boundsForRoom(cur);
    if (!b) return;
    setCameraState(cameraForBounds(b, { width, height }));
  }, [room?.id, width, height, setCameraState]);

  // Only re-frame when the user explicitly requests zoom extents — room is
  // read imperatively so design edits don't keep re-firing the fit.
  useEffect(() => {
    if (zoomFitRequestId === 0) return;
    const ds = useDesignStore.getState();
    const cur = ds.state.rooms.find((r) => r.id === ds.selectedRoomId) ?? ds.state.rooms[0];
    if (!cur) return;
    const override = useWorkspaceStore.getState().zoomFitBounds;
    const b = override ?? boundsForRoom(cur);
    if (!b) return;
    setCameraState(cameraForBounds(b, { width, height }));
    if (override) useWorkspaceStore.setState({ zoomFitBounds: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoomFitRequestId]);

  // ESC clears any tool's in-flight buffer
  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented &&
          !document.querySelector('[role="dialog"][aria-modal="true"]:not([hidden])')) resetAllTools();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, []);

  // A partially drawn polygon belongs to the room where its first point was placed.
  useEffect(() => {
    resetAllTools({ keepPendingFurnish: activeTool === 'furnish' });
  }, [activeTool, room?.id]);

  useEffect(() => () => {
    resetMoveTool();
    resetRotateTool();
  }, []);

  const onWheel = useCallback(
    (e: Konva.KonvaEventObject<WheelEvent>) => {
      e.evt.preventDefault();
      userFramedRef.current = true;
      const stage = stageRef.current;
      if (!stage) return;
      const pointer = stage.getPointerPosition();
      if (!pointer) return;
      const factor = e.evt.deltaY < 0 ? 1.1 : 0.9;
      zoomAt(pointer, factor);
    },
    [zoomAt]
  );

  const getWorld = useCallback((): { x: number; y: number } | null => {
    const stage = stageRef.current;
    if (!stage) return null;
    const pos = stage.getPointerPosition();
    if (!pos) return null;
    return screenToWorld(pos);
  }, [screenToWorld]);

  const isPanTool = activeTool === 'pan';

  const finishZoomWindow = useCallback(() => {
    const drag = zoomWindowDrag.current;
    zoomWindowDrag.current = null;
    setZoomWindowWorld(null);
    setZoomWindowActive(false);
    if (!drag) return;
    const rect = normalizeWorldRect(drag.start, drag.end);
    const dx = rect.maxX - rect.minX;
    const dy = rect.maxY - rect.minY;
    if (dx < 15 && dy < 15) return;
    const bounds: WorldBounds = {
      minX: rect.minX,
      minY: rect.minY,
      maxX: rect.maxX,
      maxY: rect.maxY,
    };
    setCameraState(cameraForBounds(bounds, { width, height }));
  }, [height, setCameraState, setZoomWindowActive, width]);

  const finishMarquee = useCallback(() => {
    const drag = marqueeDrag.current;
    marqueeDrag.current = null;
    setMarqueeWorld(null);
    if (!drag || !room) return;
    const rect = normalizeWorldRect(drag.start, drag.end);
    const dx = rect.maxX - rect.minX;
    const dy = rect.maxY - rect.minY;
    if (dx < 15 && dy < 15) return;
    const picks = collectMarqueeSelections({
      room,
      rect,
      layerVisible: layerViz.visible,
    });
    if (picks.length === 0) return;
    skipStageClearRef.current = true;
    useWorkspaceStore.getState().setMarqueeSelection(
      picks.map((p) => ({ kind: p.kind, id: p.id, parentId: p.parentId })),
      { additive: drag.additive }
    );
  }, [room, layerViz]);

  useEffect(() => {
    const onUp = () => {
      if (marqueeDrag.current) finishMarquee();
    };
    window.addEventListener('mouseup', onUp);
    return () => window.removeEventListener('mouseup', onUp);
  }, [finishMarquee]);

  useEffect(() => {
    const id = window.setInterval(() => setPresenceNow(Date.now()), 5_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!marqueeWorld) return;
    const onMove = (ev: MouseEvent) => {
      const drag = marqueeDrag.current;
      if (!drag || !stageRef.current) return;
      const c = stageRef.current.container().getBoundingClientRect();
      const w = screenToWorld({ x: ev.clientX - c.left, y: ev.clientY - c.top });
      drag.end = w;
      setMarqueeWorld(normalizeWorldRect(drag.start, w));
    };
    window.addEventListener('mousemove', onMove);
    return () => window.removeEventListener('mousemove', onMove);
  }, [marqueeWorld, screenToWorld]);

  useEffect(() => {
    if (selectionMulti.length > 1) {
      selectModule(null);
    } else if (selectionMulti.length === 1) {
      const s0 = selectionMulti[0];
      if (s0.kind === 'module') selectModule(s0.id);
      else if (
        s0.kind === 'wardrobe-internal' ||
        s0.kind === 'module-face' ||
        s0.kind === 'module-panel' || s0.kind === 'module-door-leaf'
      ) {
        const mid = useDesignStore.getState().selectedModuleId;
        if (mid) selectModule(mid);
      } else selectModule(null);
    } else if (useWorkspaceStore.getState().selection.kind === 'none') {
      selectModule(null);
    }
  }, [selectionMulti, selectModule]);

  useEffect(() => {
    if (!room) {
      sendSelection(null);
      return;
    }
    if (wsSelection.kind === 'none') {
      sendSelection(null);
      return;
    }
    if (wsSelection.parentId !== room.id) {
      sendSelection(null);
      return;
    }
    if (wsSelection.kind === 'wall' || wsSelection.kind === 'module') {
      sendSelection({ kind: wsSelection.kind, id: wsSelection.id, roomId: room.id });
    } else if (
      (wsSelection.kind === 'module-face' || wsSelection.kind === 'module-panel' || wsSelection.kind === 'module-door-leaf') &&
      useDesignStore.getState().selectedModuleId
    ) {
      const mid = useDesignStore.getState().selectedModuleId!;
      sendSelection({ kind: 'module', id: mid, roomId: room.id });
    } else {
      sendSelection(null);
    }
  }, [room, wsSelection, sendSelection]);

  const handlePointerDown = useCallback(
    (e?: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
      // If the click landed on a draggable shape (a module Group), let Konva
      // handle the drag and skip the active tool's pointer-down. Without this
      // gate, clicking an existing cabinet while in Furnish would drop a
      // *new* cabinet on top of the one you were trying to grab.
      const toolHitsPlacedModules = viewerTool === 'worktop' ||
        (viewerTool === 'furnish' && !!useFurnishQueue.getState().pending?.decorKind);
      if (e && e.target && e.target !== e.target.getStage() && !toolHitsPlacedModules) {
        let n: Konva.Node | null = e.target;
        while (n && n !== e.target.getStage()) {
          if (n.draggable && n.draggable()) return;
          n = n.getParent();
        }
      }
      if (!ctx || !handler?.onPointerDown) return;
      const w = getWorld();
      if (!w) return;
      handler.onPointerDown(w, ctx);
    },
    [ctx, handler, getWorld, viewerTool]
  );

  const handlePointerMove = useCallback(() => {
    const w = getWorld();
    if (w) setCursor(w.x, w.y);
    if (!ctx || !handler?.onPointerMove || !w) return;
    handler.onPointerMove(w, ctx);
  }, [ctx, handler, getWorld, setCursor]);

  const handlePointerUp = useCallback(() => {
    if (!ctx || !handler?.onPointerUp) return;
    const w = getWorld();
    if (!w) return;
    handler.onPointerUp(w, ctx);
  }, [ctx, handler, getWorld]);

  const peerSelectionChips = useMemo(() => {
    if (!room) return [];
    return presPeers
      .filter((p) => p.userId && p.userId !== myUserId && p.selection)
      .map((p) => {
        const sel = p.selection!;
        if (presenceNow - (sel.at ?? 0) > 30_000) return null;
        const anchor = presenceSelectionAnchor(room, sel);
        if (!anchor) return null;
        return {
          userId: p.userId,
          label: `${p.name?.trim() || p.userId.slice(0, 6)} is editing`,
          kind: sel.kind,
          ...anchor,
        };
      })
      .filter((p): p is { userId: string; label: string; kind: string; x: number; y: number } => !!p);
  }, [myUserId, presPeers, presenceNow, room]);

  const onStageMouseDown = useCallback(
    (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
      if (e.evt instanceof MouseEvent && isPlanMiddlePanPointer(e.evt)) {
        e.evt.preventDefault();
        const stage = stageRef.current;
        const pos = stage?.getPointerPosition();
        if (pos) middlePanRef.current = { x: pos.x, y: pos.y };
        return;
      }
      if (e.evt instanceof MouseEvent && e.evt.button !== 0) return;
      if (zoomWindowActive && e.evt instanceof MouseEvent && e.evt.button === 0) {
        if (zoomDragActive) {
          const point = stageRef.current?.getPointerPosition();
          if (point) zoomDragPointer.current = { ...point, previousY: point.y };
          return;
        }
        const w = getWorld();
        if (w) {
          zoomWindowDrag.current = { start: { ...w }, end: { ...w } };
          setZoomWindowWorld({ minX: w.x, minY: w.y, maxX: w.x, maxY: w.y });
        }
        return;
      }
      if (activeTool === 'select' && room && e.evt instanceof MouseEvent && e.evt.button === 0) {
        const stage = e.target.getStage();
        if (stage && e.target === stage) {
          const w = getWorld();
          if (w) {
            marqueeDrag.current = {
              start: { ...w },
              end: { ...w },
              additive: e.evt.shiftKey,
            };
            setMarqueeWorld(normalizeWorldRect(w, w));
          }
        }
      }
      handlePointerDown(e);
    },
    [activeTool, room, getWorld, handlePointerDown, zoomWindowActive, zoomDragActive]
  );

  const onStageMouseMove = useCallback(
    (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
      if (middlePanRef.current && e.evt instanceof MouseEvent && (e.evt.buttons & 4) !== 0) {
        const stage = stageRef.current;
        const pos = stage?.getPointerPosition();
        if (pos) {
          userFramedRef.current = true;
          pan(pos.x - middlePanRef.current.x, pos.y - middlePanRef.current.y);
          middlePanRef.current = { x: pos.x, y: pos.y };
        }
        return;
      }
      if (zoomDragActive) {
        const drag = zoomDragPointer.current;
        const point = stageRef.current?.getPointerPosition();
        if (drag && point && e.evt instanceof MouseEvent && (e.evt.buttons & 1)) {
          userFramedRef.current = true;
          zoomAt(drag, Math.exp((drag.previousY - point.y) / 140));
          drag.previousY = point.y;
        }
        return;
      }
      handlePointerMove();
      const w = getWorld();
      if (w) sendCursor(w.x, w.y);
      const drag = marqueeDrag.current;
      if (activeTool === 'select' && drag) {
        if (w) {
          drag.end = w;
          setMarqueeWorld(normalizeWorldRect(drag.start, w));
        }
      }
      const zw = zoomWindowDrag.current;
      if (zoomWindowActive && zw && w) {
        zw.end = w;
        setZoomWindowWorld({
          minX: Math.min(zw.start.x, w.x),
          minY: Math.min(zw.start.y, w.y),
          maxX: Math.max(zw.start.x, w.x),
          maxY: Math.max(zw.start.y, w.y),
        });
      }
    },
    [activeTool, handlePointerMove, getWorld, sendCursor, pan, zoomWindowActive, zoomDragActive, zoomAt]
  );

  const onStageMouseUp = useCallback(
    (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
      if (e.evt instanceof MouseEvent && isPlanMiddlePanPointer(e.evt)) {
        middlePanRef.current = null;
        return;
      }
      if (zoomDragActive) {
        zoomDragPointer.current = null;
        return;
      }
      if (e.evt instanceof MouseEvent && e.evt.button !== 0) return;
      handlePointerUp();
      if (zoomWindowActive && zoomWindowDrag.current) {
        finishZoomWindow();
        return;
      }
      finishMarquee();
    },
    [handlePointerUp, finishMarquee, finishZoomWindow, zoomWindowActive, zoomDragActive]
  );

  useEffect(() => {
    if (!zoomWindowActive) {
      zoomWindowDrag.current = null;
      zoomDragPointer.current = null;
      setZoomWindowWorld(null);
    }
  }, [zoomWindowActive]);

  useEffect(() => {
    if (activeTool !== 'select') {
      marqueeDrag.current = null;
      setMarqueeWorld(null);
    }
  }, [activeTool]);

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      if (!room) return;

      const matRaw = e.dataTransfer.getData(LAMNA_DESIGN_MATERIAL_MIME);
      if (matRaw) {
        try {
          const parsed = JSON.parse(matRaw) as Partial<LamnaDesignMaterialDragPayload> & { stockCore?: unknown };
          if (parsed.name && typeof parsed.name === 'string') {
            const stage = stageRef.current;
            if (stage) {
              const rect = stage.container().getBoundingClientRect();
              const screen = { x: e.clientX - rect.left, y: e.clientY - rect.top };
              const world = snap(screenToWorld(screen));
              const core = StockCoreSchema.optional().safeParse(parsed.stockCore);
              if (core.success && tryApplyMaterialDrop(room, world, { name: parsed.name, stockCore: core.data,
                laminateMasterId: parsed.laminateMasterId, localMaterialId: typeof parsed.localMaterialId === 'string' ? parsed.localMaterialId : undefined }, layerViz.visible)) return;
            }
          }
        } catch {
          // invalid material payload
        }
      }

      const data = e.dataTransfer.getData('application/x-lamna-catalog-item');
      if (!data) return;
      try {
        const item = JSON.parse(data) as CatalogItem;
        const refusal = catalogPlacementRefusal(item);
        if (refusal) {
          toast.error(refusal);
          return;
        }
        const stage = stageRef.current;
        if (!stage) return;
        const rect = stage.container().getBoundingClientRect();
        const screen = { x: e.clientX - rect.left, y: e.clientY - rect.top };
        const world = screenToWorld(screen);
        const snapped = snap(world);
        const ds = useDesignStore.getState();
        if (item.photometrics) {
          placeLight(room.id, catalogueLightAt(item.photometrics, snapped, room));
          return;
        }
        if (item.decorKind) {
          placeDecor(room.id, placeCatalogDecor(item, room, snapped, newId('decor')));
          return;
        }
        const cat = categoryForCatalogItem(item);
        const kw = cat ? getKwPrefs(ds.state.kwPrefs, cat) : undefined;
        // Snap to wall + slide past existing modules so HTML5 drops behave
        // identically to the click-to-place path.
        const usePublishedCutlist =
          item.publishedCustomCutlist && item.publishedCustomCutlist.length > 0;
        const placeDepth = placementDepthMm(item);
        const placed = placeModule({
          desired: snapped,
          width: item.defaultWidth,
          depth: placeDepth,
          orientation: 0,
          room,
          gapMm: 0,
          autoRotateNearWall: true,
          suppressCornerSnap: e.altKey,
          candidateType: usePublishedCutlist ? 'custom' : item.type,
          candidateDoorStyle: kw?.shutterStyle,
          moduleDoorStyles: buildDoorStyleMap(room),
        });
        const mod: Module = {
          id: newId('mod'),
          type: usePublishedCutlist ? 'custom' : item.type,
          x: placed.x,
          y: placed.y,
          width: item.defaultWidth,
          height: item.defaultHeight,
          depth: placeDepth,
          thick: item.defaultThick,
          shelves: item.defaultShelves,
          drawers: item.defaultDrawers,
          material: 'mdf-18',
          orientation: (placed as { suggestedOrientation?: number }).suggestedOrientation ?? 0,
          ...(item.customModuleId ? { customModuleId: item.customModuleId } : {}),
          ...(item.customPanels ? { customPanels: item.customPanels } : {}),
          ...(usePublishedCutlist ? { customPanels: item.publishedCustomCutlist } : {}),
          ...(item.publishedCustomPanelsRaw && item.publishedCustomPanelsRaw.length > 0
            ? { customPanelsRaw: item.publishedCustomPanelsRaw }
            : {}),
          ...(item.id ? { catalogItemId: item.id } : {}),
          ...placementWarningsField(placed),
        };
        const applied = applyKwPrefs(mod, kw);
        const placedMod = applyCatalogModuleDefaults(item, applied.module);
        addModule(room.id, placedMod);
        const styleRow = catalogDropModuleStyle(item, placedMod.id, applied.style);
        if (styleRow) ds.setModuleStyle(room.id, styleRow);
      } catch {
        // Drag payload wasn't a valid catalog item — ignore silently.
      }
    },
    [room, screenToWorld, snap, addModule, layerViz, placeDecor, placeLight]
  );

  const handleDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    if (
      e.dataTransfer.types.includes('application/x-lamna-catalog-item') ||
      e.dataTransfer.types.includes(LAMNA_DESIGN_MATERIAL_MIME)
    ) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    }
  }, []);

  if (!room) {
    return (
      <div className="w-full h-full flex items-center justify-center text-[color:var(--muted-foreground)]">
        No room selected.
      </div>
    );
  }

  const selectedNote = wsSelection.kind === 'comment' && wsSelection.parentId === room.id
    ? room.leaders?.find(note => note.id === wsSelection.id && !note.hidden && layerViz.visible(note.layerId)) : undefined;
  const cursor = zoomWindowActive ? 'crosshair' : handler?.cursor ?? (isPanTool ? 'grab' : 'default');

  return (
    <div
      style={{ width, height, position: 'relative' }}
      onDrop={handleDrop}
      onDragOver={handleDragOver}
      onContextMenu={(e) => {
        if (shouldPreventMiddleClickDefault(e.nativeEvent)) e.preventDefault();
      }}
      onAuxClick={(e) => {
        if (shouldPreventMiddleClickDefault(e.nativeEvent)) e.preventDefault();
      }}
    >
      {totalJaaliHolesInRoom(room) > 0 ? (
        <div
          data-testid="jaali-hole-count"
          data-count={totalJaaliHolesInRoom(room)}
          className="sr-only"
          aria-hidden
        />
      ) : null}
    <Stage
      ref={stageRef}
      width={width}
      height={height}
      onWheel={onWheel}
      x={camera.offsetX}
      y={camera.offsetY}
      scaleX={camera.scale}
      scaleY={camera.scale}
      draggable={isPanTool}
      onDragEnd={(e) => {
        if (isPanTool) {
          userFramedRef.current = true;
          const node = e.target as Konva.Stage;
          pan(node.x() - camera.offsetX, node.y() - camera.offsetY);
        }
      }}
      onMouseDown={onStageMouseDown}
      onMouseMove={onStageMouseMove}
      onMouseUp={onStageMouseUp}
      onContextMenu={(e) => {
        e.evt.preventDefault();
      }}
      onTouchStart={handlePointerDown}
      onTouchMove={handlePointerMove}
      onTouchEnd={handlePointerUp}
      style={{ background: 'var(--ws-canvas)', cursor }}
      onClick={(e) => {
        if (!zoomWindowActive && e.target === e.target.getStage() && activeTool === 'select') {
          if (skipStageClearRef.current) {
            skipStageClearRef.current = false;
            return;
          }
          selectModule(null);
          clearWsSelection();
        }
      }}
    >
      {/*
        Konva warns when a Stage has many Layers (each is a canvas). Keep ≤3
        layers: background stack, main plan (+ snap + tool overlay), top UI.
      */}
      <Layer listening={false}>
        {room.background && layerViz.visible(room.background.layerId ?? 'layer-tracing') && (
          <BackgroundLayer bg={room.background} />
        )}
        {showGrid && <Grid camera={camera} width={width} height={height} />}
        <DraftLayer room={room} />
        {(room.floorTilings ?? [])
          .filter((tiling) => !tiling.hidden)
          .map((tiling) => (
            <FloorTilingShape key={tiling.id} tiling={tiling} />
          ))}
        {(room.wallTreatments ?? [])
          .filter((t) => !t.hidden)
          .map((t) => {
            const wall = room.walls.find((w) => w.id === t.wallId);
            if (!wall || wall.hidden) return null;
            return <WallTreatmentShape key={t.wallId} wall={wall} treatment={t} />;
          })}
        {room.falseCeiling?.enabled && (
          <FalseCeilingShape
            polygon={
              room.falseCeiling.polygon && room.falseCeiling.polygon.length >= 3
                ? room.falseCeiling.polygon
                : polygon
            }
            color={room.falseCeiling.color}
            cove={(room.falseCeiling.coveHeightMm ?? 0) > 0}
          />
        )}
        {showAuto && <AutoDimensions />}
      </Layer>

      <Layer>
        <RoomFill polygon={polygon} />
        {room.walls
          .filter((w) => !w.hidden && layerViz.visible(w.layerId))
          .map((wall) => {
          const selected = isPlanEntitySelected('wall', wall.id, room.id, wsSelection, selectionMulti);
          if (wall.shape === 'arc' && wall.arc && isArcWall(wall) && arcGeometry(wall)) {
            return (
              <ArcWallShape
                key={wall.id}
                wall={wall}
                selectable={activeTool === 'select'}
                isSelected={selected}
                onSelect={(shift) => pick({ kind: 'wall', id: wall.id, parentId: room.id }, shift)}
              />
            );
          }
          return (
            <WallShape
              key={wall.id}
              wall={wall}
              selectable={activeTool === 'select'}
              isSelected={selected}
              onSelect={(shift) => pick({ kind: 'wall', id: wall.id, parentId: room.id }, shift)}
            />
          );
        })}
        {(room.doors ?? [])
          .filter((d) => {
            if (d.hidden) return false;
            const host = room.walls.find((w) => w.id === d.wallId);
            if (host?.hidden) return false;
            return layerViz.visible(d.layerId);
          })
          .map((door) => (
          <DoorShape
            roomWalls={room.walls}
            key={door.id}
            door={door}
            wall={room.walls.find((w) => w.id === door.wallId)}
            onSelect={(shift) => pick({ kind: 'door', id: door.id, parentId: room.id }, shift)}
          />
        ))}
        {(room.windows ?? [])
          .filter((win) => {
            if (win.hidden) return false;
            const host = room.walls.find((w) => w.id === win.wallId);
            if (host?.hidden) return false;
            return layerViz.visible(win.layerId);
          })
          .map((win) => (
          <WindowShape
            key={win.id}
            opening={win}
            wall={room.walls.find((w) => w.id === win.wallId)}
            onSelect={(shift) => pick({ kind: 'window', id: win.id, parentId: room.id }, shift)}
          />
        ))}
        {(room.dimensions ?? [])
          .filter((d) => !d.hidden && layerViz.visible(d.layerId))
          .map((dim) => (
          <DimensionShape
            key={dim.id}
            dim={dim}
            isSelected={isPlanEntitySelected('dimension', dim.id, room.id, wsSelection, selectionMulti)}
            onSelect={(shift) => pick({ kind: 'dimension', id: dim.id, parentId: room.id }, shift)}
          />
        ))}
        {(room.columns ?? [])
          .filter((col) => !col.hidden)
          .map((col) => (
          <ColumnShape
            key={col.id}
            col={col}
            onSelect={(shift) => pick({ kind: 'column', id: col.id, parentId: room.id }, shift)}
          />
        ))}
        {(room.beams ?? [])
          .filter((beam) => !beam.hidden)
          .map((beam) => (
          <BeamShape
            key={beam.id}
            beam={beam}
            onSelect={(shift) => pick({ kind: 'beam', id: beam.id, parentId: room.id }, shift)}
          />
        ))}
        {(room.stairs ?? [])
          .filter((st) => !st.hidden)
          .map((st) => (
          <StairShape
            key={st.id}
            stair={st}
            isSelected={isPlanEntitySelected('stair', st.id, room.id, wsSelection, selectionMulti)}
            onSelect={(shift) => pick({ kind: 'stair', id: st.id, parentId: room.id }, shift)}
            onDrag={activeTool === 'select' ? (patch) => updateStair(room.id, st.id, patch) : undefined}
          />
        ))}
        {(room.sectionPlanes ?? [])
          .filter((p) => !p.hidden)
          .map((p) => (
          <SectionPlaneShape
            key={p.id}
            plane={p}
            onSelect={() => pick({ kind: 'module', id: p.id, parentId: room.id }, false)}
            onDrag={activeTool === 'select' ? (patch) => updateSectionPlane(room.id, p.id, patch) : undefined}
          />
        ))}
        {(room.angularDims ?? [])
          .filter((d) => !d.hidden)
          .map((d) => (
          <AngularDimShape
            key={d.id}
            dim={d}
            onSelect={() => pick({ kind: 'dimension', id: d.id, parentId: room.id }, false)}
            onDrag={activeTool === 'select' ? (patch) => updateAngularDim(room.id, d.id, patch) : undefined}
          />
        ))}
        {(room.areaTags ?? [])
          .filter((t) => !t.hidden && layerViz.visible(t.layerId))
          .map((t) => (
            <AreaTagShape
              key={t.id}
              tag={t}
              fallbackPolygon={polygon}
              onSelect={() => pick({ kind: 'dimension', id: t.id, parentId: room.id }, false)}
              onDrag={activeTool === 'select' ? (patch) => updateAreaTag(room.id, t.id, patch) : undefined}
            />
          ))}
        {(room.leaders ?? [])
          .filter((n) => !n.hidden && layerViz.visible(n.layerId))
          .map((n) => (
          <LeaderNoteShape
            key={n.id}
            note={n}
            onSelect={() => wsSelect({ kind: 'comment', id: n.id, parentId: room.id })}
            onDrag={!publicViewerMode && activeTool === 'select' ? (patch) => updateLeader(room.id, n.id, patch) : undefined}
          />
        ))}
        {(room.lights ?? [])
          .filter((l) => !l.hidden)
          .map((l) => (
          <LightFixtureShape
            key={l.id}
            fixture={l}
            onSelect={() => pick({ kind: 'module', id: l.id, parentId: room.id }, false)}
            onDrag={!publicViewerMode && activeTool === 'select' && !l.panelMount ? (patch) => updateLight(room.id, l.id, patch) : undefined}
          />
        ))}
        {room.modules
          .filter((m) => !m.hidden && layerViz.visible(m.layerId))
          .map((mod) => (
          <ModuleShape
            key={mod.id}
            mod={mod}
            unitNumber={unitNumbers?.get(mod.id)}
            room={room}
            style={(room.moduleStyles ?? []).find((s) => s.moduleId === mod.id)}
            isSelected={
              mod.id === selectedModuleId ||
              mod.id === moduleIdFromWardrobePick ||
              isPlanEntitySelected('module', mod.id, room.id, wsSelection, selectionMulti)
            }
            onSelect={(shift) => {
              if (!shift) selectModule(mod.id);
              pick({ kind: 'module', id: mod.id, parentId: room.id }, shift);
              const workspace = useWorkspaceStore.getState();
              if (!publicViewerMode && viewerTool === 'select' && !zoomWindowActive &&
                  workspace.trayCollapsed &&
                  workspace.selectionMulti.some(item => item.kind === 'module' && item.id === mod.id && item.parentId === room.id)) {
                workspace.openPanel('inspector', { toggle: false });
              }
            }}
            onDragEnd={(p) => {
              const world = snap(p);
              const ms = (room.moduleStyles ?? []).find((s) => s.moduleId === mod.id);
              const placed = placeModule({
                desired: world,
                width: mod.width,
                depth: mod.depth,
                orientation: mod.orientation ?? 0,
                room,
                ignoreId: mod.id,
                gapMm: 0,
                candidateType: mod.type,
                candidateDoorStyle: ms?.doorStyle,
                moduleDoorStyles: buildDoorStyleMap(room),
              });
              updateModule(room.id, mod.id, {
                x: placed.x,
                y: placed.y,
                ...placementWarningsField(placed),
              });
            }}
            disabled={publicViewerMode || viewerTool !== 'select' || zoomWindowActive}
            moveActive={!publicViewerMode && viewerTool === 'move'}
          />
        ))}
        {(room.decor ?? []).map(item => {
          const outline = catalogFurnitureOutline(item);
          const movable = !publicViewerMode && activeTool === 'select' && !zoomWindowActive;
          return <Group key={item.id} name="catalog-furniture" x={item.position.x} y={item.position.y}
            listening={movable} draggable={movable}
            onClick={event => {
              event.cancelBubble = true;
              if (event.evt.button === 0) pick({ kind: 'decor', id: item.id, parentId: room.id }, event.evt.shiftKey);
            }}
            onTap={event => {
              event.cancelBubble = true;
              pick({ kind: 'decor', id: item.id, parentId: room.id });
            }}
            onDragStart={() => pick({ kind: 'decor', id: item.id, parentId: room.id })}
            onDragEnd={event => {
              const position = snap(event.target.position());
              updateDecor(room.id, item.id, { position });
              const saved = useDesignStore.getState().state.rooms.find(r => r.id === room.id)?.decor?.find(d => d.id === item.id);
              event.target.position(saved?.position ?? item.position);
            }}>
            {outline.length > 0
              ? <Line points={outline.flatMap(p => [p.x - item.position.x, p.y - item.position.y])} closed stroke="#634979" strokeWidth={1.5} strokeScaleEnabled={false} fill="rgba(150,115,170,0.13)" />
              : <Circle radius={25} stroke="#634979" strokeWidth={1} strokeScaleEnabled={false} />}
            {item.drawingNumber && <Text text={furnishingMark(item.drawingPrefix, item.drawingNumber)} fontSize={65} fill="#533765" />}
          </Group>;
        })}
        {showSnap && <SnapGuides />}
        {hudSnapBadge && (
          <PlanSnapChip
            x={hudSnapBadge.x}
            y={hudSnapBadge.y}
            kind={hudSnapBadge.kind as SnapKind}
            invScale={1 / Math.max(0.05, camera.scale)}
          />
        )}
        {zoomWindowWorld && (
          <Rect
            x={zoomWindowWorld.minX}
            y={zoomWindowWorld.minY}
            width={zoomWindowWorld.maxX - zoomWindowWorld.minX}
            height={zoomWindowWorld.maxY - zoomWindowWorld.minY}
            fill="rgba(34,197,94,0.12)"
            stroke="#22c55e"
            strokeWidth={8}
            dash={[32, 24]}
            listening={false}
          />
        )}
        {marqueeWorld && (
          <Rect
            x={marqueeWorld.minX}
            y={marqueeWorld.minY}
            width={marqueeWorld.maxX - marqueeWorld.minX}
            height={marqueeWorld.maxY - marqueeWorld.minY}
            fill="rgba(14,165,233,0.12)"
            stroke="#0ea5e9"
            strokeWidth={8}
            dash={[32, 24]}
            listening={false}
          />
        )}
        {handler?.renderOverlay && ctx ? handler.renderOverlay(ctx) : null}
      </Layer>

      {/* Filler / worktops, comment pins, constraints, section-plane chrome — one layer, z-order preserved */}
      <Layer>
        <FillerWorktopLayer roomId={room?.id ?? ''} />
        <CommentPinsLayer roomId={room?.id ?? ''} />
        <ConstraintsLayer roomId={room?.id ?? ''} />
        <SectionPlanesLayer roomId={room?.id ?? ''} scale={camera.scale} />
        <Group listening={false}>
          {presPeers
            .filter((p) => p.userId && p.userId !== myUserId && p.cursor)
            .map((p) => {
              const inv = 1 / Math.max(0.05, camera.scale);
              const label = p.name?.trim() || p.userId.slice(0, 6);
              return (
                <Group key={p.userId} x={p.cursor!.x} y={p.cursor!.y} listening={false}>
                  <Circle radius={40 * inv} fill="#a855f7" opacity={0.9} listening={false} />
                  <Text
                    y={-120 * inv}
                    text={label}
                    fontSize={22 * inv}
                    fill="#faf5ff"
                    padding={4 * inv}
                    listening={false}
                  />
                </Group>
              );
            })}
          {peerSelectionChips.map((p) => {
            const inv = 1 / Math.max(0.05, camera.scale);
            const width = Math.max(190, p.label.length * 10) * inv;
            const height = 34 * inv;
            return (
              <Group key={`${p.userId}-${p.kind}`} x={p.x} y={p.y - 120 * inv} listening={false}>
                <Rect
                  x={-width / 2}
                  y={-height / 2}
                  width={width}
                  height={height}
                  cornerRadius={10 * inv}
                  fill="rgba(126,34,206,0.92)"
                  stroke="#f5d0fe"
                  strokeWidth={1.5 * inv}
                  listening={false}
                />
                <Text
                  x={-width / 2 + 10 * inv}
                  y={-9 * inv}
                  text={p.label}
                  fontSize={16 * inv}
                  fill="#faf5ff"
                  listening={false}
                />
              </Group>
            );
          })}
        </Group>
      </Layer>
    </Stage>
    {!publicViewerMode && (activeTool === 'select' || activeTool === 'leader') && selectedNote && (
      <form key={selectedNote.id + selectedNote.text} className="absolute bottom-4 left-4 z-20 grid gap-2 rounded-md border bg-background p-3 shadow"
        onSubmit={event => {
          event.preventDefault();
          const text = String(new FormData(event.currentTarget).get('note') ?? '').trim();
          if (text) updateLeader(room.id, selectedNote.id, { text });
        }}>
        <label className="grid gap-1 text-xs">Installation note
          <textarea name="note" maxLength={500} required defaultValue={selectedNote.text} rows={3} className="rounded border p-1" />
        </label>
        <button type="submit" className="rounded border px-2 py-1 text-xs">Apply note</button>
      </form>
    )}
    {!publicViewerMode && activeTool === 'select' && selectionMulti.length <= 1 && wsSelection.parentId === room.id
      && (wsSelection.kind === 'door' || wsSelection.kind === 'window') && wsSelection.id && (
        <OpeningSetout key={wsSelection.id} room={room} id={wsSelection.id} kind={wsSelection.kind} {...{ worldToScreen, width, height }} />
      )}
    {totalJaaliHolesInRoom(room) > 0 ? (
      <div className="pointer-events-none absolute bottom-3 left-3 z-10 rounded-md border border-sky-500/40 bg-sky-950/80 px-2 py-1 text-[10px] font-mono text-sky-200">
        {totalJaaliHolesInRoom(room)} jaali holes
      </div>
    ) : null}
    <PlanChrome scale={camera.scale} room={room} />
    </div>
  );
}

/**
 * Persisted section planes for the active room. Drawn as a dashed
 * cyan line with chevron arrows on the view-direction side and the
 * section label printed near the midpoint. Clicking flips the
 * `viewDirection` so designers can re-aim a cut without retyping.
 */
function SectionPlanesLayer({ roomId, scale }: { roomId: string; scale: number }) {
  const room = useDesignStore((s) => s.state.rooms.find((r) => r.id === roomId));
  const updateSectionPlane = useDesignStore((s) => s.updateSectionPlane);
  const removeSectionPlane = useDesignStore((s) => s.removeSectionPlane);
  if (!room) return null;
  const planes = (room.sectionPlanes ?? []).filter((sp) => !sp.hidden);
  if (planes.length === 0) return null;
  return (
    <>
      {planes.map((sp) => {
        const dx = sp.end.x - sp.start.x;
        const dy = sp.end.y - sp.start.y;
        const len = Math.hypot(dx, dy) || 1;
        const sign = sp.viewDirection === 'right' ? 1 : -1;
        const nx = (dy / len) * sign;
        const ny = (-dx / len) * sign;
        const midX = (sp.start.x + sp.end.x) / 2;
        const midY = (sp.start.y + sp.end.y) / 2;
        const arrowEnd = { x: midX + nx * 600, y: midY + ny * 600 };
        return (
          <Group key={sp.id}>
            <Line
              points={[sp.start.x, sp.start.y, sp.end.x, sp.end.y]}
              stroke="#0891b2"
              strokeWidth={14}
              hitStrokeWidth={Math.max(14, 10 / scale)}
              dash={[120, 60, 30, 60]}
              onClick={(e) => {
                e.cancelBubble = true;
                updateSectionPlane(roomId, sp.id, {
                  viewDirection: sp.viewDirection === 'right' ? 'left' : 'right',
                });
              }}
              onDblClick={(e) => {
                e.cancelBubble = true;
                if (window.confirm(`Remove ${sp.label ?? 'section'}?`)) removeSectionPlane(roomId, sp.id);
              }}
            />
            <Line
              points={[midX, midY, arrowEnd.x, arrowEnd.y]}
              stroke="#0891b2"
              strokeWidth={10}
              listening={false}
            />
            <Circle x={arrowEnd.x} y={arrowEnd.y} radius={36} fill="#0891b2" listening={false} />
            <Text
              x={midX - 200}
              y={midY - nx * 0 - ny * 80 - 60}
              width={400}
              align="center"
              text={sp.label ?? 'Section'}
              fontSize={90}
              fill="#0e7490"
              listening={false}
            />
          </Group>
        );
      })}
    </>
  );
}

/**
 * Selectable plan-space outlines for fillers and worktops. Each filler
 * draws as a slim hashed rect; each worktop traces its polygon. Both
 * forward clicks to the workspace inspector via `select`.
 */
function FillerWorktopLayer({ roomId }: { roomId: string }) {
  const room = useDesignStore((s) => s.state.rooms.find((r) => r.id === roomId));
  const select = useWorkspaceStore((s) => s.select);
  const selection = useWorkspaceStore((s) => s.selection);
  if (!room) return null;
  const fillers = (room.fillers ?? []).filter((f) => !f.hidden);
  const worktops = (room.worktops ?? []).filter((w) => !w.hidden);
  if (fillers.length === 0 && worktops.length === 0) return null;
  return (
    <>
      {fillers.map((f) => {
        const active = selection.kind === 'filler' && selection.id === f.id;
        return (
          <Group
            key={f.id}
            x={f.position.x}
            y={f.position.y}
            rotation={f.orientation}
            onClick={(e) => {
              e.cancelBubble = true;
              select({ kind: 'filler', id: f.id, parentId: roomId });
            }}
            onTap={(e) => {
              e.cancelBubble = true;
              select({ kind: 'filler', id: f.id, parentId: roomId });
            }}
          >
            <Rect
              width={f.width}
              height={f.depth}
              fill={active ? 'rgba(34,197,94,0.35)' : 'rgba(34,197,94,0.18)'}
              stroke={active ? '#15803d' : '#22c55e'}
              strokeWidth={active ? 18 : 10}
              dash={[40, 25]}
            />
          </Group>
        );
      })}
      {worktops.map((w) => {
        const active = selection.kind === 'worktop' && selection.id === w.id;
        const pts = w.polygon.flatMap((p) => [p.x, p.y]);
        return (
          <Group key={w.id}>
            <Line
              points={pts}
              closed
              fill={active ? 'rgba(56,189,248,0.25)' : 'rgba(56,189,248,0.12)'}
              stroke={active ? '#0369a1' : '#0284c7'}
              strokeWidth={active ? 18 : 10}
              onClick={(e) => {
                e.cancelBubble = true;
                select({ kind: 'worktop', id: w.id, parentId: roomId });
              }}
              onTap={(e) => {
                e.cancelBubble = true;
                select({ kind: 'worktop', id: w.id, parentId: roomId });
              }}
            />
            {(w.cutouts ?? []).map((ring, index) => (
              <Line
                key={`${w.id}-cut-${index}`}
                points={ring.flatMap((p) => [p.x, p.y])}
                closed
                fill="rgba(248,250,252,0.92)"
                stroke="#0369a1"
                strokeWidth={8}
                listening={false}
              />
            ))}
          </Group>
        );
      })}
    </>
  );
}

/**
 * Comment pins anchored to a world point on the floor plan. Pulls the
 * server-backed comment list for the open design and renders a small
 * teal bubble with the comment number at each (x,y) anchor in the
 * active room. Resolved comments fade to grey. Click selects the thread and
 * restores the saved camera when present; double-click toggles resolved.
 */
function CommentPinsLayer({ roomId }: { roomId: string }) {
  const designId = useOptionalDesignId();
  const list = useComments(designId);
  const patch = usePatchComment();
  const wsSelect = useWorkspaceStore((s) => s.select);
  const openPanel = useWorkspaceStore((s) => s.openPanel);
  const room = useDesignStore((s) => s.state.rooms.find((r) => r.id === roomId));
  if (!designId || !roomId || !room) return null;
  const comments = list.data ?? [];
  const items: Array<{
    id: string;
    x: number;
    y: number;
    resolved: boolean;
    cameraJson?: string;
  }> = [];
  for (const c of comments) {
    if (c.anchorRoomId !== roomId) continue;
    if (c.anchorModuleId) {
      const m = room.modules.find((mod) => mod.id === c.anchorModuleId);
      if (!m) continue;
      items.push({
        id: c.id,
        x: m.x + m.width / 2,
        y: m.y + m.depth / 2,
        resolved: c.resolved,
        cameraJson: c.cameraJson,
      });
    } else if (typeof c.anchorX === 'number' && typeof c.anchorY === 'number') {
      items.push({
        id: c.id,
        x: c.anchorX,
        y: c.anchorY,
        resolved: c.resolved,
        cameraJson: c.cameraJson,
      });
    }
  }
  const focusComment = (commentId: string) => {
    openPanel('comments', { toggle: false });
    wsSelect({ kind: 'comment', id: commentId, parentId: roomId });
  };
  const restoreCamera = (cameraJson?: string) => {
    if (!cameraJson) return;
    try {
      applyCameraBookmark(JSON.parse(cameraJson) as CameraBookmark);
    } catch {
      /* ignore malformed */
    }
  };
  if (items.length === 0) return null;
  return (
    <>
      {items.map((c, i) => {
        const fill = c.resolved ? '#94a3b8' : '#0d9488';
        return (
          <Group
            key={c.id}
            x={c.x}
            y={c.y}
            onClick={(e) => {
              e.cancelBubble = true;
              focusComment(c.id);
              restoreCamera(c.cameraJson);
            }}
            onDblClick={(e) => {
              e.cancelBubble = true;
              patch.mutate({ id: c.id, designId: designId, resolved: !c.resolved });
            }}
            onTap={(e) => {
              e.cancelBubble = true;
              focusComment(c.id);
              restoreCamera(c.cameraJson);
            }}
          >
            <Circle radius={120} fill={fill} stroke="#fff" strokeWidth={20} />
            <Text
              x={-120}
              y={-60}
              width={240}
              align="center"
              text={`${i + 1}`}
              fontSize={140}
              fill="#fff"
              listening={false}
            />
          </Group>
        );
      })}
    </>
  );
}

/**
 * Fixed-position screen-space overlay drawn on top of the canvas. Renders
 * a north arrow (snapped to `state.sun.northRotationDeg` when present)
 * and a metric scale bar that stays accurate while the user pans/zooms.
 *
 * The component reads the design's north rotation directly from the
 * design store so it follows whatever the user picked in the daylight
 * controls — keeping the plan badge in lockstep with the 3D sun study.
 */
function PlanChrome({ scale, room }: { scale: number; room: Space }) {
  const northDeg = useDesignStore((s) => s.state.sun?.northRotationDeg ?? 0);
  const displayUnit = useWorkspace((s) => s.displayLengthUnit);
  const activeTool = useWorkspace((s) => s.activeTool);
  // Choose a clean scale-bar length that's roughly 80px on screen.
  // We pick the largest 1-2-5 round value of mm whose pixel width <= 120.
  const targetPx = 120;
  const mmFor80px = targetPx / scale;
  const niceMm = niceRound125(mmFor80px);
  const px = niceMm * scale;
  const label = formatLengthMmCompact(niceMm, displayUnit);
  return (
    <div
      data-testid="plan-chrome"
      style={{
        position: 'absolute',
        right: 16,
        top: 16,
        pointerEvents: 'none',
        display: 'flex',
        gap: 12,
        alignItems: 'flex-start',
        flexWrap: 'wrap',
        justifyContent: 'flex-end',
        maxWidth: 'calc(100% - 32px)',
      }}
    >
      <RoomAreaLabel room={room} />
      {/* Scale bar */}
      <div
        style={{
          background: 'rgba(15,18,18,0.6)',
          color: '#f8fafc',
          padding: '6px 10px 4px',
          borderRadius: 6,
          fontSize: 11,
          textAlign: 'center',
          minWidth: px + 20,
        }}
      >
        <svg width={px} height={10} style={{ display: 'block', margin: '0 auto 2px' }}>
          <rect x={0} y={3} width={px / 2} height={4} fill="#f8fafc" />
          <rect x={px / 2} y={3} width={px / 2} height={4} fill="none" stroke="#f8fafc" strokeWidth={1} />
        </svg>
        {label}
      </div>
      {/* North arrow */}
      <div
        style={{
          background: 'rgba(15,18,18,0.6)',
          padding: 8,
          borderRadius: '50%',
        }}
      >
        <svg width={36} height={36} viewBox="-20 -20 40 40">
          <g transform={`rotate(${-northDeg})`}>
            <polygon points="0,-15 5,8 0,4 -5,8" fill="#f8fafc" />
            <text y={-3} textAnchor="middle" fontSize={9} fill="#0f172a" fontWeight="bold">N</text>
          </g>
        </svg>
      </div>
      {activeTool === 'measure' && (
        <div
          style={{
            background: 'rgba(15,18,18,0.75)',
            color: '#f8fafc',
            padding: '6px 10px',
            borderRadius: 6,
            fontSize: 10,
            maxWidth: 200,
            lineHeight: 1.35,
          }}
        >
          Quick measure: first click anchor · second click completes (or pick near anchor to cancel)
        </div>
      )}
    </div>
  );
}

function niceRound125(value: number): number {
  if (value <= 0) return 1;
  const exp = Math.floor(Math.log10(value));
  const base = Math.pow(10, exp);
  const m = value / base;
  if (m < 1.5) return 1 * base;
  if (m < 3.5) return 2 * base;
  if (m < 7.5) return 5 * base;
  return 10 * base;
}

function formatAreaM2(value: number): string {
  const rounded = Math.round(value * 10000) / 10000;
  const [whole, frac = ''] = rounded.toFixed(4).split('.');
  const trimmed = frac.replace(/0+$/, '');
  return `${whole}.${trimmed.padEnd(2, '0')}`;
}

function RoomAreaLabel({ room }: { room: Space }) {
  const areas = roomFaceAreas(room);
  if (!areas) return null;
  return (
    <div className="max-w-full rounded-md border border-[color:var(--ws-overlay-border)] bg-[color:var(--card)] px-2 py-1 text-[11px] leading-tight shadow-sm">
      <div className="break-words font-semibold">{room.name}</div>
      <div>Centreline {formatAreaM2(areas.centrelineM2)} m²</div>
      <div>Inside {formatAreaM2(areas.insideM2)} m²</div>
    </div>
  );
}

function RoomFill({ polygon }: { polygon: { x: number; y: number }[] }) {
  if (polygon.length < 3) return null;
  const points: number[] = [];
  for (const p of polygon) {
    points.push(p.x, p.y);
  }
  return <Line points={points} closed fill="rgba(15,18,18,0.04)" listening={false} />;
}

function WallShape({
  wall,
  selectable,
  isSelected,
  onSelect,
}: {
  wall: Wall;
  selectable: boolean;
  isSelected: boolean;
  onSelect: (shiftKey: boolean) => void;
}) {
  const baseWidth = Math.max(50, wall.thickness);
  // A generous hit area makes thin walls easy to click without enlarging
  // their visible stroke. Konva's `hitStrokeWidth` is in screen-pixels
  // post-camera, so 220mm at world scale is plenty without being grabby.
  return (
    <Line
      name={qaPlanNodeName('wall', wall.id)}
      points={[wall.start.x, wall.start.y, wall.end.x, wall.end.y]}
      stroke={isSelected ? '#2563eb' : '#1f2937'}
      strokeWidth={baseWidth}
      hitStrokeWidth={Math.max(baseWidth, 220)}
      lineCap="round"
      listening={selectable}
      onClick={(e) => {
        if (!selectable) return;
        e.cancelBubble = true;
        onSelect(Boolean(e.evt.shiftKey));
      }}
      onTap={(e) => {
        if (!selectable) return;
        e.cancelBubble = true;
        onSelect(false);
      }}
      onMouseEnter={(e) => {
        if (!selectable) return;
        const stage = e.target.getStage();
        if (stage) stage.container().style.cursor = 'pointer';
      }}
      onMouseLeave={(e) => {
        if (!selectable) return;
        const stage = e.target.getStage();
        if (stage) stage.container().style.cursor = '';
      }}
    />
  );
}

function DoorShape({
  roomWalls,
  door,
  wall,
  onSelect,
}: {
  roomWalls: Wall[];
  door: Door;
  wall: Wall | undefined;
  onSelect: (shiftKey: boolean) => void;
}) {
  if (!wall) return null;
  const mid = wallPointAtDistance(wall, door.position + door.width / 2);
  const cx = mid.x;
  const cy = mid.y;
  const angle = (mid.tangent * 180) / Math.PI;
  const thickness = (door.thickness ?? 40) + 60;
  const swing = doorSwingGeometry(door, wall, roomWalls);
  const local = (p: {x: number; y: number}) => {
    const dx = p.x - cx, dy = p.y - cy;
    return [dx * Math.cos(mid.tangent) + dy * Math.sin(mid.tangent), -dx * Math.sin(mid.tangent) + dy * Math.cos(mid.tangent)];
  };
  return (
    <Group
      name={qaPlanNodeName('door', door.id)}
      x={cx}
      y={cy}
      rotation={angle}
      onClick={(e) => {
        e.cancelBubble = true;
        onSelect(Boolean(e.evt.shiftKey));
      }}
      onTap={(e) => {
        e.cancelBubble = true;
        onSelect(false);
      }}
    >
      <Rect
        x={-door.width / 2}
        y={-thickness / 2}
        width={door.width}
        height={thickness}
        fill="#fef9c3"
        stroke="#a16207"
        strokeWidth={20}
      />
      <Line points={[...local(swing.hinge), ...local(swing.tip)]} stroke="#a16207" strokeWidth={14} />
      <Line points={swing.arc.flatMap(local)} stroke="#a16207" strokeWidth={8} dash={[40, 30]} />
    </Group>
  );
}

function WindowShape({
  opening,
  wall,
  onSelect,
}: {
  opening: WindowOpening;
  wall: Wall | undefined;
  onSelect: (shiftKey: boolean) => void;
}) {
  if (!wall) return null;
  const mid = wallPointAtDistance(wall, opening.position + opening.width / 2);
  const cx = mid.x;
  const cy = mid.y;
  const angle = (mid.tangent * 180) / Math.PI;
  return (
    <Group
      name={qaPlanNodeName('window', opening.id)}
      x={cx}
      y={cy}
      rotation={angle}
      onClick={(e) => {
        e.cancelBubble = true;
        onSelect(Boolean(e.evt.shiftKey));
      }}
      onTap={(e) => {
        e.cancelBubble = true;
        onSelect(false);
      }}
    >
      <Rect
        x={-opening.width / 2}
        y={-50}
        width={opening.width}
        height={100}
        fill="#dbeafe"
        stroke="#1d4ed8"
        strokeWidth={15}
      />
      <Line
        points={[-opening.width / 2, 0, opening.width / 2, 0]}
        stroke="#1d4ed8"
        strokeWidth={6}
      />
    </Group>
  );
}

function DimensionShape({
  dim,
  isSelected,
  onSelect,
}: {
  dim: Dimension;
  isSelected?: boolean;
  onSelect: (shiftKey: boolean) => void;
}) {
  const displayUnit = useWorkspace((s) => s.displayLengthUnit);
  const line = dimensionEndpoints(dim);
  if (!line) return null;
  const { start: { x: sx, y: sy }, end: { x: ex, y: ey }, length: len } = line;
  const cx = (sx + ex) / 2;
  const cy = (sy + ey) / 2;
  const stroke = isSelected ? '#0284c7' : '#475569';
  const sw = isSelected ? 14 : 6;
  const swMain = isSelected ? 18 : 8;
  return (
    <Group
      name={qaPlanNodeName('dimension', dim.id)}
      onClick={(e) => {
        e.cancelBubble = true;
        onSelect(Boolean(e.evt.shiftKey));
      }}
      onTap={(e) => {
        e.cancelBubble = true;
        onSelect(false);
      }}
    >
      <Line points={[dim.start.x, dim.start.y, sx, sy]} stroke={stroke} strokeWidth={sw} />
      <Line points={[dim.end.x, dim.end.y, ex, ey]} stroke={stroke} strokeWidth={sw} />
      <Line points={[sx, sy, ex, ey]} stroke={stroke} strokeWidth={swMain} />
      <Text
        x={cx}
        y={cy - 80}
        text={dim.label ?? formatLengthMmCompact(len, displayUnit)}
        fontSize={120}
        fill="#1e293b"
      />
    </Group>
  );
}

function ColumnShape({
  col,
  onSelect,
}: {
  col: Column;
  onSelect: (shiftKey: boolean) => void;
}) {
  return (
    <Group
      onClick={(e) => {
        e.cancelBubble = true;
        onSelect(Boolean(e.evt.shiftKey));
      }}
      onTap={(e) => {
        e.cancelBubble = true;
        onSelect(false);
      }}
    >
      <Rect
        x={col.x}
        y={col.y}
        width={col.width}
        height={col.depth}
        fill="#94a3b8"
        stroke="#1e293b"
        strokeWidth={20}
      />
      {/* Diagonal hatching to mark structural element */}
      <Line
        points={[col.x, col.y, col.x + col.width, col.y + col.depth]}
        stroke="#1e293b"
        strokeWidth={10}
        listening={false}
      />
      <Line
        points={[col.x + col.width, col.y, col.x, col.y + col.depth]}
        stroke="#1e293b"
        strokeWidth={10}
        listening={false}
      />
    </Group>
  );
}

function BeamShape({
  beam,
  onSelect,
}: {
  beam: Beam;
  onSelect: (shiftKey: boolean) => void;
}) {
  return (
    <Group
      onClick={(e) => {
        e.cancelBubble = true;
        onSelect(Boolean(e.evt.shiftKey));
      }}
      onTap={(e) => {
        e.cancelBubble = true;
        onSelect(false);
      }}
    >
      <Line
        points={[beam.start.x, beam.start.y, beam.end.x, beam.end.y]}
        stroke="#7c3aed"
        strokeWidth={Math.max(40, beam.width)}
        dash={[120, 80]}
        opacity={0.55}
        lineCap="round"
      />
    </Group>
  );
}

function ModuleShape({
  mod,
  unitNumber,
  room,
  style,
  isSelected,
  onSelect,
  onDragEnd,
  disabled,
  moveActive,
}: {
  mod: Module;
  unitNumber?: number;
  room: Space;
  style?: ModuleStyle;
  isSelected: boolean;
  onSelect: (shiftKey: boolean) => void;
  onDragEnd: (p: { x: number; y: number }) => void;
  disabled?: boolean;
  moveActive: boolean;
}) {
  const upperBand = planElevationBand(mod.type) === 'upper';
  const inset = upperBand ? UPPER_BAND_PLAN_INSET_MM : 0;
  const lExt = lCornerExtents(mod);
  const outlinePoints = localModuleOutline(mod);
  const selectMoveTarget = () => {
    if (moveActive && !isMoveToolPlacing() &&
      (!isSelected || useWorkspaceStore.getState().selectionMulti.length === 0)) onSelect(false);
  };

  return (
    <Group
      name={qaPlanNodeName('module', mod.id)}
      x={mod.x}
      y={mod.y}
      rotation={mod.orientation ?? 0}
      draggable={!disabled && !moveActive}
      onMouseDown={(e) => { if (e.evt.button === 0) selectMoveTarget(); }}
      onTouchStart={selectMoveTarget}
      onClick={(e) => {
        e.cancelBubble = true;
        if (!moveActive) onSelect(Boolean(e.evt.shiftKey));
      }}
      onTap={(e) => {
        e.cancelBubble = true;
        if (!moveActive) onSelect(false);
      }}
      onDragEnd={(e) => {
        const node = e.target as Konva.Group;
        onDragEnd({ x: node.x(), y: node.y() });
      }}
    >
      {outlinePoints ? (
        <Line
          points={outlinePoints}
          closed
          fill={isSelected ? 'rgba(0,143,163,0.18)' : '#fff7ed'}
          stroke={isSelected ? '#008fa3' : '#9a8866'}
          strokeWidth={isSelected ? 30 : 15}
        />
      ) : (
        <Rect
          x={inset}
          y={inset}
          width={Math.max(0, mod.width - inset * 2)}
          height={Math.max(0, mod.depth - inset * 2)}
          fill={isSelected ? 'rgba(0,143,163,0.18)' : upperBand ? 'rgba(255,247,237,0.55)' : '#fff7ed'}
          stroke={isSelected ? '#008fa3' : upperBand ? '#6366f1' : '#9a8866'}
          strokeWidth={isSelected ? 30 : 15}
          dash={upperBand ? [50, 35] : undefined}
          cornerRadius={20}
        />
      )}
      {style?.toeKick && style.toeKick.enabled !== false && !outlinePoints && (
        <Line
          points={[
            0,
            mod.depth - (style.toeKick.depth ?? 60),
            mod.width,
            mod.depth - (style.toeKick.depth ?? 60),
          ]}
          stroke="#1f2937"
          strokeWidth={6}
          dash={[40, 25]}
          listening={false}
        />
      )}
      {!outlinePoints && <ModuleDoorSwings mod={mod} style={style} />}
      <ModuleJaaliPlanGlyphs mod={mod} room={room} />
      <Text
        x={40}
        y={40}
        width={Math.max(1, (lExt?.spanX ?? mod.width) - 70)}
        wrap="none"
        text={`${unitNumber && mod.type !== 'massing' ? drawingUnitLabel(unitNumber) : mod.type}\n${lExt ? lExt.spanX : mod.width}×${lExt ? lExt.spanY : mod.depth}`}
        fontSize={Math.min(90, Math.max(15, ((lExt?.spanX ?? mod.width) - 70) / 5))}
        fill="#1f2937"
        listening={false}
      />
    </Group>
  );
}

/**
 * Plan-view door-swing glyph for cabinet modules. Reads `ModuleStyle` and
 * paints a quarter-circle arc per leaf, hinge on the outer edge, swing
 * pointing into the room (front face, +y in module-local space). For
 * `open` shelving we draw a dashed front-face line instead so the cabinet
 * still reads as having a face.
 */
function ModuleDoorSwings({ mod, style }: { mod: Module; style?: ModuleStyle }) {
  const { width, depth } = mod;
  const panels = useMemo(() => panelsOf(mod, undefined, { style }), [mod, style]);
  const fronts = panels.filter(p => p.frontKey);
  const partitions = mod.backJoint ? panels.filter(p => p.id.startsWith(mod.id + '-joint-partition-')) : [];
  const reveal = style?.revealMm ?? SHUTTER_GAP_MM;
  if (style?.doorStyle === 'open') {
    return (
      <Line
        points={[reveal, depth - reveal, width - reveal, depth - reveal]}
        stroke="#9a8866"
        strokeWidth={12}
        dash={[60, 40]}
        listening={false}
      />
    );
  }
  if (!fronts.length) return null;
  const stroke = style?.doorStyle === 'glass' ? '#0ea5e9' : '#9a8866';
  return (
    <>
      {partitions.map(partition => <Rect key={partition.id} x={(width - partition.boxSize[0]) / 2 + partition.origin[0]}
        y={(depth - partition.boxSize[2]) / 2 + partition.origin[2]}
        width={partition.boxSize[0]} height={partition.boxSize[2]} fill={stroke} listening={false} />)}
      {fronts.map((panel, i) => {
        const leaf = style?.leaves?.[i];
        const leafW = panel.boxSize[0];
        const xStart = width / 2 + panel.origin[0] - leafW / 2;
        if (panel.frontKey?.startsWith('sliding-')) {
          const trackY = depth / 2 + panel.origin[2];
          return <Line key={panel.frontKey} points={[xStart, trackY, xStart + leafW, trackY]}
            stroke={stroke} strokeWidth={panel.boxSize[2]} listening={false} />;
        }
        if (panel.role === 'drawer-front' || leaf?.isDrawer || leaf?.shutterSystemSku === 'SYS-SLIDING' ||
            leaf?.hingeSide === 'top' || leaf?.hingeSide === 'bottom') {
          const yLine = depth - reveal - 30;
          return (
            <Line
              key={`drawer-${i}`}
              points={[xStart + 30, yLine, xStart + leafW - 30, yLine]}
              stroke={stroke}
              strokeWidth={14}
              listening={false}
            />
          );
        }
        // Pick hinge side: per-leaf override > auto (outer edges).
        const hingeOnLeft = !rightHandHinge(leaf?.hingeSide, i);
        const x = hingeOnLeft ? xStart : xStart + leafW;
        const rotation = hingeOnLeft ? 0 : 90;
        return (
          <Arc
            key={i}
            x={x}
            y={depth - reveal}
            innerRadius={Math.max(0, leafW - 5)}
            outerRadius={leafW + 5}
            angle={90}
            rotation={rotation}
            fill={stroke}
            opacity={0.55}
            listening={false}
          />
        );
      })}
      {/* Door leaf face line (the closed-door state) */}
      <Line
        points={[reveal, depth - reveal, width - reveal, depth - reveal]}
        stroke={stroke}
        strokeWidth={10}
        listening={false}
      />
    </>
  );
}

function BackgroundLayer({ bg }: { bg: BackgroundTrace }) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    let cancelled = false;
    const el = new window.Image();
    el.decoding = 'async';
    el.onload = () => {
      if (!cancelled) setImg(el);
    };
    el.onerror = () => {
      if (!cancelled) setImg(null);
    };
    el.src = bg.src;
    return () => {
      cancelled = true;
    };
  }, [bg.src]);
  if (!img) return null;
  return (
    <KonvaImage
      image={img}
      x={bg.x}
      y={bg.y}
      width={bg.widthMm}
      height={bg.heightMm}
      rotation={bg.rotation ?? 0}
      opacity={bg.opacity}
      listening={false}
    />
  );
}
