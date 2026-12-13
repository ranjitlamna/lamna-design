import { BUILTIN_SUPPLY_CATALOG, componentFittingIssue, componentFittingOptions, drawerSystemFamilies, fittingRef, hingeCountForHeightMm, hingeFamilies, isSlidingWardrobe, panelFinishKey, panelInnerFace, panelsOf, resolveDrawerRunner, resolveDrawerSystem, resolveHingeSku, runnerFamilies, supplierHingeArticle, withWidthMatchedBottle } from '@lamna/parametric';
import { coveLightsFromPolygon, isCoveLightId, syncCoveLights } from '../lib/falseCeilingOps';
import { sharedHistoryPatch } from '../lib/sharedHistory';
import { panelPhotoAnchor, roomFrontGrain } from '@lamna/parametric';
import { falseCeilingPolygon, falseCeilingHeightMm, hasManagedCeilingCove } from '@lamna/parametric';
import { evaluateModuleCsgOps } from '../lib/csgEntityEval';
import { buildJaaliSweepsAndOps, type JaaliApplyParams } from '../lib/jaaliApply';
import { bufferGeometryToImportMesh, importMeshToBufferGeometry } from '../lib/meshPushPull';
import { resizedSketchProfile } from '../lib/sketch3dMassing';
import { scaleGeometryToDimensions } from '../lib/meshEdit';
import { DEFAULT_SHUTTER_CORE, defaultProjectCarcaseCore } from '@lamna/types';
import type { CsgEntityRef, CsgOp } from '@lamna/types';
import { create, useStore } from 'zustand';
import { cutoutFitError, drawingUnitNumbers, drawingWallIndices, openingPlacementError, recordApplianceReferences, recordLightReferences, recordOpeningTypeNumbers, recordRoomOpeningNumbers, recordDrawingReferences, sheetScheduleKey, withDefaultDoorLever } from '@lamna/parametric';
import type { ProjectSheet } from '@lamna/types';
import { toast } from 'sonner';
import { autoDimensionRoom, identifyLegacyDimensions, replaceGeneratedDimensions, buildWorktopFromModules, closeJoint, translateCabinetsWithWorktops, lockDimsSatisfied, namedBoardCore, rebuildMeasuredWallDimensions, refreshLinkedWorktops, sampleSpline, solveCassowary } from '@lamna/parametric';
import { newId } from '../lib/ids';
import { refreshTaskStripMounts } from '../lib/placeCatalogLight';
import { applyConnectedWallEdit, splitPartition } from '../lib/sharedPartition';
import { cloneBuilding as cloneBuildingData } from '../lib/hierarchyOps';
import { temporal } from 'zundo';
import { useWorkspaceStore } from './workspace.store';
import { immer } from 'zustand/middleware/immer';
import { current, produce, type WritableDraft } from 'immer';
import type { TemporalState } from 'zundo';
import type {
  AngularDimension,
  AreaTag,
  BackgroundTrace,
  Beam,
  Building,
  CameraBookmark,
  DesignTour,
  Column,
  Constraint,
  DecorInstance,
  DesignState,
  DraftEntity,
  Dimension,
  DimStyle,
  Door,
  Filler,
  FalseCeiling,
  Floor,
  FloorTiling,
  Layer,
  LayerSet,
  LaminateSample,
  LeaderNote,
  LightFixture,
  MachineProfile,
  MfgRule,
  Module,
  ModuleFinish,
  ModuleStyle,
  PanelSheen,
  Roof,
  SectionPlane,
  Sheet,
  Slab,
  Space,
  Stair,
  Sun,
  SweepSolid,
  World,
  Wall,
  WallPaintSheen,
  WallTreatment,
  WardrobeInternal,
  WindowOpening,
  Workscope,
  Worktop,
} from '@lamna/types';
import { DEFAULT_LAYERS, withoutDeletedRooms } from '@lamna/types';
import {
  clearPlanHiddenInRoom,
  hidePlanKeysInRoom,
  isolatePlanInRoom,
} from '../lib/planEntityHide';
import { wallTreatmentIsEmpty } from '../lib/wallTreatmentMask';
import { refitLinkedWorktopElevations, refrigeratorWorktopConflicts, worktopMountedDecorElevations } from '@lamna/parametric';

const HISTORY_LIMIT = 30;

/**
 * The editor treats `state.rooms` as the active floor. A file that only
 * stored rooms under `floors[].rooms` would otherwise open with no room.
 * Designs that already have top-level rooms are left alone.
 */
export function adoptActiveFloorRooms(state: DesignState): DesignState {
  const floors = state.floors;
  if (!floors || floors.length === 0) return state;
  const active = floors.find((f) => f.id === state.activeFloorId) ?? floors[0]!;
  const top = state.rooms ?? [];
  if (top.length > 0) {
    if (state.activeFloorId) return state;
    return { ...state, activeFloorId: active.id };
  }
  const nested = active.rooms ?? [];
  if (nested.length === 0) {
    if (state.activeFloorId) return state;
    return { ...state, activeFloorId: active.id };
  }
  return {
    ...state,
    activeFloorId: state.activeFloorId ?? active.id,
    rooms: nested,
  };
}

function ensureFloors(s: { state: DesignState }): void {
  if (s.state.floors && s.state.floors.length > 0) return;
  s.state.floors = [
    {
      id: 'floor-ground',
      name: 'Ground',
      elevation: 0,
      height: 2700,
      rooms: s.state.rooms,
    },
  ];
  s.state.activeFloorId = 'floor-ground';
}

function snapshotActiveBuilding(s: { state: DesignState }): void {
  if (!s.state.buildings) return;
  const current = s.state.buildings.find((b) => b.id === s.state.activeBuildingId);
  if (!current) return;
  if (s.state.floors) {
    const activeFloor = s.state.floors.find((f) => f.id === s.state.activeFloorId);
    if (activeFloor) activeFloor.rooms = s.state.rooms;
    current.floors = s.state.floors;
  }
}

export interface DesignStore {
  /** Monotonic counter incremented on every tracked mutation. O(1) equality. */
  revision: number;
  state: DesignState;
  selectedModuleId: string | null;
  selectedRoomId: string | null;
  /** Last revision that was successfully saved to the server. */
  lastSavedRevision: number;
  /** Server-side revision (ETag) for optimistic concurrency. */
  serverRevision: number;
  /** A server copy that arrived while this tab still had unsaved edits. */
  pendingServerRevision: number | null;
  pendingServerState: DesignState | null;
  applyPendingServerState: () => void;
  /** Hard freeze while the file is locked for review or print. Not the advisory edit lock. */
  workflowLocked: boolean;
  setWorkflowLocked: (locked: boolean) => void;
  setState: (next: DesignState, opts?: { resetHistory?: boolean }) => void;
  hydrateFromServer: (state: DesignState, serverRevision: number) => void;
  /** Remote Yjs room LWW (D8). Skips when JSON already matches. */
  applyCollabRoom: (room: Space, floorId?: string) => void;
  /** Remote Yjs floor LWW (F1). Keeps local `rooms[]`. */
  applyCollabFloor: (floor: Omit<Floor, 'rooms'>) => void;
  /** Remote Yjs building LWW (F1). Keeps local nested `floors[]`. */
  applyCollabBuilding: (building: Omit<Building, 'floors'>) => void;
  markSaved: (serverRevision: number, savedClientRevision: number) => void;
  /** Replace the open file with a browser draft that never reached the server. */
  restoreUnsavedDraft: (state: DesignState) => void;
  hasUnsavedChanges: () => boolean;
  selectModule: (id: string | null) => void;
  selectRoom: (id: string | null) => void;
  projectSettings?: import('@lamna/types').ProjectSettings;
  addRoom: (room: Space) => void;
  removeRoom: (id: string) => void;
  renameRoom: (id: string, name: string) => void;
  setRoomSetoutDatum: (id: string, datum: Space['setoutDatum']) => void;
  setRoomCategory: (id: string, category: NonNullable<Space['category']> | undefined) => void;
  setKwPrefs: (
    category: 'kitchen' | 'wardrobe',
    patch: Partial<NonNullable<DesignState['kwPrefs']>[number]> | null
  ) => void;
  setRoomRenderSetup: (id: string, setup: NonNullable<Space['renderSetup']>) => void;
  setRoomIbl: (id: string, ibl: Space['ibl']) => void;
  setRoomFloorFinish: (id: string, floorFinishId: string | undefined, name?: string) => void;
  setRoomFloorFinishRepeat: (id: string, repeat: Space['floorFinishRepeat']) => void;
  setRoomFloorFinishSheen: (id: string, sheen: Space['floorFinishSheen']) => void;
  setRoomFloorFinishMirror: (id: string, mirror: boolean) => void;
  setRoomWallSkirting: (id: string, skirting: Space['wallSkirting']) => void;
  setRoomStructurePaint: (id: string, color: Space['structurePaintColor']) => void;
  setRoomCeilingPaint: (id: string, color: Space['ceilingPaintColor']) => void;
  setRoomWindowFrameColor: (id: string, color: Space['windowFrameColor']) => void;
  setRoomWindowFrameSheen: (id: string, sheen: Space['windowFrameSheen']) => void;
  setRoomServicePoints: (id: string, points: NonNullable<Space['servicePoints']>) => void;
  addModule: (roomId: string, module: Module) => void;
  /** BI-X3 deepen — batch-add AI modules in one undo step. */
  applyAiModules: (entries: Array<{ roomId: string; module: Module }>) => void;
  applyAiWalls: (entries: Array<{ roomId: string; wall: Wall }>) => void;
  applyAiOpenings: (
    entries: Array<{ roomId: string; door?: Door; window?: WindowOpening }>
  ) => void;
  updateModule: (roomId: string, id: string, patch: Partial<Module>) => void;
  applyLaminateSheen: (roomId: string, laminateId: number, side: 'inner' | 'outer', sheen: PanelSheen, moduleId?: string) => number;
  fillLaminateSampleSizes: (finish: number | string | { kind: 'local'; id: string }, side: 'inner' | 'outer', sample: LaminateSample) => number;
  matchRoomFrontGrain: (roomId: string, moduleId: string, panelId: string, automatic?: LaminateSample) => number;
  removeModule: (roomId: string, id: string) => void;
  addWall: (roomId: string, wall: Wall) => void;
  /**
   * Move a set of walls (a committed closed/anchored wall chain) out of
   * `sourceRoomId` into a brand-new room. Returns the new room id, or null
   * if fewer than 2 of the listed walls were found. Used by the wall tool
   * so drawing an enclosed loop forms a real Space instead of piling every
   * wall into the starter room.
   */
  extractWallsToRoom: (sourceRoomId: string, wallIds: string[], name?: string) => string | null;
  updateWall: (roomId: string, id: string, patch: Partial<Wall>) => void;
  removeWall: (roomId: string, wallId: string) => void;
  translateWall: (roomId: string, wallId: string, dx: number, dy: number, moduleIds?: string[]) => boolean;
  splitWall: (roomId: string, wallId: string, station: number) => void;
  setDesignName: (name: string) => void;
  /** B3 — job-level construction method override (beats room / type / org). */
  setJobConstructionMethod: (constructionMethodId: string | undefined) => void;
  setRoomConstructionMethod: (roomId: string, constructionMethodId: string | undefined) => void;
  setWallPaint: (roomId: string, wallId: string, color: string | null) => void;
  setWallLaminate: (roomId: string, wallId: string, laminate: WallTreatment['insideLaminate']) => void;
  setWallPaintSheen: (roomId: string, wallId: string, sheen: WallPaintSheen) => void;
  setWallPlasterVariation: (roomId: string, wallId: string, percent: number) => void;
  setWallSidePaint: (roomId: string, wallId: string, side: 'inside' | 'outside', color: string | null) => void;
  setWallTilePattern: (
    roomId: string,
    wallId: string,
    pattern: NonNullable<WallTreatment['tilePattern']> | null
  ) => void;
  setFalseCeiling: (roomId: string, config: FalseCeiling | null) => void;
  setFalseCeilingFinish: (roomId: string, finish: NonNullable<FalseCeiling['finish']>) => void;
  setLights: (roomId: string, lights: LightFixture[]) => void;
  setWallShapeMask: (
    roomId: string,
    wallId: string,
    mask: NonNullable<WallTreatment['shapeMask']> | null
  ) => void;
  saveWallFinishRegion: (roomId: string, wallId: string, index: number | 'new', region: WallTreatment | null) => void;

  // Doors
  addDoor: (roomId: string, door: Door) => void;
  updateDoor: (roomId: string, id: string, patch: Partial<Door>) => void;
  removeDoor: (roomId: string, id: string) => void;

  // Windows
  addWindow: (roomId: string, w: WindowOpening) => void;
  updateWindow: (roomId: string, id: string, patch: Partial<WindowOpening>) => void;
  removeWindow: (roomId: string, id: string) => void;

  // Dimensions
  addDimension: (roomId: string, d: Dimension) => void;
  updateDimension: (roomId: string, id: string, patch: Partial<Dimension>) => void;
  removeDimension: (roomId: string, id: string) => void;
  /** Replaces the room's linear dimension list in one update (used by auto-dim). */
  replaceRoomLinearDimensions: (roomId: string, dimensions: Dimension[]) => boolean;
  /** Persist elevation auto-dim chains on a wall (D4). */
  replaceWallElevationDimensions: (
    roomId: string,
    wallId: string,
    dims: NonNullable<Wall['elevationDimensions']>
  ) => void;

  // Floor tiling regions
  addFloorTiling: (roomId: string, t: FloorTiling) => void;
  updateFloorTiling: (roomId: string, id: string, patch: Partial<FloorTiling>) => void;
  removeFloorTiling: (roomId: string, id: string) => void;

  // Background trace (one per room)
  setBackground: (roomId: string, bg: BackgroundTrace | null) => void;
  updateBackground: (roomId: string, patch: Partial<BackgroundTrace>) => void;

  // Columns
  addColumn: (roomId: string, c: Column) => void;
  updateColumn: (roomId: string, id: string, patch: Partial<Column>) => void;
  removeColumn: (roomId: string, id: string) => void;

