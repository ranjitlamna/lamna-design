import { evaluateModuleCsgOps } from '../lib/csgEntityEval';
import { buildJaaliSweepsAndOps, type JaaliApplyParams } from '../lib/jaaliApply';
import { bufferGeometryToImportMesh, importMeshToBufferGeometry } from '../lib/meshPushPull';
import { scaleGeometryToDimensions } from '../lib/meshEdit';
import type { CsgEntityRef, CsgOp } from '@lamna/types';
import { create, useStore } from 'zustand';
import { toast } from 'sonner';
import { sampleSpline } from '@lamna/parametric';
import { newId } from '../lib/ids';
import { temporal } from 'zundo';
import { immer } from 'zustand/middleware/immer';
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
  Floor,
  FloorTiling,
  Layer,
  LayerSet,
  LeaderNote,
  LightFixture,
  MfgRule,
  Module,
  ModuleFinish,
  ModuleStyle,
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
  WallTreatment,
  WardrobeInternal,
  WindowOpening,
  Worktop,
} from '@lamna/types';
import { DEFAULT_LAYERS } from '@lamna/types';
import {
  clearPlanHiddenInRoom,
  hidePlanKeysInRoom,
  isolatePlanInRoom,
} from '../lib/planEntityHide';

const HISTORY_LIMIT = 30;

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
  setState: (next: DesignState, opts?: { resetHistory?: boolean }) => void;
  hydrateFromServer: (state: DesignState, serverRevision: number) => void;
  markSaved: (serverRevision: number) => void;
  hasUnsavedChanges: () => boolean;
  selectModule: (id: string | null) => void;
  selectRoom: (id: string | null) => void;
  addRoom: (room: Space) => void;
  removeRoom: (id: string) => void;
  renameRoom: (id: string, name: string) => void;
  setRoomCategory: (id: string, category: NonNullable<Space['category']> | undefined) => void;
  setKwPrefs: (
    category: 'kitchen' | 'wardrobe',
    patch: Partial<NonNullable<DesignState['kwPrefs']>[number]> | null
  ) => void;
  setRoomIbl: (id: string, ibl: Space['ibl']) => void;
  addModule: (roomId: string, module: Module) => void;
  /** BI-X3 deepen — batch-add AI modules in one undo step. */
  applyAiModules: (entries: Array<{ roomId: string; module: Module }>) => void;
  applyAiWalls: (entries: Array<{ roomId: string; wall: Wall }>) => void;
  updateModule: (roomId: string, id: string, patch: Partial<Module>) => void;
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
  setDesignName: (name: string) => void;
  /** B3 — job-level construction method override (beats room / type / org). */
  setJobConstructionMethod: (constructionMethodId: string | undefined) => void;
  setRoomConstructionMethod: (roomId: string, constructionMethodId: string | undefined) => void;
  setWallPaint: (roomId: string, wallId: string, color: string | null) => void;
  setWallSidePaint: (roomId: string, wallId: string, side: 'inside' | 'outside', color: string | null) => void;
  setWallTilePattern: (
    roomId: string,
    wallId: string,
    pattern: NonNullable<WallTreatment['tilePattern']> | null
  ) => void;
  setFalseCeiling: (
    roomId: string,
    config: { enabled: boolean; dropMm: number; color?: string; lights?: number } | null
  ) => void;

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
  replaceRoomLinearDimensions: (roomId: string, dimensions: Dimension[]) => void;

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
  addLight: (roomId: string, l: LightFixture) => void;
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
  addWorktop: (roomId: string, w: Worktop) => void;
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
  removeSheet: (id: string) => void;
  // Decor instances
  addDecor: (roomId: string, d: DecorInstance) => void;
  updateDecor: (roomId: string, id: string, patch: Partial<DecorInstance>) => void;
  removeDecor: (roomId: string, id: string) => void;
  // Wardrobe internal kit (mirrors, glass, pull-outs — BOQ + preview)
  addWardrobeInternal: (roomId: string, row: WardrobeInternal) => void;
  updateWardrobeInternal: (roomId: string, id: string, patch: Partial<WardrobeInternal>) => void;
  removeWardrobeInternal: (roomId: string, id: string) => void;
  // Camera bookmarks (design-wide)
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
  // Manufacturing rules
  addMfgRule: (rule: MfgRule) => void;
  updateMfgRule: (id: string, patch: Partial<MfgRule>) => void;
  removeMfgRule: (id: string) => void;
  reorderMfgRule: (id: string, newIndex: number) => void;
}

const initialState: DesignState = {
  designName: 'Untitled',
  rooms: [],
};