  // Beams
  addBeam: (roomId: string, b: Beam) => void;
  updateBeam: (roomId: string, id: string, patch: Partial<Beam>) => void;
  removeBeam: (roomId: string, id: string) => void;

  // Sweep solids (Follow Me / lathe)
  addSweepSolid: (roomId: string, s: SweepSolid) => void;
  /** Push several sweep solids in one undo step. */
  addSweepSolids: (roomId: string, solids: SweepSolid[]) => void;
  updateSweepSolid: (roomId: string, id: string, patch: Partial<SweepSolid>) => void;
  removeSweepSolid: (roomId: string, id: string) => void;

  /** Append a CSG op to a module and bake geometry (F2). */
  addModuleCsgOp: (roomId: string, moduleId: string, toolRef: CsgEntityRef, op: CsgOp['op']) => void;
  /** Jaali macro — motif + array + batch subtract in one undo step (Track 2). */
  applyJaaliPattern: (params: JaaliApplyParams) => boolean;
  /** Extrude a draft spline into a sweep solid (F3). */
  extrudeDraftSpline: (roomId: string, draftId: string, heightMm: number) => void;
  /** Scale imported mesh AABB to typed mm dimensions (F5). */
  scaleModuleImportMesh: (
    roomId: string,
    moduleId: string,
    widthMm: number,
    depthMm: number,
    heightMm: number
  ) => void;

  // -- Design-capability extensions (2026-04-24) ---------------------------
  // Stairs
  addStair: (roomId: string, s: Stair) => void;
  updateStair: (roomId: string, id: string, patch: Partial<Stair>) => void;
  removeStair: (roomId: string, id: string) => void;
  // Light fixtures
  addLight: (roomId: string, l: LightFixture, reserved?: Record<string, number>) => void;
  updateLight: (roomId: string, id: string, patch: Partial<LightFixture>) => void;
  removeLight: (roomId: string, id: string) => void;
  // Constraints
  addConstraint: (roomId: string, c: Constraint) => void;
  removeConstraint: (roomId: string, id: string) => void;
  applyConstraints: (roomId: string) => void;
  // Module finishes (per-face)
  setModuleFinish: (roomId: string, finish: ModuleFinish) => void;
  removeModuleFinish: (roomId: string, moduleId: string) => void;
  // Module styles (door/handle)
  setModuleStyle: (roomId: string, style: ModuleStyle) => void;
  removeModuleStyle: (roomId: string, moduleId: string) => void;
  // CAD draft primitives (line / polyline / arc / circle / hatch)
  addDraft: (roomId: string, d: DraftEntity) => void;
  updateDraft: (roomId: string, id: string, patch: Partial<DraftEntity>) => void;
  removeDraft: (roomId: string, id: string) => void;
  // Leader notes
  addLeader: (roomId: string, n: LeaderNote) => void;
  updateLeader: (roomId: string, id: string, patch: Partial<LeaderNote>) => void;
  removeLeader: (roomId: string, id: string) => void;
  // Angular dims
  addAngularDim: (roomId: string, d: AngularDimension) => void;
  updateAngularDim: (roomId: string, id: string, patch: Partial<AngularDimension>) => void;
  removeAngularDim: (roomId: string, id: string) => void;
  // Area tags
  addAreaTag: (roomId: string, t: AreaTag) => void;
  updateAreaTag: (roomId: string, id: string, patch: Partial<AreaTag>) => void;
  removeAreaTag: (roomId: string, id: string) => void;
  // Section planes
  addSectionPlane: (roomId: string, p: SectionPlane) => void;
  updateSectionPlane: (roomId: string, id: string, patch: Partial<SectionPlane>) => void;
  removeSectionPlane: (roomId: string, id: string) => void;
  // Fillers
  addFiller: (roomId: string, f: Filler) => void;
  updateFiller: (roomId: string, id: string, patch: Partial<Filler>) => void;
  removeFiller: (roomId: string, id: string) => void;
  // Worktops
  addWorktop: (roomId: string, w: Worktop) => boolean;
  updateWorktop: (roomId: string, id: string, patch: Partial<Worktop>) => void;
  removeWorktop: (roomId: string, id: string) => void;
  /** Plan quick-hide / isolate (T-W1b): `hidden` flags persist on the room. */
  hidePlanSelection: (roomId: string, selectionKeys: string[]) => void;
  isolatePlanSelection: (roomId: string, selectionKeys: string[]) => void;
  unhideAllPlanEntities: () => void;
  // Sun (single, design-wide)
  setSun: (sun: Sun | null) => void;
  /** Site / plot metadata (lat/lon, north, plot polygon). */
  setWorld: (world: World | null) => void;
  patchWorld: (patch: Partial<World>) => void;
  // Dimension styles
  upsertDimStyle: (s: DimStyle) => void;
  removeDimStyle: (id: string) => void;
  // Sheets (construction docs)
  addSheet: (s: Sheet) => void;
  updateSheet: (id: string, patch: Partial<Sheet>) => void;
  replaceAllSheets: (next: Sheet[], opts?: { bumpRevision?: boolean }) => void;
  removeSheet: (id: string) => void;
  // Decor instances
  addDecor: (roomId: string, d: DecorInstance, reserved?: Record<string, number>) => void;
  updateDecor: (roomId: string, id: string, patch: Partial<DecorInstance>) => void;
  removeDecor: (roomId: string, id: string) => void;
  // Wardrobe internal kit (mirrors, glass, pull-outs — BOQ + preview)
  addWardrobeInternal: (roomId: string, row: WardrobeInternal) => void;
  updateWardrobeInternal: (roomId: string, id: string, patch: Partial<WardrobeInternal>) => void;
  removeWardrobeInternal: (roomId: string, id: string) => void;
  // Camera bookmarks (design-wide)
  applyCollabCameraBookmarks: (views: CameraBookmark[]) => void;
  addCameraBookmark: (b: CameraBookmark) => void;
  updateCameraBookmark: (id: string, patch: Partial<CameraBookmark>) => void;
  moveCameraBookmark: (id: string, dir: -1 | 1) => void;
  removeCameraBookmark: (id: string) => void;
  // Design tours (sequences of stitched 360° panoramas)
  addTour: (tour: DesignTour) => void;
  updateTour: (id: string, patch: Partial<DesignTour>) => void;
  removeTour: (id: string) => void;
  // Per-floor slab + roof
  setFloorSlab: (floorId: string, slab: Slab | null) => void;
  setFloorRoof: (floorId: string, roof: Roof | null) => void;
  updateFloor: (floorId: string, patch: Partial<Pick<Floor, 'height' | 'elevation' | 'name' | 'baseShape'>>) => void;

  // Multi-floor support. When floors are present, `rooms` on DesignState acts
  // as a "floor 0 fallback"; the active floor's rooms are returned by
  // {@link useActiveRooms}. Adding a floor migrates current rooms into it.
  addFloor: (floor: Floor) => void;
  removeFloor: (id: string) => void;
  renameFloor: (id: string, name: string) => void;
  setActiveFloor: (id: string | undefined) => void;

  // -- Batch 1 (2026-04-20) — CAD-parity foundations -----------------------
  // Layers + LayerSets
  ensureDefaultLayers: () => void;
  addLayer: (layer: Layer) => void;
  updateLayer: (id: string, patch: Partial<Layer>) => void;
  removeLayer: (id: string) => void;
  toggleLayerVisible: (id: string) => void;
  setLayerVisible: (id: string, visible: boolean) => void;
  toggleLayerLocked: (id: string) => void;
  addLayerSet: (set: LayerSet) => void;
  updateLayerSet: (id: string, patch: Partial<LayerSet>) => void;
  removeLayerSet: (id: string) => void;
  setActiveLayerSet: (id: string | undefined) => void;
  // Buildings (World→Bldg→Floor)
  addBuilding: (b: Building) => void;
  removeBuilding: (id: string) => void;
  renameBuilding: (id: string, name: string) => void;
  setActiveBuilding: (id: string | undefined) => void;
  updateBuilding: (
    id: string,
    patch: Partial<Pick<Building, 'origin' | 'rotationDeg' | 'name'>>
  ) => void;
  cloneBuilding: (id: string) => void;
  // Manufacturing rules
  addMfgRule: (rule: MfgRule) => void;
  updateMfgRule: (id: string, patch: Partial<MfgRule>) => void;
  removeMfgRule: (id: string) => void;
  reorderMfgRule: (id: string, newIndex: number) => void;
  addWorkscope: (scope: Workscope) => void;
  updateWorkscope: (id: string, patch: Partial<Workscope>) => void;
  removeWorkscope: (id: string) => void;
  setActiveWorkscopeId: (id: string | undefined) => void;
  setMachineProfiles: (profiles: MachineProfile[]) => void;
  specifySheet: (sheet: ProjectSheet, clear?: boolean) => void;
  applyCollabStockSelections: (sheets: ProjectSheet[]) => void;
}

const initialState: DesignState = {
  designName: 'Untitled',
  rooms: [],
};

/** Server hydrate applies a persisted snapshot and must not count as an edit. */
let workflowWriteBypass = 0;
let workflowLockToastAt = 0;

function identifyRoomMeasurements(room: Pick<Space, 'dimensions' | 'walls' | 'doors' | 'windows'>) {
  if (!room.dimensions?.some(d => !d.autoWallId && !d.tape)) return;
  room.dimensions = identifyLegacyDimensions(room.dimensions, autoDimensionRoom(room.walls, room.doors, room.windows));
}

function refreshMeasuredOnWall(
  room: { walls: Wall[]; dimensions?: Dimension[]; doors?: Door[]; windows?: WindowOpening[] },
  wallId: string,
) {
  const wall = room.walls.find((item) => item.id === wallId);
  if (!wall || !room.dimensions?.length) return;
  room.dimensions = rebuildMeasuredWallDimensions(room.dimensions, wall, room.doors ?? [], room.windows ?? []);
}

function notifyWorkflowLocked() {
  const now = Date.now();
  if (now - workflowLockToastAt < 2500) return;
  workflowLockToastAt = now;
  toast.warning('Unlock the file to edit. It is locked for review or print.', { id: 'workflow-lock' });
}

function introducesRefrigeratorClash(prior: Space, next: Space): boolean {
  return next.decor?.some(item => {
    const conflicts = refrigeratorWorktopConflicts(next, item);
    if (!conflicts.length) return false;
    const previous = refrigeratorWorktopConflicts(prior, item);
    return conflicts.some(id => !previous.includes(id));
  }) ?? false;
}

function notifyWorktopClash(message: string) {
  toast.error(message, { id: 'refrigerator-worktop-placement' });
}

function followWorktopElevation(room: Space, tops: Worktop[]) {
  const elevations = worktopMountedDecorElevations(room, tops);
  for (const item of room.decor ?? []) {
    const z = elevations.get(item.id);
    if (z !== undefined) item.z = z;
  }
}

function isWorkflowLockError(err: unknown): boolean {
  return err instanceof Error && (err.name === 'WORKFLOW_LOCKED' || err.message === 'WORKFLOW_LOCKED');
}