export const useDesignStore = create<DesignStore>()(
  temporal(
    immer((set, get) => ({
      revision: 0,
      state: initialState,
      selectedModuleId: null,
      selectedRoomId: null,
      lastSavedRevision: 0,
      serverRevision: 0,

      setState: (next, opts) => {
        set((s) => {
          s.state = next;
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
        set((s) => {
          s.state = state;
          s.revision = 0;
          s.lastSavedRevision = 0;
          s.serverRevision = serverRevision;
          s.selectedModuleId = null;
          s.selectedRoomId = state.rooms[0]?.id ?? null;
        });
        useDesignStore.temporal.getState().clear();
      },

      markSaved: (serverRevision) => {
        set((s) => {
          s.lastSavedRevision = s.revision;
          s.serverRevision = serverRevision;
        });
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
          s.state.rooms.push(room);
          s.selectedRoomId = room.id;
          s.revision += 1;
        }),

      removeRoom: (id) =>
        set((s) => {
          s.state.rooms = s.state.rooms.filter((r) => r.id !== id);
          if (s.selectedRoomId === id) s.selectedRoomId = s.state.rooms[0]?.id ?? null;
          s.revision += 1;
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

      setRoomIbl: (id, ibl) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === id);
          if (r) r.ibl = ibl;
          s.revision += 1;
        }),

      addModule: (roomId, mod) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (r) r.modules.push(mod);
          s.selectedModuleId = mod.id;
          s.revision += 1;
        }),

      applyAiModules: (entries) =>
        set((s) => {
          if (!entries.length) return;
          for (const { roomId, module } of entries) {
            const r = s.state.rooms.find((x) => x.id === roomId);
            if (r) r.modules.push(module);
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

      updateModule: (roomId, id, patch) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          const m = r.modules.find((mm) => mm.id === id);
          if (!m) return;
          Object.assign(m, patch);
          if (m.csgOps?.length) {
            try {
              const baked = evaluateModuleCsgOps(r, m);
              if (baked) m.importMeshGeometry = baked;
            } catch {
              toast.error('Boolean replay failed — kept previous mesh.');
            }
          }
          s.revision += 1;
        }),

      removeModule: (roomId, id) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (r) r.modules = r.modules.filter((m) => m.id !== id);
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
          src.walls = src.walls.filter((w) => !idSet.has(w.id));
          const id = newId('room');
          s.state.rooms.push({
            id,
            name: name ?? `Room ${s.state.rooms.length + 1}`,
            walls: moved,
            modules: [],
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
          const geom = 'start' in patch || 'end' in patch;
          if (geom && r.constraints?.some((c) => c.refs.includes(id))) {
            toast.message('Wall geometry changed', {
              description: 'Constraints reference this wall — use Apply constraints if the plan should be re-solved.',
            });
          }
          Object.assign(w, patch);
          s.revision += 1;
        }),

      removeWall: (roomId, wallId) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (r) r.walls = r.walls.filter((w) => w.id !== wallId);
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
          const existing = r.wallTreatments.find((t) => t.wallId === wallId);
          if (color === null) {
            if (existing && !existing.tilePattern) {
              r.wallTreatments = r.wallTreatments.filter((t) => t.wallId !== wallId);
            } else if (existing) {
              delete existing.paintColor;
            }
          } else if (existing) {
            existing.paintColor = color;
          } else {
            r.wallTreatments.push({ wallId, paintColor: color });
          }
          s.revision += 1;
        }),

      setWallSidePaint: (roomId, wallId, side, color) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          r.wallTreatments = r.wallTreatments ?? [];
          let t = r.wallTreatments.find((x) => x.wallId === wallId);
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
          const existing = r.wallTreatments.find((t) => t.wallId === wallId);
          if (pattern === null) {
            if (existing && !existing.paintColor) {
              r.wallTreatments = r.wallTreatments.filter((t) => t.wallId !== wallId);
            } else if (existing) {
              delete existing.tilePattern;
            }
          } else if (existing) {
            existing.tilePattern = pattern;
          } else {
            r.wallTreatments.push({ wallId, tilePattern: pattern });
          }
          s.revision += 1;
        }),

      setFalseCeiling: (roomId, config) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          if (config === null) delete r.falseCeiling;
          else r.falseCeiling = config;
          s.revision += 1;
        }),

      addDoor: (roomId, door) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          r.doors = r.doors ?? [];
          r.doors.push(door);
          s.revision += 1;
        }),
      updateDoor: (roomId, id, patch) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.doors) return;
          const d = r.doors.find((x) => x.id === id);
          if (d) Object.assign(d, patch);
          s.revision += 1;
        }),
      removeDoor: (roomId, id) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.doors) return;
          r.doors = r.doors.filter((d) => d.id !== id);
          s.revision += 1;
        }),

      addWindow: (roomId, w) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          r.windows = r.windows ?? [];
          r.windows.push(w);
          s.revision += 1;
        }),
      updateWindow: (roomId, id, patch) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.windows) return;
          const w = r.windows.find((x) => x.id === id);
          if (w) Object.assign(w, patch);
          s.revision += 1;
        }),
      removeWindow: (roomId, id) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.windows) return;
          r.windows = r.windows.filter((w) => w.id !== id);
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
          if (d) Object.assign(d, patch);
          s.revision += 1;
        }),
      removeDimension: (roomId, id) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.dimensions) return;
          r.dimensions = r.dimensions.filter((d) => d.id !== id);
          s.revision += 1;
        }),
      replaceRoomLinearDimensions: (roomId, dimensions) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          r.dimensions = dimensions;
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

      addLight: (roomId, l) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          r.lights = r.lights ?? [];
          r.lights.push(l);
          s.revision += 1;
        }),
      updateLight: (roomId, id, patch) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.lights) return;
          const l = r.lights.find((x) => x.id === id);
          if (l) Object.assign(l, patch);
          s.revision += 1;
        }),
      removeLight: (roomId, id) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.lights) return;
          r.lights = r.lights.filter((l) => l.id !== id);
          s.revision += 1;
        }),

      addConstraint: (roomId, c) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          r.constraints = r.constraints ?? [];
          r.constraints.push(c);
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
        // Defer to the parametric solver so we don't pull a heavy import into
        // the store module path. The store action only swaps wall arrays.
        import('@lamna/parametric').then(({ solveConstraints }) => {
          set((s) => {
            const r = s.state.rooms.find((x) => x.id === roomId);
            if (!r || !r.constraints?.length) return;
            r.walls = solveConstraints(r.walls, r.constraints);
            s.revision += 1;
          });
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
          r.moduleStyles = r.moduleStyles ?? [];
          const i = r.moduleStyles.findIndex((m) => m.moduleId === style.moduleId);
          if (i >= 0) r.moduleStyles[i] = style;
          else r.moduleStyles.push(style);
          s.revision += 1;
        }),
      removeModuleStyle: (roomId, moduleId) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.moduleStyles) return;
          r.moduleStyles = r.moduleStyles.filter((m) => m.moduleId !== moduleId);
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

      addWorktop: (roomId, w) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          r.worktops = r.worktops ?? [];
          r.worktops.push(w);
          s.revision += 1;
        }),
      updateWorktop: (roomId, id, patch) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.worktops) return;
          const a = r.worktops.find((x) => x.id === id);
          if (a) Object.assign(a, patch);
          s.revision += 1;
        }),
      removeWorktop: (roomId, id) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.worktops) return;
          r.worktops = r.worktops.filter((a) => a.id !== id);
          s.revision += 1;
        }),

      hidePlanSelection: (roomId, selectionKeys) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          hidePlanKeysInRoom(r, roomId, new Set(selectionKeys));
          s.revision += 1;
        }),
      isolatePlanSelection: (roomId, selectionKeys) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          isolatePlanInRoom(r, roomId, new Set(selectionKeys));
          s.revision += 1;
        }),
      unhideAllPlanEntities: () =>
        set((s) => {
          for (const r of s.state.rooms) clearPlanHiddenInRoom(r);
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
      removeSheet: (id) =>
        set((s) => {
          if (!s.state.sheets) return;
          s.state.sheets = s.state.sheets.filter((x) => x.id !== id);
          s.revision += 1;
        }),

      addDecor: (roomId, d) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r) return;
          r.decor = r.decor ?? [];
          r.decor.push(d);
          s.revision += 1;
        }),
      updateDecor: (roomId, id, patch) =>
        set((s) => {
          const r = s.state.rooms.find((x) => x.id === roomId);
          if (!r?.decor) return;
          const a = r.decor.find((x) => x.id === id);
          if (a) Object.assign(a, patch);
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
          const f = s.state.floors?.find((x) => x.id === floorId);
          if (!f) return;
          if (slab) f.slab = slab;
          else delete f.slab;
          s.revision += 1;
        }),
      setFloorRoof: (floorId, roof) =>
        set((s) => {
          const f = s.state.floors?.find((x) => x.id === floorId);
          if (!f) return;
          if (roof) f.roof = roof;
          else delete f.roof;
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
    })),
    {
      // Phase 3 fix: O(1) equality via revision counter, NOT JSON.stringify.
      equality: (a, b) => a.revision === b.revision,
      limit: HISTORY_LIMIT,
    }
  )
);

export const temporalStore = useDesignStore.temporal;

export function useTemporal<T>(selector: (s: TemporalState<DesignStore>) => T): T {
  return useStore(temporalStore, selector);
}

/** Stable signature for derived selectors (cutlist etc.) - avoid stringifying. */
export function moduleSignature(state: DesignState): string {
  let sig = '';
  for (const r of state.rooms) {
    for (const m of r.modules) {
      sig += `${m.id}:${m.type}:${m.width}x${m.height}x${m.depth}:${m.shelves}/${m.drawers}|`;
    }
  }
  return sig;
}