export const useDesignStore = create<DesignStore>()(
  temporal(
    immer((rawSet, get) => {
      const set = (recipe: (s: WritableDraft<DesignStore>) => void) => {
        if (workflowWriteBypass > 0 || !get().workflowLocked) {
          rawSet(recipe);
          return;
        }
        try {
          rawSet((s) => {
            const beforeRev = s.revision;
            const beforeState = s.state;
            recipe(s);
            if (s.revision !== beforeRev || s.state !== beforeState) {
              const err = new Error('WORKFLOW_LOCKED');
              err.name = 'WORKFLOW_LOCKED';
              throw err;
            }
          });
        } catch (err) {
          if (isWorkflowLockError(err)) {
            notifyWorkflowLocked();
            return;
          }
          throw err;
        }
      };
      return {
      revision: 0,
      state: initialState,
      selectedModuleId: null,
      selectedRoomId: null,
      lastSavedRevision: 0,
      serverRevision: 0,
      pendingServerRevision: null,
      pendingServerState: null as DesignState | null,
      workflowLocked: false,
      setWorkflowLocked: (locked) =>
        set((s) => {
          s.workflowLocked = locked;
        }),

      setState: (next, opts) => {
        set((s) => {
          s.state = recordDrawingReferences(next);
          if (opts?.resetHistory) {
            s.revision = 0;
            s.lastSavedRevision = 0;
          } else {
            s.revision += 1;
          }
        });
        if (opts?.resetHistory) useDesignStore.temporal.getState().clear();
      },

      hydrateFromServer: (state, serverRevision) => {
        const cur = get();
        // Autosave and refetch echo the state already in the store. Replacing it
        // would reset revision and wipe the undo stack (R-20).
        const next = recordDrawingReferences(adoptActiveFloorRooms(state));
        if (equalDocument(cur.state, next)) {
          if (cur.serverRevision !== serverRevision) {
            workflowWriteBypass += 1;
            try {
              set((s) => {
                s.serverRevision = serverRevision;
                s.pendingServerRevision = null;
                s.pendingServerState = null;
              });
            } finally {
              workflowWriteBypass -= 1;
            }
          }
          return;
        }
        if (cur.revision > cur.lastSavedRevision) {
          if (cur.pendingServerRevision !== serverRevision) {
            toast.message('A newer server copy arrived. Your unsaved edits were kept.');
          }
          set((s) => {
            s.pendingServerRevision = serverRevision;
            s.pendingServerState = next;
          });
          return;
        }
        workflowWriteBypass += 1;
        try {
          set((s) => {
            s.state = next;
            s.revision = 0;
            s.lastSavedRevision = 0;
            s.serverRevision = serverRevision;
            s.pendingServerRevision = null;
            s.pendingServerState = null;
            const room = next.rooms.find(r => r.id === s.selectedRoomId) ?? next.rooms[0];
            s.selectedRoomId = room?.id ?? null;
            if (!room?.modules.some(m => m.id === s.selectedModuleId)) s.selectedModuleId = null;
          });
        } finally {
          workflowWriteBypass -= 1;
        }
        useDesignStore.temporal.getState().clear();
      },

      applyPendingServerState: () => {
        const pending = get().pendingServerState;
        const pendingRevision = get().pendingServerRevision;
        if (!pending || pendingRevision == null) return;
        workflowWriteBypass += 1;
        try {
          set((s) => {
            s.state = pending;
            s.revision = 0;
            s.lastSavedRevision = 0;
            s.serverRevision = pendingRevision;
            s.pendingServerRevision = null;
            s.pendingServerState = null;
            s.selectedModuleId = null;
            s.selectedRoomId = pending.rooms[0]?.id ?? null;
          });
        } finally {
          workflowWriteBypass -= 1;
        }
        useDesignStore.temporal.getState().clear();
      },

      applyCollabRoom: (room, floorId) =>
        set((s) => {
          const floors = s.state.floors ?? [];
          const owner = floorId ?? floors.find(f => f.rooms.some(r => r.id === room.id))?.id;
          const active = s.state.activeFloorId ?? floors[0]?.id;
          const rooms = owner && owner !== active ? floors.find(f => f.id === owner)?.rooms : s.state.rooms;
          if (!rooms) return;
          const i = rooms.findIndex((r) => r.id === room.id);
          if (i >= 0) {
            if (equalDocument(rooms[i], room)) return;
            rooms[i] = room;
          } else {
            rooms.push(room);
          }
          s.revision += 1;
        }),

      applyCollabFloor: (floor) =>
        set((s) => {
          if (!s.state.floors) s.state.floors = [];
          const i = s.state.floors.findIndex((f) => f.id === floor.id);
          if (i >= 0) {
            const prev = s.state.floors[i]!;
            const next = { ...prev, ...floor, rooms: prev.rooms };
            if (equalDocument(prev, next)) return;
            s.state.floors[i] = next;
          } else {
            s.state.floors.push({ ...floor, rooms: [] });
          }
          s.revision += 1;
        }),

      applyCollabBuilding: (building) =>
        set((s) => {
          if (!s.state.buildings) s.state.buildings = [];
          const i = s.state.buildings.findIndex((b) => b.id === building.id);
          if (i >= 0) {
            const prev = s.state.buildings[i]!;
            const next = { ...prev, ...building, floors: prev.floors };
            if (equalDocument(prev, next)) return;
            s.state.buildings[i] = next;
          } else {
            s.state.buildings.push({ ...building, floors: [] });
          }
          s.revision += 1;
        }),

      markSaved: (serverRevision, savedClientRevision) => {
        set((s) => {
          s.serverRevision = serverRevision;
          // A response only covers the revision that was sent. Later edits stay unsaved.
          if (savedClientRevision >= s.lastSavedRevision) {
            s.lastSavedRevision = Math.min(s.revision, savedClientRevision);
          }
        });
      },

      restoreUnsavedDraft: (state) => {
        const next = adoptActiveFloorRooms(state);
        workflowWriteBypass += 1;
        try {
          set((s) => {
            s.state = next;
            s.revision = s.lastSavedRevision + 1;
            s.selectedRoomId = next.rooms[0]?.id ?? s.selectedRoomId;
          });
        } finally {
          workflowWriteBypass -= 1;
        }
      },

      hasUnsavedChanges: () => {
        const s = get();
        return s.revision !== s.lastSavedRevision;
      },

      selectModule: (id) =>
        set((s) => {
          if (s.selectedModuleId === id) return;
          s.selectedModuleId = id;
        }),
      selectRoom: (id) =>
        set((s) => {
          if (s.selectedRoomId === id) return;
          s.selectedRoomId = id;
        }),

      addRoom: (room) =>
        set((s) => {
          s.state.rooms.push({ ...room, projectMaterialRules: room.projectMaterialRules ?? s.projectSettings?.rules });
          s.selectedRoomId = room.id;
          s.revision += 1;
        }),

      removeRoom: (id) =>
        set((s) => {
          const next = withoutDeletedRooms(s.state, new Set([id]));
          if (next === s.state) return;
          s.state = next;
          if (s.selectedRoomId === id) {
            s.selectedRoomId = s.state.rooms[0]?.id ?? null;
            s.selectedModuleId = null;
          }
          s.revision += 1;
        }),

      setRoomSetoutDatum: (id, datum) =>
        set(s => {
          const room = s.state.rooms.find(r => r.id === id);
          if (!room) return;
          room.setoutDatum = datum;
          s.revision++;
        }),
      renameRoom: (id, name) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === id);
          if (r) r.name = name;
          s.revision += 1;
        }),

      setRoomCategory: (id, category) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === id);
          if (r) r.category = category;
          s.revision += 1;
        }),

      setKwPrefs: (category, patch) =>
        set((s) => {
          if (!s.state.kwPrefs) s.state.kwPrefs = [];
          const idx = s.state.kwPrefs.findIndex((p) => p.category === category);
          if (patch === null) {
            if (idx >= 0) s.state.kwPrefs.splice(idx, 1);
          } else if (idx >= 0) {
            Object.assign(s.state.kwPrefs[idx]!, patch, { category });
          } else {
            s.state.kwPrefs.push({ category, ...patch });
          }
          s.revision += 1;
        }),

      setRoomRenderSetup: (id, setup) =>
        set((s) => {
          const room = s.state.rooms.find(r => r.id === id);
          if (!room) return;
          room.renderSetup = setup;
          s.revision += 1;
        }),

      setRoomIbl: (id, ibl) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === id);
          if (r) r.ibl = ibl;
          s.revision += 1;
        }),

      setRoomFloorFinish: (id, floorFinishId, name) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === id);
          if (!r) return;
          if (r.floorFinishId !== floorFinishId) {
            delete r.floorFinishRepeat;
            delete r.floorFinishMirror;
            delete r.floorFinishSheen;
          }
          if (floorFinishId) r.floorFinishId = floorFinishId;
          else delete r.floorFinishId;
          if (floorFinishId && name) r.floorFinishName = name;
          else delete r.floorFinishName;
          s.revision += 1;
        }),

      setRoomFloorFinishRepeat: (id, repeat) =>
        set((s) => {
          const room = s.state.rooms.find((x) => x.id === id);
          if (!room?.floorFinishId) return;
          if (repeat) room.floorFinishRepeat = repeat;
          else delete room.floorFinishRepeat;
          s.revision += 1;
        }),

      setRoomFloorFinishMirror: (id, mirror) =>
        set((s) => {
          const room = s.state.rooms.find((x) => x.id === id);
          if (!room?.floorFinishId) return;
          if (mirror) room.floorFinishMirror = true;
          else delete room.floorFinishMirror;
          s.revision += 1;
        }),

      setRoomFloorFinishSheen: (id, sheen) =>
        set((s) => {
          const room = s.state.rooms.find((x) => x.id === id);
          if (!room?.floorFinishId) return;
          if (sheen) room.floorFinishSheen = sheen;
          else delete room.floorFinishSheen;
          s.revision += 1;
        }),

      setRoomServicePoints: (id, points) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === id);
          if (!r) return;
          r.servicePoints = points;
          s.revision += 1;
        }),

      setRoomWallSkirting: (id, skirting) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === id);
          if (!r) return;
          r.wallSkirting = skirting;
          s.revision += 1;
        }),

      setRoomCeilingPaint: (id, color) =>
        set((s) => {
          const room = s.state.rooms.find(room => room.id === id);
          if (!room || room.ceilingPaintColor === color) return;
          if (color) room.ceilingPaintColor = color;
          else delete room.ceilingPaintColor;
          s.revision += 1;
        }),

      setRoomStructurePaint: (id, color) =>
        set((s) => {
          const room = s.state.rooms.find(room => room.id === id);
          if (!room || room.structurePaintColor === color) return;
          if (color) room.structurePaintColor = color;
          else delete room.structurePaintColor;
          s.revision += 1;
        }),

      setRoomWindowFrameColor: (id, color) =>
        set((s) => {
          const room = s.state.rooms.find(room => room.id === id);
          if (!room || room.windowFrameColor === color) return;
          if (color) room.windowFrameColor = color;
          else delete room.windowFrameColor;
          s.revision += 1;
        }),

      setRoomWindowFrameSheen: (id, sheen) =>
        set((s) => {
          const room = s.state.rooms.find(room => room.id === id);
          if (!room || room.windowFrameSheen === sheen) return;
          if (sheen) room.windowFrameSheen = sheen;
          else delete room.windowFrameSheen;
          s.revision += 1;
        }),

      addModule: (roomId, mod) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          const next = applyProjectMaterialRule(r, mod, s.projectSettings);
          if (introducesRefrigeratorClash(r, { ...r, modules: [...r.modules, next] })) {
            notifyWorktopClash('The cabinet worktop would overlap a refrigerator.');
            return;
          }
          r.modules.push(next);
          s.selectedModuleId = mod.id;
          s.revision += 1;
        }),

      applyAiModules: (entries) =>
        set((s) => {
          if (!entries.length) return;
          for (const { roomId, module } of entries) {
            const r = s.state.rooms.find((x) => x.id === roomId);
            if (r) r.modules.push(applyProjectMaterialRule(r, module, s.projectSettings));
          }
          s.selectedModuleId = entries[entries.length - 1]?.module.id ?? s.selectedModuleId;
          s.revision += 1;
        }),

      applyAiWalls: (entries) =>
        set((s) => {
          if (!entries.length) return;
          for (const { roomId, wall } of entries) {
            const r = s.state.rooms.find((x) => x.id === roomId);
            if (r) r.walls.push(wall);
          }
          s.revision += 1;
        }),

      applyAiOpenings: (entries) =>
        set((s) => {
          if (!entries.length) return;
          for (const { roomId, door, window } of entries) {
            const r = s.state.rooms.find((x) => x.id === roomId);
            if (!r) continue;
            if (door) {
              r.doors = r.doors ?? [];
              r.doors.push(withDefaultDoorLever(door));
              r.drawingDoorNumbers = recordRoomOpeningNumbers(r).drawingDoorNumbers;
            }
            if (window) {
              r.windows = r.windows ?? [];
              r.windows.push(window);
            }
          }
          s.revision += 1;
        }),

      matchRoomFrontGrain: (roomId, moduleId, panelId, automatic) => {
        let count = 0;
        set(s => {
          const room = s.state.rooms.find(r => r.id === roomId);
          if (!room || s.workflowLocked) return;
          for (const change of roomFrontGrain(room, moduleId, panelId, automatic)) {
            const mod = room.modules.find(m => m.id === change.moduleId)!;
            mod.panelSamples = change.samples;
            count += change.changed;
          }
          if (count) s.revision += 1;
        });
        return count;
      },
      fillLaminateSampleSizes: (finish, side, sample) => {
        let count = 0;
        if (![sample.widthMm, sample.heightMm].every(mm => Number.isFinite(mm) && mm >= 1 && mm <= 100000)) return count;
        set(s => {
          if (s.workflowLocked) return;
          for (const room of s.state.rooms) for (const unit of room.modules) {
            if (unit.type === 'massing' || unit.importMeshGeometry) continue;
            const style = room.moduleStyles?.find(row => row.moduleId === unit.id);
            for (const part of panelsOf(unit, undefined, { style })) {
              const front = part.role === 'shutter' || part.role === 'drawer-front';
              const matches = typeof finish === 'number'
                ? part.panelMaterials?.[side]?.id === finish && (side === 'outer' || panelInnerFace(part.role, part.boxSize) !== undefined)
                : side === 'outer' && front && (typeof finish === 'string'
                  ? !part.localMaterialId && part.material === finish && !(part.panelMaterials?.outer?.id || part.panelMaterials?.inner?.id)
                  : part.localMaterialId === finish.id);
              if (!matches) continue;
              const key = panelFinishKey(part);
              if (unit.panelSamples?.[key]?.[side]) continue;
              const [w, h, d] = part.boxSize;
              const thickness = Math.min(w, h, d);
              const anchor = panelPhotoAnchor(part.id);
              // Transfer the scale, not the same centre cut to every sheet.
              // On a face larger than the photo keep that axis centred.
              const cutOffset = (span: number, face: number, origin: number) =>
                Math.round((.5 - origin) * Math.max(0, span - face) * 100) / 100 || 0;
              unit.panelSamples ??= {};
              unit.panelSamples[key] = { ...unit.panelSamples[key], [side]: {
                widthMm: sample.widthMm, heightMm: sample.heightMm, lockProportions: sample.lockProportions,
                rotationDeg: 0, offsetXmm: cutOffset(sample.widthMm, thickness === w ? d : w, anchor[0]),
                offsetYmm: cutOffset(sample.heightMm, thickness === h ? d : h, anchor[1]),
              } };
              count++;
            }
          }
          if (count) s.revision++;
        });
        return count;
      },
      applyLaminateSheen: (roomId, laminateId, side, sheen, moduleId) => {
        let changed = 0;
        set(s => {
          const room = s.state.rooms.find(item => item.id === roomId);
          if (!room || s.workflowLocked) return;
          for (const unit of room.modules) {
            if (unit.type === 'massing' || unit.importMeshGeometry || (moduleId && unit.id !== moduleId)) continue;
            const style = room.moduleStyles?.find(item => item.moduleId === unit.id);
            for (const panel of panelsOf(unit, undefined, { style })) {
              if (panel.panelMaterials?.[side]?.id !== laminateId) continue;
              if (side === 'inner' && panelInnerFace(panel.role, panel.boxSize) === undefined) continue;
              const key = panelFinishKey(panel);
              const existing = unit.panelSheen?.[key];
              if (existing?.[side] === sheen) continue;
              unit.panelSheen ??= {};
              unit.panelSheen[key] = { ...existing, [side]: sheen };
              changed++;
            }
          }
          if (changed) s.revision += 1;
        });
        return changed;
      },

      updateModule: (roomId, id, patch) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          const m = r.modules.find((mm) => mm.id === id);
          if (!m) return;
          const profile = resizedSketchProfile(m, patch);
          const cutout = 'worktopCutout' in patch ? patch.worktopCutout : m.worktopCutout;
          const cutoutError = cutout && cutoutFitError(patch.width ?? m.width, patch.depth ?? m.depth, cutout);
          if (cutoutError) {
            toast.error(cutoutError);
            return;
          }
          const rebuildOutline = patch.x != null || patch.y != null || patch.width != null ||
            patch.depth != null || patch.orientation != null || patch.type != null ||
            'worktopCutout' in patch || patch.catalogItemId != null;
          const resizeHeight = patch.height != null && patch.height !== m.height;
          const candidate = { ...m, ...patch, ...(profile ? { massingProfile: profile } : {}) };
          const modules = r.modules.map(module => module.id === id ? candidate : module);
          const fitted = resizeHeight ? refitLinkedWorktopElevations(r, id, candidate) : r.worktops;
          const worktops = rebuildOutline && fitted?.length ? refreshLinkedWorktops(fitted, modules, id, r) : fitted;
          if (introducesRefrigeratorClash(r, { ...r, modules, worktops })) {
            notifyWorktopClash('The cabinet edit would move a worktop into a refrigerator.');
            return;
          }
          if (fitted && fitted !== r.worktops) followWorktopElevation(r, fitted);
          if (worktops && worktops !== r.worktops) r.worktops = worktops;
          if (patch.material !== undefined && patch.material !== m.material && !('stockCore' in patch)) {
            // Older designs can name the substrate in the material field alone.
            m.stockCore = namedBoardCore(patch.material) ? undefined : namedBoardCore(m.material) ?? m.stockCore;
          }
          const roChanged = patch.wallRo !== undefined && patch.wallRo !== m.wallRo && m.type === 'wall';
          if (patch.material !== undefined && patch.material !== m.material && !Object.hasOwn(patch, 'localMaterialId')) {
            delete m.localMaterialId;
          }
          Object.assign(m, patch);
          if (roChanged) Object.assign(m, applyProjectMaterialRule(r, { ...m, materialRule: undefined }, s.projectSettings));
          if (patch.width !== undefined) m.catalogAccessoryRefs = withWidthMatchedBottle(m).catalogAccessoryRefs;
          if (patch.depth !== undefined || patch.backOffsetMm !== undefined || patch.backThickMm !== undefined ||
            patch.drawers !== undefined || patch.shutterMounting !== undefined || patch.height !== undefined ||
            patch.width !== undefined || patch.thick !== undefined || patch.hingedShutterCount !== undefined ||
            'drawerFrontGapMm' in patch || 'skirtingSpec' in patch) {
            m.catalogAccessoryRefs = resolveDefaultFittings(m);
          }
          if (patch.drawers !== undefined && patch.drawers > 0 && m.catalogAccessoryRefs?.some(ref => ref.role === 'tandem-box')) {
            m.catalogAccessoryRefs = m.catalogAccessoryRefs.map(ref => ref.role === 'tandem-box' ? { ...ref, qty: patch.drawers } : ref);
          }
          if (profile) m.massingProfile = profile;
          if (m.csgOps?.length) {
            try {
              const baked = evaluateModuleCsgOps(r, m);
              if (baked) m.importMeshGeometry = baked;
            } catch {
              toast.error('Boolean replay failed — kept previous mesh.');
            }
          }
          r.lights = refreshTaskStripMounts(r, id);
          s.revision += 1;
        }),

      removeModule: (roomId, id) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (r?.modules.some(m => m.id === id)) {
            const modules = r.modules.filter((m) => m.id !== id);
            if (introducesRefrigeratorClash(r, { ...r, modules })) {
              notifyWorktopClash('Removing this cabinet would drop a worktop into a refrigerator.');
              return;
            }
            r.drawingUnitNumbers = Object.fromEntries(drawingUnitNumbers(r));
            r.modules = modules;
            r.lights = refreshTaskStripMounts(r, id);
          }
          if (s.selectedModuleId === id) s.selectedModuleId = null;
          s.revision += 1;
        }),

      addWall: (roomId, wall) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (r) r.walls.push(wall);
          s.revision += 1;
        }),

      extractWallsToRoom: (sourceRoomId, wallIds, name) => {
        let newRoomId: string | null = null;
        set((s) => {
          const src = s.state.rooms.find((x) => x.id === sourceRoomId);
          if (!src) return;
          const idSet = new Set(wallIds);
          const moved = src.walls.filter((w) => idSet.has(w.id));
          if (moved.length < 2) return;
          const remaining = src.walls.filter((w) => !idSet.has(w.id));
          // Closing a loop in the room the designer is already drawing must not
          // spawn a second empty room and steal the walls.
          if (remaining.length === 0 && src.modules.length === 0) return;
          const movedDoors = (src.doors ?? []).filter((d) => idSet.has(d.wallId));
          const movedWindows = (src.windows ?? []).filter((w) => idSet.has(w.wallId));
          src.walls = remaining;
          if (src.doors) src.doors = src.doors.filter((d) => !idSet.has(d.wallId));
          if (src.windows) src.windows = src.windows.filter((w) => !idSet.has(w.wallId));
          const id = newId('room');
          s.state.rooms.push({
            id,
            name: name ?? `Room ${s.state.rooms.length + 1}`,
            walls: moved,
            category: src.category,
            projectMaterialRules: s.projectSettings?.rules,
            modules: [],
            ...(movedDoors.length ? { doors: movedDoors } : {}),
            ...(movedWindows.length ? { windows: movedWindows } : {}),
          });
          s.selectedRoomId = id;
          newRoomId = id;
          s.revision += 1;
        });
        return newRoomId;
      },

      updateWall: (roomId, id, patch) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          const w = r.walls.find((x) => x.id === id);
          if (!w) return;
          const geometry = 'start' in patch || 'end' in patch || 'arc' in patch || 'shape' in patch;
          if (geometry) {
            let walls = r.walls.map(wall => ({ ...wall, ...(wall.id === id ? patch : {}) }));
            if (r.constraints?.length) walls = solveCassowary(walls, r.constraints).walls;
            const byId = new Map(walls.map(wall => [wall.id, wall]));
            const edited = byId.get(id)!;
            closeJoint(byId, id, w.end, edited.end);
            closeJoint(byId, id, w.start, edited.start);
            const result = applyConnectedWallEdit(s.state.rooms, roomId, walls);
            if ('error' in result) {
              toast.error(result.error);
              return;
            }
            s.state.rooms = result.rooms;
          } else {
            Object.assign(w, patch);
          }
          if (patch.thickness !== undefined) s.state = recordOpeningTypeNumbers(s.state);
          s.revision += 1;
        }),

      translateWall: (roomId, wallId, dx, dy, moduleIds = []) => {
        if (![dx, dy].every(Number.isFinite) || Math.hypot(dx, dy) < 0.05) return false;
        let applied = false;
        set(s => {
          const room = s.state.rooms.find(r => r.id === roomId);
          if (!room?.walls.some(w => w.id === wallId)) return;
          const shift = (p: { x: number; y: number }) => ({ x: p.x + dx, y: p.y + dy });
          const proposed = room.walls.map(w => w.id === wallId ? { ...w, start: shift(w.start), end: shift(w.end) } : w);
          const result = applyConnectedWallEdit(s.state.rooms, roomId, proposed);
          if ('error' in result) { toast.error(result.error); return; }
          for (const [i, next] of result.rooms.entries()) {
            const old = s.state.rooms[i]!;
            if (next.walls.some((w,j) => {
              const prev = old.walls[j]!;
              if (w === prev) return false;
              return (w.end.x - w.start.x) * (prev.end.x - prev.start.x) +
                (w.end.y - w.start.y) * (prev.end.y - prev.start.y) <= 0;
            })) { toast.error('This move would collapse or reverse a connected wall.'); return; }
          }
          if (moduleIds.length) {
            const i = result.rooms.findIndex(r => r.id === roomId);
            const moved = translateCabinetsWithWorktops(result.rooms[i]!, new Set(moduleIds), dx, dy);
            if ('error' in moved) { toast.error(moved.error); return; }
            if (introducesRefrigeratorClash(room, moved)) {
              notifyWorktopClash('The cabinet move would move a worktop into a refrigerator.');
              return;
            }
            for (const id of moduleIds) moved.lights = refreshTaskStripMounts(moved, id);
            result.rooms[i] = moved;
          }
          s.state.rooms = result.rooms;
          s.revision++;
          applied = true;
        });
        return applied;
      },
      splitWall: (roomId, wallId, station) =>
        set((s) => {
          const result = splitPartition(s.state.rooms, roomId, wallId, station, newId);
          if ('error' in result) { toast.error(result.error); return; }
          s.state.rooms = result.rooms;
          s.revision += 1;
        }),

      removeWall: (roomId, wallId) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.walls.some(w => w.id === wallId)) return;
          identifyRoomMeasurements(r);
          const marks = drawingWallIndices(r.walls);
          r.walls = r.walls.filter(w => w.id !== wallId);
          for (const wall of r.walls) wall.drawingWallIndex = marks.get(wall.id);
          if (r.doors) r.doors = r.doors.filter(d => d.wallId !== wallId);
          if (r.windows) r.windows = r.windows.filter(w => w.wallId !== wallId);
          if (r.wallTreatments) r.wallTreatments = r.wallTreatments.filter(t => t.wallId !== wallId);
          if (r.constraints) r.constraints = r.constraints.filter(c => !c.refs.includes(wallId));
          if (r.sweepSolids) r.sweepSolids = r.sweepSolids.filter(solid => solid.bindTo?.kind !== 'wall' || solid.bindTo.wallId !== wallId);
          if (r.dimensions) r.dimensions = r.dimensions.filter(d => d.autoWallId !== wallId);
          for (const dim of r.dimensions ?? []) {
            for (const key of ['start', 'end'] as const) {
              if (dim.tape?.[key]?.wallId === wallId) delete dim.tape[key];
            }
          }
          s.state = recordOpeningTypeNumbers(s.state);
          s.revision += 1;
        }),

      setJobConstructionMethod: (constructionMethodId) =>
        set((s) => {
          s.state.constructionMethodId = constructionMethodId;
          s.revision += 1;
        }),

      setRoomConstructionMethod: (roomId, constructionMethodId) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (r) r.constructionMethodId = constructionMethodId;
          s.revision += 1;
        }),

      setDesignName: (name) =>
        set((s) => {
          s.state.designName = name;
          s.revision += 1;
        }),

      setWallPaint: (roomId, wallId, color) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          r.wallTreatments = r.wallTreatments ?? [];
          const onWall = r.wallTreatments.filter(t => t.wallId === wallId);
          // Old projects could turn their only paint layer into a masked layer.
          const existing = onWall.find(t => !t.shapeMask) ?? (color === null && onWall.length === 1 ? onWall[0] : undefined);
          if (color === null) {
            if (existing) {
              delete existing.paintColor;
              if (wallTreatmentIsEmpty(existing)) {
                r.wallTreatments = r.wallTreatments.filter(t => t !== existing);
              }
            }
          } else if (existing) {
            existing.paintColor = color;
          } else {
            r.wallTreatments.push({ wallId, paintColor: color });
          }
          s.revision += 1;
        }),

      setWallLaminate: (roomId, wallId, laminate) =>
        set(s => {
          const room = s.state.rooms.find(item => item.id === roomId);
          if (!room?.walls.some(wall => wall.id === wallId)) return;
          const treatment = room.wallTreatments?.find(item => item.wallId === wallId && !item.shapeMask);
          if (treatment) {
            treatment.insideLaminate = laminate;
            if (wallTreatmentIsEmpty(treatment)) room.wallTreatments = room.wallTreatments?.filter(item => item !== treatment);
          } else if (laminate) {
            (room.wallTreatments ??= []).push({ wallId, insideLaminate: laminate });
          } else return;
          s.revision += 1;
        }),

      setWallPaintSheen: (roomId, wallId, sheen) =>
        set(s => {
          const room = s.state.rooms.find(item => item.id === roomId);
          if (!room?.walls.some(wall => wall.id === wallId)) return;
          room.wallTreatments ??= [];
          const treatment = room.wallTreatments.find(item => item.wallId === wallId && !item.shapeMask);
          if (treatment) treatment.paintSheen = sheen;
          else room.wallTreatments.push({ wallId, paintSheen: sheen });
          s.revision += 1;
        }),

      setWallPlasterVariation: (roomId, wallId, percent) =>
        set(s => {
          const room = s.state.rooms.find(item => item.id === roomId);
          const treatment = room?.wallTreatments?.find(item => item.wallId === wallId && !item.shapeMask);
          if (treatment?.paintSheen !== 'fine-plaster' && treatment?.paintSheen !== 'trowelled-clay' && treatment?.paintSheen !== 'limewash') return;
          const key = { 'trowelled-clay': 'clayTextureStrengthPercent', 'fine-plaster': 'plasterVariationPercent', limewash: 'limewashVariationPercent' } as const;
          treatment[key[treatment.paintSheen]] = percent === 100 ? undefined : percent;
          s.revision += 1;
        }),

      setWallSidePaint: (roomId, wallId, side, color) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          r.wallTreatments = r.wallTreatments ?? [];
          let t = r.wallTreatments.find((x) => x.wallId === wallId && !x.shapeMask);
          if (!t) {
            t = { wallId };
            r.wallTreatments.push(t);
          }
          const sideObj = (t[side] = t[side] ?? {});
          if (color === null) {
            delete sideObj.paintColor;
            if (!sideObj.paintColor && !sideObj.tilePattern) delete t[side];
          } else {
            sideObj.paintColor = color;
          }
          s.revision += 1;
        }),

      setWallTilePattern: (roomId, wallId, pattern) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          r.wallTreatments = r.wallTreatments ?? [];
          const existing = r.wallTreatments.find((t) => t.wallId === wallId && !t.shapeMask);
          if (pattern === null) {
            if (existing) {
              delete existing.tilePattern;
              if (wallTreatmentIsEmpty(existing)) {
                r.wallTreatments = r.wallTreatments.filter((t) => t !== existing);
              }
            }
          } else if (existing) {
            existing.tilePattern = pattern;
          } else {
            r.wallTreatments.push({ wallId, tilePattern: pattern });
          }
          s.revision += 1;
        }),

      saveWallFinishRegion: (roomId, wallId, index, region) =>
        set(s => {
          const room = s.state.rooms.find(r => r.id === roomId);
          if (!room?.walls.some(w => w.id === wallId) || (region && (!region.shapeMask || region.wallId !== wallId))) return;
          const treatments = room.wallTreatments ??= [];
          if (index === 'new') {
            if (!region || treatments.length >= 500) return;
            treatments.push(region);
          } else {
            const current = treatments[index];
            if (!current?.shapeMask || current.wallId !== wallId) return;
            if (region) treatments[index] = region;
            else treatments.splice(index, 1);
          }
          s.revision += 1;
        }),

      setWallShapeMask: (roomId, wallId, mask) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          r.wallTreatments = r.wallTreatments ?? [];
          let existing = r.wallTreatments.find(t => t.wallId === wallId && t.shapeMask)
            ?? r.wallTreatments.find(t => t.wallId === wallId);
          if (!existing) {
            existing = { wallId };
            r.wallTreatments.push(existing);
          }
          if (mask === null) {
            delete existing.shapeMask;
            if (wallTreatmentIsEmpty(existing)) {
              r.wallTreatments = r.wallTreatments.filter((t) => t !== existing);
            }
          } else {
            existing.shapeMask = mask;
          }
          s.revision += 1;
        }),

      setFalseCeiling: (roomId, config) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          const previous = r.falseCeiling;
          const previousCove = previous?.enabled && previous.coveHeightMm && hasManagedCeilingCove(r)
            ? coveLightsFromPolygon(falseCeilingPolygon(r), falseCeilingHeightMm(r), previous.coveInsetMm ?? 80) : [];
          if (config === null) delete r.falseCeiling;
          else r.falseCeiling = config.enabled && config.coveHeightMm ? { ...config, coveFixtureBank: true } : config;
          if (config?.coveHeightMm || r.lights?.some(light => isCoveLightId(light.id))) {
            const cove = config?.enabled && config.coveHeightMm
              ? coveLightsFromPolygon(falseCeilingPolygon(r), falseCeilingHeightMm(r), config.coveInsetMm ?? 80) : [];
            r.lights = syncCoveLights(r.lights, cove, previousCove);
          }
          s.revision += 1;
        }),

      setFalseCeilingFinish: (roomId, finish) =>
        set((s) => {
          const ceiling = s.state.rooms.find((room) => room.id === roomId)?.falseCeiling;
          if (!ceiling?.enabled || (ceiling.finish ?? 'paint') === finish) return;
          ceiling.finish = finish;
          s.revision += 1;
        }),

      setLights: (roomId, lights) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          if (r.falseCeiling?.coveHeightMm && hasManagedCeilingCove(r)) r.falseCeiling.coveFixtureBank = true;
          r.lights = lights;
          s.revision += 1;
        }),

      addDoor: (roomId, door) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          const error = openingPlacementError(r, door, 'door');
          if (error) { toast.error(error); return; }
          identifyRoomMeasurements(r);
          r.doors = r.doors ?? [];
          r.doors.push(withDefaultDoorLever(door));
          refreshMeasuredOnWall(r, door.wallId);
          s.state = recordOpeningTypeNumbers(s.state);
          s.revision += 1;
        }),
      updateDoor: (roomId, id, patch) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.doors) return;
          const d = r.doors.find((x) => x.id === id);
          if (!d) return;
          const previousWall = d.wallId;
          const moved = patch.position != null || patch.width != null || (patch.wallId != null && patch.wallId !== d.wallId);
          if (moved) identifyRoomMeasurements(r);
          Object.assign(d, patch);
          if (moved) {
            refreshMeasuredOnWall(r, previousWall);
            if (d.wallId !== previousWall) refreshMeasuredOnWall(r, d.wallId);
          }
          s.state = recordOpeningTypeNumbers(s.state);
          s.revision += 1;
        }),
      removeDoor: (roomId, id) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.doors) return;
          const wallId = r.doors.find((d) => d.id === id)?.wallId;
          identifyRoomMeasurements(r);
          r.doors = r.doors.filter((d) => d.id !== id);
          if (wallId) refreshMeasuredOnWall(r, wallId);
          s.state = recordOpeningTypeNumbers(s.state);
          s.revision += 1;
        }),

      addWindow: (roomId, w) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          const error = openingPlacementError(r, w, 'window');
          if (error) { toast.error(error); return; }
          identifyRoomMeasurements(r);
          r.windows = r.windows ?? [];
          r.windows.push(w);
          r.drawingWindowNumbers = recordRoomOpeningNumbers(r).drawingWindowNumbers;
          refreshMeasuredOnWall(r, w.wallId);
          s.state = recordOpeningTypeNumbers(s.state);
          s.revision += 1;
        }),
      updateWindow: (roomId, id, patch) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.windows) return;
          const w = r.windows.find((x) => x.id === id);
          if (!w) return;
          const previousWall = w.wallId;
          const moved = patch.position != null || patch.width != null || (patch.wallId != null && patch.wallId !== w.wallId);
          if (moved) identifyRoomMeasurements(r);
          Object.assign(w, patch);
          if (moved) {
            refreshMeasuredOnWall(r, previousWall);
            if (w.wallId !== previousWall) refreshMeasuredOnWall(r, w.wallId);
          }
          s.state = recordOpeningTypeNumbers(s.state);
          s.revision += 1;
        }),
      removeWindow: (roomId, id) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.windows) return;
          const wallId = r.windows.find((w) => w.id === id)?.wallId;
          identifyRoomMeasurements(r);
          r.windows = r.windows.filter((w) => w.id !== id);
          if (wallId) refreshMeasuredOnWall(r, wallId);
          s.state = recordOpeningTypeNumbers(s.state);
          s.revision += 1;
        }),

      addDimension: (roomId, d) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          r.dimensions = r.dimensions ?? [];
          r.dimensions.push(d);
          s.revision += 1;
        }),
      updateDimension: (roomId, id, patch) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.dimensions) return;
          const d = r.dimensions.find((x) => x.id === id);
          if (d) {
            if (d.autoWallId && ['label', 'offset', 'start', 'end'].some(k => k in patch)) {
              delete d.autoWallId;
              d.tape = {};
            }
            if (d.tape) {
              for (const key of ['start', 'end'] as const) {
                const pt = patch[key];
                if (pt && (pt.x !== d[key].x || pt.y !== d[key].y)) delete d.tape[key];
              }
            }
            Object.assign(d, patch);
          }
          s.revision += 1;
        }),
      removeDimension: (roomId, id) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.dimensions) return;
          r.dimensions = r.dimensions.filter((d) => d.id !== id);
          s.revision += 1;
        }),
      replaceRoomLinearDimensions: (roomId, dimensions) => {
        let applied = false;
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          const refreshed = replaceGeneratedDimensions(r.dimensions ?? [], dimensions);
          if (refreshed.length > 500) {
            toast.error('The wall chains and survey marks exceed the 500-dimension room limit.');
            return;
          }
          r.dimensions = refreshed;
          s.revision += 1;
          applied = true;
        });
        return applied;
      },
      replaceWallElevationDimensions: (roomId, wallId, dims) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          const w = r.walls.find((x) => x.id === wallId);
          if (!w) return;
          w.elevationDimensions = dims;
          s.revision += 1;
        }),

      addFloorTiling: (roomId, t) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          r.floorTilings = r.floorTilings ?? [];
          r.floorTilings.push(t);
          s.revision += 1;
        }),
      updateFloorTiling: (roomId, id, patch) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.floorTilings) return;
          const t = r.floorTilings.find((x) => x.id === id);
          if (t) Object.assign(t, patch);
          s.revision += 1;
        }),
      removeFloorTiling: (roomId, id) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.floorTilings) return;
          r.floorTilings = r.floorTilings.filter((t) => t.id !== id);
          s.revision += 1;
        }),

      setBackground: (roomId, bg) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          if (bg === null) delete r.background;
          else r.background = bg;
          s.revision += 1;
        }),
      updateBackground: (roomId, patch) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.background) return;
          Object.assign(r.background, patch);
          s.revision += 1;
        }),

      addColumn: (roomId, c) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          r.columns = r.columns ?? [];
          r.columns.push(c);
          s.revision += 1;
        }),
      updateColumn: (roomId, id, patch) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.columns) return;
          const c = r.columns.find((x) => x.id === id);
          if (c) Object.assign(c, patch);
          s.revision += 1;
        }),
      removeColumn: (roomId, id) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.columns) return;
          r.columns = r.columns.filter((c) => c.id !== id);
          s.revision += 1;
        }),

      addBeam: (roomId, b) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          r.beams = r.beams ?? [];
          r.beams.push(b);
          s.revision += 1;
        }),
      updateBeam: (roomId, id, patch) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.beams) return;
          const b = r.beams.find((x) => x.id === id);
          if (b) Object.assign(b, patch);
          s.revision += 1;
        }),
      removeBeam: (roomId, id) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.beams) return;
          r.beams = r.beams.filter((b) => b.id !== id);
          s.revision += 1;
        }),

      addSweepSolid: (roomId, sw) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          r.sweepSolids = r.sweepSolids ?? [];
          r.sweepSolids.push(sw);
          s.revision += 1;
        }),
      addSweepSolids: (roomId, solids) =>
        set((s) => {
          if (!solids.length) return;
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          r.sweepSolids = r.sweepSolids ?? [];
          for (const sw of solids) r.sweepSolids.push(sw);
          s.revision += 1;
        }),
      updateSweepSolid: (roomId, id, patch) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.sweepSolids) return;
          const sw = r.sweepSolids.find((x) => x.id === id);
          if (sw) Object.assign(sw, patch);
          s.revision += 1;
        }),
      removeSweepSolid: (roomId, id) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.sweepSolids) return;
          r.sweepSolids = r.sweepSolids.filter((sw) => sw.id !== id);
          s.revision += 1;
        }),

      addModuleCsgOp: (roomId, moduleId, toolRef, op) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          const m = r.modules.find((x) => x.id === moduleId);
          if (!m) return;
          const csgOps = [...(m.csgOps ?? []), { id: newId('csg'), op, toolRef }];
          m.csgOps = csgOps;
          try {
            const baked = evaluateModuleCsgOps(r, m);
            if (baked) m.importMeshGeometry = baked;
            else toast.error('Boolean operation failed — no mesh change.');
          } catch {
            m.csgOps = m.csgOps?.slice(0, -1);
            toast.error('Boolean operation failed.');
          }
          s.revision += 1;
        }),

      applyJaaliPattern: (params) => {
        let ok = false;
        let cutCount = 0;
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === params.roomId);
          if (!r) return;
          const mod = r.modules.find((x) => x.id === params.targetModuleId);
          if (!mod) return;
          let built: ReturnType<typeof buildJaaliSweepsAndOps>;
          try {
            built = buildJaaliSweepsAndOps(mod, r, params.motif, params.array, {
              sweep: () => newId('sweep'),
              csg: () => newId('csg'),
            });
          } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Jaali setup failed.');
            return;
          }
          r.sweepSolids = r.sweepSolids ?? [];
          for (const sw of built.sweepsToAdd) {
            if (!r.sweepSolids.some((x) => x.id === sw.id)) r.sweepSolids.push(sw);
          }
          mod.csgOps = [...(mod.csgOps ?? []), ...built.csgOps];
          try {
            const baked = evaluateModuleCsgOps(r, mod);
            if (!baked) {
              mod.csgOps = mod.csgOps.slice(0, -built.csgOps.length);
              for (const sw of built.sweepsToAdd) {
                r.sweepSolids = r.sweepSolids.filter((x) => x.id !== sw.id);
              }
              toast.error('Jaali subtract failed — no mesh change.');
              return;
            }
            mod.importMeshGeometry = baked;
          } catch {
            mod.csgOps = mod.csgOps.slice(0, -built.csgOps.length);
            for (const sw of built.sweepsToAdd) {
              r.sweepSolids = r.sweepSolids.filter((x) => x.id !== sw.id);
            }
            toast.error('Jaali subtract failed.');
            return;
          }
          cutCount = built.csgOps.length;
          s.revision += 1;
          ok = true;
        });
        if (ok) toast.success(`Jaali applied — ${cutCount} cut${cutCount === 1 ? '' : 's'}.`);
        return ok;
      },

      extrudeDraftSpline: (roomId, draftId, heightMm) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.drafts) return;
          const d = r.drafts.find((x) => x.id === draftId && x.kind === 'spline');
          if (!d || d.kind !== 'spline' || d.points.length < 2) return;
          const sampled = sampleSpline(d.points, d.resolution ?? 8);
          r.sweepSolids = r.sweepSolids ?? [];
          r.sweepSolids.push({
            id: newId('sweep'),
            profileId: 'rectangle',
            profileSizeMm: heightMm,
            path: sampled,
            mode: 'path',
            elevation: 0,
            closedPath: false,
          });
          s.revision += 1;
        }),

      scaleModuleImportMesh: (roomId, moduleId, widthMm, depthMm, heightMm) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          const m = r?.modules.find((x) => x.id === moduleId);
          if (!m?.importMeshGeometry) return;
          const g = importMeshToBufferGeometry(m.importMeshGeometry);
          const scaled = scaleGeometryToDimensions(
            g,
            widthMm * 0.001,
            heightMm * 0.001,
            depthMm * 0.001
          );
          m.importMeshGeometry = bufferGeometryToImportMesh(scaled);
          m.width = widthMm;
          m.depth = depthMm;
          m.height = heightMm;
          g.dispose();
          scaled.dispose();
          s.revision += 1;
        }),

      // -- Design-capability extensions (2026-04-24) -----------------------
      addStair: (roomId, st) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          r.stairs = r.stairs ?? [];
          r.stairs.push(st);
          s.revision += 1;
        }),
      updateStair: (roomId, id, patch) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.stairs) return;
          const t = r.stairs.find((x) => x.id === id);
          if (t) Object.assign(t, patch);
          s.revision += 1;
        }),
      removeStair: (roomId, id) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.stairs) return;
          r.stairs = r.stairs.filter((t) => t.id !== id);
          s.revision += 1;
        }),

      addLight: (roomId, l, reserved) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          r.lights = r.lights ?? [];
          if (reserved) s.state.drawingLightNumbers = { ...s.state.drawingLightNumbers, ...reserved };
          r.lights.push(l);
          s.state = recordLightReferences(s.state);
          s.revision += 1;
        }),
      updateLight: (roomId, id, patch) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.lights) return;
          const l = r.lights.find((x) => x.id === id);
          if (l) {
            if (l.panelMount && (['x', 'y', 'z', 'rotationDeg', 'length', 'profileDirection'] as const)
              .some(key => key in patch && patch[key] !== l[key])) delete l.panelMount;
            Object.assign(l, patch);
          }
          s.revision += 1;
        }),
      removeLight: (roomId, id) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.lights) return;
          if (r.falseCeiling?.coveHeightMm && isCoveLightId(id) && r.lights.some(light => light.id === id && light.kind === 'cove')) {
            r.falseCeiling.coveFixtureBank = true;
          }
          r.lights = r.lights.filter((l) => l.id !== id);
          s.revision += 1;
        }),

      addConstraint: (roomId, c) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          const constraints = (r.constraints ?? []).filter(existing =>
            !(c.kind === 'lockDim' && existing.kind === 'lockDim' && existing.refs[0] === c.refs[0]));
          constraints.push(c);
          if (!r.walls.length) {
            r.constraints = constraints;
            s.revision += 1;
            return;
          }
          const solved = solveCassowary(r.walls, constraints);
          if (!solved.converged || !lockDimsSatisfied(solved.walls, constraints)) {
            toast.error('That lock does not close the room.');
            return;
          }
          const floorRooms = s.state.rooms.map(room => room.id === roomId ? { ...room, constraints } : room);
          const result = applyConnectedWallEdit(floorRooms, roomId, solved.walls);
          if ('error' in result) {
            toast.error(result.error);
            return;
          }
          s.state.rooms = result.rooms;
          s.revision += 1;
        }),
      removeConstraint: (roomId, id) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.constraints) return;
          r.constraints = r.constraints.filter((c) => c.id !== id);
          s.revision += 1;
        }),
      applyConstraints: (roomId) => {
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r || !r.constraints?.length) return;
          const solved = solveCassowary(r.walls, r.constraints);
          if (!solved.converged || !lockDimsSatisfied(solved.walls, r.constraints)) {
            toast.error('Constraints do not close. The room was left unchanged.');
            return;
          }
          const result = applyConnectedWallEdit(s.state.rooms, roomId, solved.walls);
          if ('error' in result) {
            toast.error(result.error);
            return;
          }
          s.state.rooms = result.rooms;
          s.revision += 1;
        });
      },

      setModuleFinish: (roomId, finish) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          r.moduleFinishes = r.moduleFinishes ?? [];
          const i = r.moduleFinishes.findIndex((f) => f.moduleId === finish.moduleId);
          if (i >= 0) r.moduleFinishes[i] = finish;
          else r.moduleFinishes.push(finish);
          s.revision += 1;
        }),
      removeModuleFinish: (roomId, moduleId) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.moduleFinishes) return;
          r.moduleFinishes = r.moduleFinishes.filter((f) => f.moduleId !== moduleId);
          s.revision += 1;
        }),

      setModuleStyle: (roomId, style) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          const moduleStyles = [...(r.moduleStyles ?? [])];
          const i = moduleStyles.findIndex((m) => m.moduleId === style.moduleId);
          if (i >= 0) moduleStyles[i] = style;
          else moduleStyles.push(style);
          if (introducesRefrigeratorClash(r, { ...r, moduleStyles })) {
            notifyWorktopClash('The cabinet style would move a worktop into a refrigerator.');
            return;
          }
          r.moduleStyles = moduleStyles;
          r.lights = refreshTaskStripMounts(r, style.moduleId);
          s.revision += 1;
        }),
      removeModuleStyle: (roomId, moduleId) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.moduleStyles) return;
          const moduleStyles = r.moduleStyles.filter((m) => m.moduleId !== moduleId);
          if (introducesRefrigeratorClash(r, { ...r, moduleStyles })) {
            notifyWorktopClash('Removing this cabinet style would move a worktop into a refrigerator.');
            return;
          }
          r.moduleStyles = moduleStyles;
          r.lights = refreshTaskStripMounts(r, moduleId);
          s.revision += 1;
        }),

      addDraft: (roomId, d) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          r.drafts = r.drafts ?? [];
          r.drafts.push(d);
          s.revision += 1;
        }),
      updateDraft: (roomId, id, patch) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.drafts) return;
          const d = r.drafts.find((x) => x.id === id);
          if (!d) return;
          // immer + discriminated union: assign by-key so we don't lose `kind`.
          Object.assign(d, patch);
          s.revision += 1;
        }),
      removeDraft: (roomId, id) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.drafts) return;
          r.drafts = r.drafts.filter((d) => d.id !== id);
          s.revision += 1;
        }),

      addLeader: (roomId, n) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          r.leaders = r.leaders ?? [];
          r.leaders.push(n);
          s.revision += 1;
        }),
      updateLeader: (roomId, id, patch) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.leaders) return;
          const l = r.leaders.find((x) => x.id === id);
          if (l) Object.assign(l, patch);
          s.revision += 1;
        }),
      removeLeader: (roomId, id) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.leaders) return;
          r.leaders = r.leaders.filter((l) => l.id !== id);
          s.revision += 1;
        }),

      addAngularDim: (roomId, d) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          r.angularDims = r.angularDims ?? [];
          r.angularDims.push(d);
          s.revision += 1;
        }),
      updateAngularDim: (roomId, id, patch) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.angularDims) return;
          const a = r.angularDims.find((x) => x.id === id);
          if (a) Object.assign(a, patch);
          s.revision += 1;
        }),
      removeAngularDim: (roomId, id) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.angularDims) return;
          r.angularDims = r.angularDims.filter((a) => a.id !== id);
          s.revision += 1;
        }),

      addAreaTag: (roomId, t) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          r.areaTags = r.areaTags ?? [];
          r.areaTags.push(t);
          s.revision += 1;
        }),
      updateAreaTag: (roomId, id, patch) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.areaTags) return;
          const a = r.areaTags.find((x) => x.id === id);
          if (a) Object.assign(a, patch);
          s.revision += 1;
        }),
      removeAreaTag: (roomId, id) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.areaTags) return;
          r.areaTags = r.areaTags.filter((a) => a.id !== id);
          s.revision += 1;
        }),

      addSectionPlane: (roomId, p) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          r.sectionPlanes = r.sectionPlanes ?? [];
          r.sectionPlanes.push(p);
          s.revision += 1;
        }),
      updateSectionPlane: (roomId, id, patch) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.sectionPlanes) return;
          const a = r.sectionPlanes.find((x) => x.id === id);
          if (a) Object.assign(a, patch);
          s.revision += 1;
        }),
      removeSectionPlane: (roomId, id) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.sectionPlanes) return;
          r.sectionPlanes = r.sectionPlanes.filter((a) => a.id !== id);
          s.revision += 1;
        }),

      addFiller: (roomId, f) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          r.fillers = r.fillers ?? [];
          r.fillers.push(f);
          s.revision += 1;
        }),
      updateFiller: (roomId, id, patch) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.fillers) return;
          const a = r.fillers.find((x) => x.id === id);
          if (a) Object.assign(a, patch);
          s.revision += 1;
        }),
      removeFiller: (roomId, id) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.fillers) return;
          r.fillers = r.fillers.filter((a) => a.id !== id);
          s.revision += 1;
        }),

      addWorktop: (roomId, w) => {
        const revision = get().revision;
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          const worktops = [...(r.worktops ?? []), w];
          if (introducesRefrigeratorClash(r, { ...r, worktops })) {
            notifyWorktopClash('Worktop overlaps a refrigerator. Clear the opening before placing it.');
            return;
          }
          r.worktops = worktops;
          s.revision += 1;
        });
        return get().revision !== revision;
      },
      updateWorktop: (roomId, id, patch) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.worktops) return;
          const a = r.worktops.find((x) => x.id === id);
          if (!a) return;
          const next = { ...a, ...patch };
          if (patch.polygon) next.outlineLocked = patch.outlineLocked ?? true;
          if (!patch.polygon && !next.outlineLocked && next.sourceModuleIds?.length &&
              (patch.overhang != null || patch.thickness != null || patch.topZ != null || patch.outlineLocked === false)) {
            const supports = r.modules.filter(m => next.sourceModuleIds!.includes(m.id));
            const rebuilt = buildWorktopFromModules(supports, { ...next, room: r, styles: r.moduleStyles });
            if (rebuilt) Object.assign(next, { polygon: rebuilt.polygon, cutouts: rebuilt.cutouts });
          }
          const worktops = r.worktops.map(top => top.id === id ? next : top);
          if (introducesRefrigeratorClash(r, { ...r, worktops })) {
            notifyWorktopClash('Worktop overlaps a refrigerator. Clear the opening before changing it.');
            return;
          }
          if (next.topZ !== a.topZ) followWorktopElevation(r, worktops);
          Object.assign(a, next);
          s.revision += 1;
        }),
      removeWorktop: (roomId, id) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.worktops) return;
          const worktops = r.worktops.filter((a) => a.id !== id);
          if (introducesRefrigeratorClash(r, { ...r, worktops })) {
            notifyWorktopClash('Removing this worktop would expose an automatic top that overlaps a refrigerator.');
            return;
          }
          r.worktops = worktops;
          s.revision += 1;
        }),

      hidePlanSelection: (roomId, selectionKeys) =>
        set((s) => {
          const index = s.state.rooms.findIndex(room => room.id === roomId);
          if (index < 0) return;
          const prior = current(s.state.rooms[index]!);
          const next = produce(prior, room => hidePlanKeysInRoom(room, roomId, new Set(selectionKeys)));
          if (introducesRefrigeratorClash(prior, next)) {
            notifyWorktopClash('Hiding this selection would expose a worktop that overlaps a refrigerator.');
            return;
          }
          s.state.rooms[index] = next;
          s.revision += 1;
        }),
      isolatePlanSelection: (roomId, selectionKeys) =>
        set((s) => {
          const index = s.state.rooms.findIndex((x) => x.id === roomId);
          if (index < 0) return;
          const prior = current(s.state.rooms[index]!);
          const next = produce(prior, room => isolatePlanInRoom(room, roomId, new Set(selectionKeys)));
          if (introducesRefrigeratorClash(prior, next)) {
            notifyWorktopClash('Isolating this selection would reveal a refrigerator and worktop overlap.');
            return;
          }
          s.state.rooms[index] = next;
          s.revision += 1;
        }),
      unhideAllPlanEntities: () =>
        set((s) => {
          const rooms = s.state.rooms.map(room => {
            const prior = current(room);
            return { prior, next: produce(prior, clearPlanHiddenInRoom) };
          });
          if (rooms.some(({ prior, next }) => introducesRefrigeratorClash(prior, next))) {
            notifyWorktopClash('Revealing hidden objects would overlap a refrigerator with a worktop. Move the refrigerator clear first.');
            return;
          }
          s.state.rooms = rooms.map(({ next }) => next);
          s.revision += 1;
        }),

      setSun: (sun) =>
        set((s) => {
          if (sun) s.state.sun = sun;
          else delete s.state.sun;
          s.revision += 1;
        }),

      setWorld: (world) =>
        set((s) => {
          if (world) s.state.world = world;
          else delete s.state.world;
          s.revision += 1;
        }),
      patchWorld: (patch) =>
        set((s) => {
          const base: Record<string, unknown> = { ...(s.state.world ?? {}) };
          for (const [k, v] of Object.entries(patch)) {
            if (v === undefined) delete base[k];
            else base[k] = v;
          }
          const keys = Object.keys(base);
          s.state.world = keys.length ? (base as World) : undefined;
          s.revision += 1;
        }),

      upsertDimStyle: (st) =>
        set((s) => {
          s.state.dimStyles = s.state.dimStyles ?? [];
          const idx = s.state.dimStyles.findIndex((x) => x.id === st.id);
          if (idx >= 0) s.state.dimStyles[idx] = st;
          else s.state.dimStyles.push(st);
          s.revision += 1;
        }),
      removeDimStyle: (id) =>
        set((s) => {
          if (!s.state.dimStyles) return;
          s.state.dimStyles = s.state.dimStyles.filter((x) => x.id !== id);
          s.revision += 1;
        }),

      addSheet: (sh) =>
        set((s) => {
          s.state.sheets = s.state.sheets ?? [];
          s.state.sheets.push(sh);
          s.revision += 1;
        }),
      updateSheet: (id, patch) =>
        set((s) => {
          const sh = s.state.sheets?.find((x) => x.id === id);
          if (sh) Object.assign(sh, patch);
          s.revision += 1;
        }),
      replaceAllSheets: (next, opts) =>
        set((s) => {
          s.state.sheets = next;
          s.state = recordDrawingReferences(s.state, next);
          if (opts?.bumpRevision !== false) s.revision += 1;
        }),
      removeSheet: (id) =>
        set((s) => {
          if (!s.state.sheets) return;
          s.state.sheets = s.state.sheets.filter((x) => x.id !== id);
          s.revision += 1;
        }),

      addDecor: (roomId, d, reserved) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          if (refrigeratorWorktopConflicts(r, d).length) {
            notifyWorktopClash('Refrigerator overlaps a worktop. Choose a clear position.');
            return;
          }
          r.decor = r.decor ?? [];
          if (reserved) s.state.drawingApplianceNumbers = { ...s.state.drawingApplianceNumbers, ...reserved };
          r.decor.push(d);
          s.state = recordApplianceReferences(s.state);
          s.revision += 1;
        }),
      updateDecor: (roomId, id, patch) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.decor) return;
          const a = r.decor.find((x) => x.id === id);
          if (!a) return;
          const nextConflicts = refrigeratorWorktopConflicts(r, { ...a, ...patch });
          if (nextConflicts.length) {
            const existing = refrigeratorWorktopConflicts(r, a);
            if (nextConflicts.some(worktopId => !existing.includes(worktopId))) {
              notifyWorktopClash('Refrigerator overlaps a worktop. Choose a clear position.');
              return;
            }
          }
          Object.assign(a, patch);
          s.revision += 1;
        }),
      removeDecor: (roomId, id) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.decor) return;
          r.decor = r.decor.filter((x) => x.id !== id);
          s.revision += 1;
        }),

      addWardrobeInternal: (roomId, row) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          r.wardrobeInternals = r.wardrobeInternals ?? [];
          r.wardrobeInternals.push(row);
          s.revision += 1;
        }),
      updateWardrobeInternal: (roomId, id, patch) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.wardrobeInternals) return;
          const row = r.wardrobeInternals.find((x) => x.id === id);
          if (row) Object.assign(row, patch);
          s.revision += 1;
        }),
      removeWardrobeInternal: (roomId, id) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.wardrobeInternals) return;
          r.wardrobeInternals = r.wardrobeInternals.filter((x) => x.id !== id);
          s.revision += 1;
        }),

      applyCollabCameraBookmarks: views => set(s => {
        if (equalDocument(s.state.cameraBookmarks ?? [], views)) return;
        s.state.cameraBookmarks = views;
        s.revision += 1;
      }),
      addCameraBookmark: (b) =>
        set((s) => {
          s.state.cameraBookmarks = s.state.cameraBookmarks ?? [];
          s.state.cameraBookmarks.push(b);
          s.revision += 1;
        }),
      updateCameraBookmark: (id, patch) =>
        set((s) => {
          const b = s.state.cameraBookmarks?.find((x) => x.id === id);
          if (!b) return;
          Object.assign(b, patch);
          s.revision += 1;
        }),
      moveCameraBookmark: (id, dir) =>
        set((s) => {
          const list = s.state.cameraBookmarks;
          if (!list) return;
          const i = list.findIndex((x) => x.id === id);
          const j = i + dir;
          if (i < 0 || j < 0 || j >= list.length) return;
          [list[i], list[j]] = [list[j], list[i]];
          s.revision += 1;
        }),
      removeCameraBookmark: (id) =>
        set((s) => {
          if (!s.state.cameraBookmarks) return;
          s.state.cameraBookmarks = s.state.cameraBookmarks.filter((x) => x.id !== id);
          s.revision += 1;
        }),

      addTour: (tour) =>
        set((s) => {
          s.state.tours = s.state.tours ?? [];
          s.state.tours.push(tour);
          s.revision += 1;
        }),
      updateTour: (id, patch) =>
        set((s) => {
          if (!s.state.tours) return;
          const t = s.state.tours.find((x) => x.id === id);
          if (!t) return;
          Object.assign(t, patch);
          s.revision += 1;
        }),
      removeTour: (id) =>
        set((s) => {
          if (!s.state.tours) return;
          s.state.tours = s.state.tours.filter((x) => x.id !== id);
          s.revision += 1;
        }),

      setFloorSlab: (floorId, slab) =>
        set((s) => {
          ensureFloors(s);
          const f = s.state.floors?.find((x) => x.id === floorId) ?? s.state.floors?.[0];
          if (!f) return;
          if (slab) f.slab = slab;
          else delete f.slab;
          s.revision += 1;
        }),
      setFloorRoof: (floorId, roof) =>
        set((s) => {
          ensureFloors(s);
          const f = s.state.floors?.find((x) => x.id === floorId) ?? s.state.floors?.[0];
          if (!f) return;
          if (roof) f.roof = roof;
          else delete f.roof;
          s.revision += 1;
        }),
      updateFloor: (floorId, patch) =>
        set((s) => {
          ensureFloors(s);
          const f = s.state.floors?.find((x) => x.id === floorId) ?? s.state.floors?.[0];
          if (!f) return;
          if ('baseShape' in patch && patch.baseShape === undefined) {
            const { baseShape: _omit, ...rest } = patch;
            Object.assign(f, rest);
            delete f.baseShape;
          } else {
            Object.assign(f, patch);
          }
          s.revision += 1;
        }),

      // Multi-floor model: top-level `state.rooms` is always the *active* floor's
      // rooms. `state.floors` stores snapshots of every other floor. Switching
      // floors swaps `state.rooms` against the matching floor entry.
      addFloor: (floor) =>
        set((s) => {
          if (!s.state.floors) {
            // First explicit floor — migrate the current top-level rooms into a
            // default ground floor so the legacy view doesn't lose them.
            s.state.floors = [
              {
                id: 'floor-ground',
                name: 'Ground',
                elevation: 0,
                height: 2700,
                rooms: s.state.rooms,
              },
            ];
            s.state.activeFloorId = 'floor-ground';
          } else {
            // Snapshot active floor before switching.
            const activeId = s.state.activeFloorId;
            const active = s.state.floors.find((f) => f.id === activeId);
            if (active) active.rooms = s.state.rooms;
          }
          s.state.floors.push({ ...floor, rooms: floor.rooms ?? [] });
          s.state.rooms = floor.rooms ?? [];
          s.state.activeFloorId = floor.id;
          s.selectedRoomId = floor.rooms?.[0]?.id ?? null;
          s.revision += 1;
        }),
      removeFloor: (id) =>
        set((s) => {
          if (!s.state.floors || s.state.floors.length <= 1) return;
          const wasActive = s.state.activeFloorId === id;
          s.state.floors = s.state.floors.filter((f) => f.id !== id);
          if (wasActive) {
            const next = s.state.floors[0];
            s.state.activeFloorId = next?.id;
            s.state.rooms = next?.rooms ?? [];
            s.selectedRoomId = next?.rooms?.[0]?.id ?? null;
          }
          s.revision += 1;
        }),
      renameFloor: (id, name) =>
        set((s) => {
          const f = s.state.floors?.find((x) => x.id === id);
          if (f) f.name = name;
          s.revision += 1;
        }),
      setActiveFloor: (id) =>
        set((s) => {
          if (!s.state.floors || s.state.activeFloorId === id) return;
          // Snapshot current active floor.
          const current = s.state.floors.find((f) => f.id === s.state.activeFloorId);
          if (current) current.rooms = s.state.rooms;
          // Load target floor.
          const target = s.state.floors.find((f) => f.id === id);
          if (!target) return;
          s.state.activeFloorId = id;
          s.state.rooms = target.rooms;
          s.selectedRoomId = target.rooms[0]?.id ?? null;
          s.revision += 1;
        }),

      // ----- Batch 1 (2026-04-20) — CAD-parity foundations ----------------
      ensureDefaultLayers: () =>
        set((s) => {
          if (s.state.layers && s.state.layers.length > 0) return;
          s.state.layers = DEFAULT_LAYERS.map((l) => ({ ...l }));
          s.revision += 1;
        }),
      addLayer: (layer) =>
        set((s) => {
          s.state.layers = s.state.layers ?? [];
          s.state.layers.push(layer);
          s.revision += 1;
        }),
      updateLayer: (id, patch) =>
        set((s) => {
          const l = s.state.layers?.find((x) => x.id === id);
          if (l) Object.assign(l, patch);
          s.revision += 1;
        }),
      removeLayer: (id) =>
        set((s) => {
          if (!s.state.layers) return;
          // Built-in layers are not user-deletable.
          const tgt = s.state.layers.find((x) => x.id === id);
          if (!tgt || tgt.builtin) return;
          s.state.layers = s.state.layers.filter((x) => x.id !== id);
          // Strip layerId references from primitives so renderers don't blank them out.
          for (const r of s.state.rooms) {
            for (const w of r.walls) if (w.layerId === id) w.layerId = undefined;
            for (const m of r.modules) if (m.layerId === id) m.layerId = undefined;
            for (const d of r.doors ?? []) if (d.layerId === id) d.layerId = undefined;
            for (const wn of r.windows ?? []) if (wn.layerId === id) wn.layerId = undefined;
            for (const dim of r.dimensions ?? []) if (dim.layerId === id) dim.layerId = undefined;
            for (const ln of r.leaders ?? []) if (ln.layerId === id) ln.layerId = undefined;
          }
          s.revision += 1;
        }),
      toggleLayerVisible: (id) =>
        set((s) => {
          const l = s.state.layers?.find((x) => x.id === id);
          if (l) l.visible = !l.visible;
          s.revision += 1;
        }),
      setLayerVisible: (id, visible) =>
        set((s) => {
          const l = s.state.layers?.find((x) => x.id === id);
          if (l && l.visible !== visible) {
            l.visible = visible;
            s.revision += 1;
          }
        }),
      toggleLayerLocked: (id) =>
        set((s) => {
          const l = s.state.layers?.find((x) => x.id === id);
          if (l) l.locked = !l.locked;
          s.revision += 1;
        }),
      addLayerSet: (set_) =>
        set((s) => {
          s.state.layerSets = s.state.layerSets ?? [];
          s.state.layerSets.push(set_);
          s.revision += 1;
        }),
      updateLayerSet: (id, patch) =>
        set((s) => {
          const ls = s.state.layerSets?.find((x) => x.id === id);
          if (ls) Object.assign(ls, patch);
          s.revision += 1;
        }),
      removeLayerSet: (id) =>
        set((s) => {
          if (!s.state.layerSets) return;
          s.state.layerSets = s.state.layerSets.filter((x) => x.id !== id);
          if (s.state.activeLayerSetId === id) s.state.activeLayerSetId = undefined;
          s.revision += 1;
        }),
      setActiveLayerSet: (id) =>
        set((s) => {
          s.state.activeLayerSetId = id;
          s.revision += 1;
        }),

      addBuilding: (b) =>
        set((s) => {
          if (!s.state.buildings) {
            // First building — migrate current floors into a default building
            // so the legacy single-building view doesn't lose them.
            const existingFloors: Floor[] = s.state.floors
              ? [...s.state.floors]
              : [
                  {
                    id: 'floor-ground',
                    name: 'Ground',
                    elevation: 0,
                    height: 2700,
                    rooms: s.state.rooms,
                  },
                ];
            s.state.buildings = [
              {
                id: 'bldg-main',
                name: 'Main Building',
                floors: existingFloors,
              },
            ];
            s.state.activeBuildingId = 'bldg-main';
          } else {
            // Snapshot current building's floors before switching.
            const active = s.state.buildings.find((x) => x.id === s.state.activeBuildingId);
            if (active && s.state.floors) active.floors = s.state.floors;
          }
          s.state.buildings.push({ ...b, floors: b.floors ?? [] });
          s.state.activeBuildingId = b.id;
          s.state.floors = b.floors ?? [];
          const firstFloor = b.floors?.[0];
          s.state.activeFloorId = firstFloor?.id;
          s.state.rooms = firstFloor?.rooms ?? [];
          s.selectedRoomId = firstFloor?.rooms?.[0]?.id ?? null;
          s.revision += 1;
        }),
      removeBuilding: (id) =>
        set((s) => {
          if (!s.state.buildings || s.state.buildings.length <= 1) return;
          const wasActive = s.state.activeBuildingId === id;
          s.state.buildings = s.state.buildings.filter((b) => b.id !== id);
          if (wasActive) {
            const next = s.state.buildings[0];
            s.state.activeBuildingId = next?.id;
            s.state.floors = next?.floors ?? [];
            const f = next?.floors?.[0];
            s.state.activeFloorId = f?.id;
            s.state.rooms = f?.rooms ?? [];
            s.selectedRoomId = f?.rooms?.[0]?.id ?? null;
          }
          s.revision += 1;
        }),
      renameBuilding: (id, name) =>
        set((s) => {
          const b = s.state.buildings?.find((x) => x.id === id);
          if (b) b.name = name;
          s.revision += 1;
        }),
      updateBuilding: (id, patch) =>
        set((s) => {
          snapshotActiveBuilding(s);
          const b = s.state.buildings?.find((x) => x.id === id);
          if (!b) return;
          if (patch.name !== undefined) b.name = patch.name;
          if (patch.origin !== undefined) b.origin = patch.origin;
          if (patch.rotationDeg !== undefined) b.rotationDeg = patch.rotationDeg;
          s.revision += 1;
        }),
      cloneBuilding: (id) =>
        set((s) => {
          snapshotActiveBuilding(s);
          const src = s.state.buildings?.find((x) => x.id === id);
          if (!src) return;
          const copy = cloneBuildingData(src, newId);
          if (!s.state.buildings) {
            s.state.buildings = [src];
            s.state.activeBuildingId = src.id;
          }
          s.state.buildings.push(copy);
          s.state.activeBuildingId = copy.id;
          s.state.floors = copy.floors;
          const firstFloor = copy.floors[0];
          s.state.activeFloorId = firstFloor?.id;
          s.state.rooms = firstFloor?.rooms ?? [];
          s.selectedRoomId = firstFloor?.rooms?.[0]?.id ?? null;
          s.revision += 1;
        }),
      setActiveBuilding: (id) =>
        set((s) => {
          if (!s.state.buildings || s.state.activeBuildingId === id) return;
          // Snapshot current.
          const current = s.state.buildings.find((b) => b.id === s.state.activeBuildingId);
          if (current && s.state.floors) current.floors = s.state.floors;
          const target = s.state.buildings.find((b) => b.id === id);
          if (!target) return;
          s.state.activeBuildingId = id;
          s.state.floors = target.floors;
          const f = target.floors[0];
          s.state.activeFloorId = f?.id;
          s.state.rooms = f?.rooms ?? [];
          s.selectedRoomId = f?.rooms?.[0]?.id ?? null;
          s.revision += 1;
        }),

      addMfgRule: (rule) =>
        set((s) => {
          s.state.mfgRules = s.state.mfgRules ?? [];
          s.state.mfgRules.push(rule);
          s.revision += 1;
        }),
      updateMfgRule: (id, patch) =>
        set((s) => {
          const r = s.state.mfgRules?.find((x) => x.id === id);
          if (r) Object.assign(r, patch);
          s.revision += 1;
        }),
      removeMfgRule: (id) =>
        set((s) => {
          if (!s.state.mfgRules) return;
          s.state.mfgRules = s.state.mfgRules.filter((x) => x.id !== id);
          s.revision += 1;
        }),
      reorderMfgRule: (id, newIndex) =>
        set((s) => {
          if (!s.state.mfgRules) return;
          const idx = s.state.mfgRules.findIndex((x) => x.id === id);
          if (idx < 0) return;
          const clamped = Math.max(0, Math.min(s.state.mfgRules.length - 1, newIndex));
          const [item] = s.state.mfgRules.splice(idx, 1);
          s.state.mfgRules.splice(clamped, 0, item);
          s.revision += 1;
        }),
      addWorkscope: (scope) =>
        set((s) => {
          s.state.workscopes = s.state.workscopes ?? [];
          s.state.workscopes.push(scope);
          s.revision += 1;
        }),
      updateWorkscope: (id, patch) =>
        set((s) => {
          const w = s.state.workscopes?.find((x) => x.id === id);
          if (w) Object.assign(w, patch);
          s.revision += 1;
        }),
      removeWorkscope: (id) =>
        set((s) => {
          if (!s.state.workscopes) return;
          s.state.workscopes = s.state.workscopes.filter((x) => x.id !== id);
          if (s.state.activeWorkscopeId === id) s.state.activeWorkscopeId = undefined;
          s.revision += 1;
        }),
      setActiveWorkscopeId: (id) =>
        set((s) => {
          s.state.activeWorkscopeId = id;
          s.revision += 1;
        }),
      applyCollabStockSelections: sheets => set(s => {
        if (equalDocument(s.state.stockSelections ?? [], sheets)) return;
        s.state.stockSelections = sheets;
        s.revision += 1;
      }),
      specifySheet: (sheet, clear) =>
        set((s) => {
          const key = sheetScheduleKey(sheet.finish, sheet.core, sheet.thick);
          const other = (s.state.stockSelections ?? []).filter(item => sheetScheduleKey(item.finish, item.core, item.thick) !== key);
          s.state.stockSelections = clear ? other : [...other, sheet];
          s.revision += 1;
        }),
      setMachineProfiles: (profiles) =>
        set((s) => {
          s.state.machineProfiles = profiles;
          s.revision += 1;
        }),
    };
    }),
    {
      // A history entry restores the document and its selection. Save receipts
      // and edit locks belong to the current session, even after an undo.
      partialize: ({ state, selectedRoomId, selectedModuleId }) => ({ state, selectedRoomId, selectedModuleId }),
      equality: (a, b) => a.state === b.state,
      limit: HISTORY_LIMIT,
    }
  )
);

export const temporalStore = useDesignStore.temporal;

/** Use the regular edit actions, including relationship cleanup, with one Undo entry. */
export function groupDesignHistory(edit: () => void) {
  const history = temporalStore.getState();
  if (!history.isTracking) { edit(); return; }
  const { state, selectedRoomId, selectedModuleId } = useDesignStore.getState();
  history.pause();
  try {
    edit();
  } finally {
    history.resume();
    if (useDesignStore.getState().state !== state) temporalStore.setState({
      pastStates: [...history.pastStates, { state, selectedRoomId, selectedModuleId }].slice(-HISTORY_LIMIT),
      futureStates: [],
    });
  }
}

export function receiveSharedEdits(apply: () => void) {
  const before = useDesignStore.getState().state;
  const history = temporalStore.getState();
  if (history.isTracking) history.pause();
  try {
    apply();
  } finally {
    if (history.isTracking) history.resume();
    const after = useDesignStore.getState().state;
    if (before !== after && (history.pastStates.length || history.futureStates.length)) {
      const patch = sharedHistoryPatch(before, after);
      if (patch) {
        const rebase = (entries: typeof history.pastStates) => {
          let adjacent = after;
          return entries.slice().reverse().flatMap(entry => {
            if (!entry.state) return [entry];
            const state = patch(entry.state) as DesignState;
            if (equalDocument(state, adjacent)) return [];
            adjacent = state;
            return [{ ...entry, state }];
          }).reverse();
        };
        temporalStore.setState({ pastStates: rebase(history.pastStates), futureStates: rebase(history.futureStates) });
      }
    }
  }
}

const rawStoreSetState = useDesignStore.setState.bind(useDesignStore) as (
  partial: unknown,
  replace?: boolean
) => void;
useDesignStore.setState = ((partial, replace) => {
  if (workflowWriteBypass > 0 || !useDesignStore.getState().workflowLocked) {
    rawStoreSetState(partial, replace);
    return;
  }
  if (typeof partial !== 'function') {
    const cur = useDesignStore.getState();
    const next = partial as Partial<DesignStore>;
    const revChanged = next != null && 'revision' in next && next.revision !== cur.revision;
    const stateChanged = next != null && 'state' in next && next.state !== cur.state;
    if (revChanged || stateChanged) {
      notifyWorkflowLocked();
      return;
    }
    rawStoreSetState(partial, replace);
    return;
  }
  try {
    rawStoreSetState((draft: WritableDraft<DesignStore>) => {
      const beforeRev = draft.revision;
      const beforeState = draft.state;
      (partial as (s: WritableDraft<DesignStore>) => void)(draft);
      if (draft.revision !== beforeRev || draft.state !== beforeState) {
        const err = new Error('WORKFLOW_LOCKED');
        err.name = 'WORKFLOW_LOCKED';
        throw err;
      }
    });
  } catch (err) {
    if (isWorkflowLockError(err)) {
      notifyWorkflowLocked();
      return;
    }
    throw err;
  }
}) as typeof useDesignStore.setState;

// Optional object fields disappear in JSON. Their absence in an echoed save
// must not turn that receipt into a new document or erase local edit history.
function equalDocument(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) || Array.isArray(b))
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v,i) => equalDocument(v, b[i]));
  const left = a as Record<string, unknown>, right = b as Record<string, unknown>;
  for (const key of Object.keys(left)) {
    if (!equalDocument(left[key], Object.hasOwn(right, key) ? right[key] : undefined)) return false;
  }
  return Object.keys(right).every(key => right[key] === undefined || Object.hasOwn(left, key));
}

const originalUndo = temporalStore.getState().undo;
const originalRedo = temporalStore.getState().redo;
function restoreHistory(action: typeof originalUndo, steps?: number) {
  const prior = useDesignStore.getState().state;
  action(steps);
  const restored = useDesignStore.getState();
  const state = recordDrawingReferences(restored.state, restored.state.sheets, prior);
  const history = temporalStore.getState();
  // Restoring retired drawing numbers must not add an undo entry or discard redo.
  if (history.isTracking) history.pause();
  try { useDesignStore.setState({ state, revision: restored.revision + 1 }); }
  finally { if (history.isTracking) history.resume(); }

  const workspace = useWorkspaceStore.getState();
  const remaining = workspace.selectionMulti.filter(selection => {
    if (selection.kind !== 'module') return true;
    const before = prior.rooms.find(room => room.id === selection.parentId);
    if (!before?.modules.some(module => module.id === selection.id)) return true;
    const after = state.rooms.find(room => room.id === selection.parentId);
    return after?.modules.some(module => module.id === selection.id);
  });
  if (remaining.length !== workspace.selectionMulti.length) workspace.setMarqueeSelection(remaining);
}
temporalStore.setState({
  undo: (steps) => {
    if (useDesignStore.getState().workflowLocked) {
      if (temporalStore.getState().pastStates.length > 0) notifyWorkflowLocked();
      return;
    }
    if (!temporalStore.getState().pastStates.length) return;
    restoreHistory(originalUndo, steps);
  },
  redo: (steps) => {
    if (useDesignStore.getState().workflowLocked) {
      if (temporalStore.getState().futureStates.length > 0) notifyWorkflowLocked();
      return;
    }
    if (!temporalStore.getState().futureStates.length) return;
    restoreHistory(originalRedo, steps);
  },
});

export function useTemporal<T>(selector: (s: TemporalState<Pick<DesignStore, 'state' | 'selectedRoomId' | 'selectedModuleId'>>) => T): T {
  return useStore(temporalStore, selector);
}

export function projectMaterialUnitType(module: Module): NonNullable<Module['materialRule']>['unitType'] {
  const sku = module.catalogItemId?.replace(/^built-in:cab:/, '') ?? '';
  return module.type === 'wall' && module.wallRo ? 'wall-ro' :
    /^ktall-/.test(sku) ? 'tall' : /^(?:k|w)loft(?:-|$)/.test(sku) ? 'loft' : module.type;
}

function applyProjectMaterialRule(room: Space, module: Module, settings?: import('@lamna/types').ProjectSettings): Module {
  if (module.materialRule) return module;
  if (module.type === 'massing') return module;
  const unitType = projectMaterialUnitType(module);
  const explicit = (room.projectMaterialRules ?? settings?.rules)?.find(candidate =>
    candidate.roomCategory === room.category && candidate.unitType === unitType);
  const defaultCore = defaultProjectCarcaseCore(room.category, unitType);
  const rule = explicit ? { ...explicit, shutterCore: explicit.shutterCore || DEFAULT_SHUTTER_CORE } : {
    roomCategory: room.category ?? 'other', unitType, carcassCore: defaultCore, shutterCore: DEFAULT_SHUTTER_CORE,
    inner: null, edgeBandCode: '', hingeSku: '', runnerSku: undefined, tandemSku: undefined,
  };
  const configured = { ...module, materialRule: rule };
  const options = componentFittingOptions(module);
  const fitting = options.find(option => (option.role === 'runner' && option.sku === rule.runnerSku) ||
    (option.role === 'tandem-box' && option.sku === rule.tandemSku));
  const refs = [...(module.catalogAccessoryRefs ?? [])];
  if (fitting) {
    const issue = componentFittingIssue(module, fitting.sku, fitting.profile);
    if (issue) toast.warning(issue);
    else {
      configured.catalogAccessoryRefs = [...refs.filter(ref => !['runner', 'slide', 'tandem-box'].includes(ref.role ?? '')), {
        ...fittingRef(fitting.sku, fitting.role, module.drawers, fitting.id),
        metalDrawerProfile: fitting.profile,
      }];
    }
  }
  configured.catalogAccessoryRefs = resolveDefaultFittings(configured);
  if (!rule.hingeSku || hingeFamilies.some(family => family.id === rule.hingeSku) ||
    isSlidingWardrobe(module) || module.catalogAccessoryRefs?.some(ref => ref.role === 'hinge')) return configured;
  const hinge = BUILTIN_SUPPLY_CATALOG.find(item =>
    (item.subCategory === 'hw-hinge' || item.subCategory === 'hw-hinge-special') &&
    item.skuCode === rule.hingeSku) ?? supplierHingeArticle(undefined, rule.hingeSku);
  const qty = panelsOf(module).filter(panel => panel.role === 'shutter')
    .reduce((count, panel) => count + hingeCountForHeightMm(panel.length), 0);
  if (!hinge?.id || !qty) return configured;
  return { ...configured, catalogAccessoryRefs: [...(configured.catalogAccessoryRefs ?? []), {
    catalogItemId: hinge.id, role: 'hinge', hardwareSku: rule.hingeSku, qty,
  }] };
}

function resolveDefaultFittings(module: Module): Module['catalogAccessoryRefs'] {
  const rule = module.materialRule;
  if (!rule) return module.catalogAccessoryRefs;
  const original = module.catalogAccessoryRefs ?? [];
  let refs = original;
  const runnerFamily = runnerFamilies.find(family => family.id === rule.runnerSku);
  const isRunner = (ref: (typeof original)[number]) => ref.role === 'runner' || ref.role === 'slide';
  if (runnerFamily && !refs.some(ref => isRunner(ref) && !ref.fittingFamily)) {
    const selected = resolveDrawerRunner(module, runnerFamily.id);
    refs = refs.filter(ref => !isRunner(ref));
    if (selected) {
      const old = original.find(ref => ref.fittingFamily === runnerFamily.id && ref.hardwareSku === selected.sku);
      refs.push({ ...(old ?? fittingRef(selected.sku, 'runner', module.drawers, 'built-in:' + selected.id)),
        fittingFamily: runnerFamily.id, qty: module.drawers });
    }
  }
  const drawerFamily = drawerSystemFamilies.find(family => family.id === rule.tandemSku);
  if (drawerFamily && !refs.some(ref => ref.role === 'tandem-box' && !ref.fittingFamily)) {
    const selected = resolveDrawerSystem(module, drawerFamily.id);
    refs = refs.filter(ref => ref.role !== 'tandem-box');
    if (selected) {
      const old = original.find(ref => ref.fittingFamily === drawerFamily.id && ref.hardwareSku === selected.sku);
      refs.push({ ...(old ?? fittingRef(selected.sku, 'tandem-box', module.drawers, selected.id)),
        fittingFamily: drawerFamily.id, qty: module.drawers, metalDrawerProfile: selected.profile,
        ...(selected.catalogue && { qualification: 'unresolved' as const }) });
    }
  }
  const hingeFamily = hingeFamilies.find(family => family.id === rule.hingeSku);
  if (hingeFamily && !refs.some(ref => ref.role === 'hinge' && !ref.fittingFamily)) {
    refs = refs.filter(ref => ref.role !== 'hinge');
    const sku = resolveHingeSku(hingeFamily.id, module.shutterMounting);
    const qty = isSlidingWardrobe(module) ? 0 : panelsOf(module).filter(panel => panel.role === 'shutter')
      .reduce((count, panel) => count + hingeCountForHeightMm(panel.length), 0);
    const id = sku && BUILTIN_SUPPLY_CATALOG.find(item => item.skuCode === sku)?.id;
    if (sku && id && qty) {
      const old = original.find(ref => ref.fittingFamily === hingeFamily.id && ref.hardwareSku === sku);
      refs.push({ ...(old ?? fittingRef(sku, 'hinge', qty, id)), fittingFamily: hingeFamily.id, qty });
    }
  }
  return refs === original ? module.catalogAccessoryRefs : refs;
}
