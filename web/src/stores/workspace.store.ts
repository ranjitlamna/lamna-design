import { create } from 'zustand';
import { useStore } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { DisplayLengthUnit } from '../lib/lengthDisplay';

/**
 * Workspace store: holds the *editor shell* state — active tool, view mode,
 * selection, dock layout, dialog/palette open state. Kept deliberately
 * separate from the design store (which holds the user's actual model).
 *
 * SELECTOR STABILITY RULE
 * -----------------------
 * Every selector exported from this file must return either a primitive or a
 * reference-stable object. Never compute a fresh array/object inside a
 * selector — Zustand 5 uses Object.is for snapshot equality and a fresh
 * reference will trigger an infinite re-render loop. See web/AGENTS.md.
 */

export type Tool =
  | 'select'
  | 'wall'
  | 'door'
  | 'window'
  | 'tile'
  | 'measure'
  | 'sketcher'
  | 'pan'
  | 'zoom'
  | 'furnish'
  | 'column'
  | 'beam'
  | 'section'
  | 'angular'
  | 'comment'
  | 'filler'
  | 'worktop'
  // Batch 4 — CAD draft primitives.
  | 'draft-line'
  | 'draft-polyline'
  | 'hatch'
  | 'offset'
  | 'fillet'
  | 'trim'
  // Batch 6 — 3D massing push/pull.
  | 'massing'
  // T-W3b — sketch rect/circle/arc on a picked 3D face, extrude to massing.
  | 'sketch-3d';

export type Sketch3dShape = 'rect' | 'circle' | 'arc';

export interface Sketch3dPlane {
  /** Origin on the face (mm, Three.js world). */
  o: [number, number, number];
  /** Outward unit normal (extrusion +local Y on the new massing). */
  n: [number, number, number];
  u: [number, number, number];
  v: [number, number, number];
}

export interface Sketch3dSession {
  roomId: string;
  /** Locked sketch plane after the first face pick. */
  plane: Sketch3dPlane;
  /** UV samples in plane space (mm). */
  pts: { u: number; v: number }[];
  /** Live cursor projection while drawing (mm). */
  hover: { u: number; v: number } | null;
}

export type ViewMode =
  | 'plan'
  | '3d'
  | 'split'
  | 'split-pe'
  | 'quad'
  | 'elevation'
  | 'section'
  | 'walkthrough';

export type SelectionKind =
  | 'none'
  | 'room'
  | 'wall'
  | 'module'
  | 'door'
  | 'window'
  | 'tiling'
  | 'falseCeiling'
  | 'dimension'
  | 'column'
  | 'beam'
  | 'comment'
  | 'filler'
  | 'worktop'
  | 'wardrobe-internal';

export interface Selection {
  kind: SelectionKind;
  /** Primary id, e.g. moduleId, wallId. Empty string if none. */
  id: string;
  /** Optional parent id (e.g. the room a module belongs to). */
  parentId?: string;
}

const NO_SELECTION: Selection = { kind: 'none', id: '' };

/** Stable key for deduping / toggling multi-select entries. */
export function selectionKey(s: Selection): string {
  return `${s.kind}|${s.id}|${s.parentId ?? ''}`;
}

function dedupeSelections(items: Selection[]): Selection[] {
  const m = new Map<string, Selection>();
  for (const s of items) {
    if (s.kind === 'none' || !s.id) continue;
    m.set(selectionKey(s), s);
  }
  return [...m.values()];
}

function syncPrimarySelectionFromMulti(multi: Selection[]): Selection {
  if (multi.length === 1) return multi[0];
  return NO_SELECTION;
}

function multiKeysEqual(a: Selection[], b: Selection[]): boolean {
  if (a.length !== b.length) return false;
  const sa = a.map(selectionKey).sort();
  const sb = b.map(selectionKey).sort();
  return sa.every((k, i) => k === sb[i]);
}

/** Panel ids used across the dock manager. Keeping them as a closed union
 * means we get autocomplete and the panel registry is type-safe. */
export type PanelId =
  | 'tool-rail'
  | 'inspector'
  | 'catalog'
  | 'cutlist'
  | 'render'
  | 'rooms'
  | 'tracing'
  | 'minimap'
  | 'materials'
  | 'history'
  | 'comments'
  | 'floors'
  | 'lamnaplus'
  | 'hardware'
  | 'share'
  | 'stylepacks'
  | 'quote'
  | 'structure'
  | 'lighting'
  | 'sheets'
  | 'buildings'
  | 'layers'
  | 'mfg-rules'
  | 'interop'
  | 'project-hub'
  | 'component-designer'
  | 'asset-packs'
  | 'vendor-store'
  | 'sales-channels'
  | 'photometric'
  | 'world-site'
  | 'kw-prefs'
  | 'design-templates'
  | 'bake-views'
  | 'design-tours';

export type DockZone = 'left' | 'right' | 'bottom' | 'floating';

export interface DockSlot {
  /** Which dock zone this panel currently lives in. */
  zone: DockZone;
  /** Whether the panel is collapsed (header visible, body hidden). */
  collapsed: boolean;
  /** Whether the panel is visible at all. */
  visible: boolean;
  /** Tab order within its zone. Lower goes first. */
  order: number;
  /** For floating panels, the last known viewport position. */
  floatX?: number;
  floatY?: number;
  floatW?: number;
  floatH?: number;
}

export interface PanelSizes {
  /** Percentage width of the left dock zone (0-100). */
  left: number;
  /** Percentage width of the right dock zone (0-100). */
  right: number;
  /** Percentage height of the bottom dock zone (0-100). */
  bottom: number;
}

export interface WorkspaceLayout {
  /** Dock slot map, keyed by panel id. */
  slots: Record<PanelId, DockSlot>;
  sizes: PanelSizes;
  /** Optional name when saved as a preset. */
  name?: string;
}

export interface WorkspaceState {
  activeTool: Tool;
  /** Tool to revert to when releasing pan/zoom modifier. */
  previousTool: Tool;
  viewMode: ViewMode;
  selection: Selection;
  /**
   * Plan multi-select (marquee / shift-click). When length ≤ 1, `selection`
   * mirrors the sole entry; when length > 1, `selection` is `none` and the
   * inspector shows a multi-select stub.
   */
  selectionMulti: Selection[];
  /** Live cursor position in world (mm) coords from the 2D canvas. */
  cursorWorldX: number;
  cursorWorldY: number;
  /** Length/angle hints surfaced by the active tool in the HUD. */
  hudLength: number | null;
  hudAngle: number | null;
  hudSnapTarget: string | null;
  /** Dock layout. */
  layout: WorkspaceLayout;
  /** Modal/palette state (kept here so any component can open them). */
  paletteOpen: boolean;
  presentMode: boolean;
  shortcutsOpen: boolean;
  /** Phase 11 UX — id of the panel currently shown as a wide centered dialog
   *  (overrides the dock for data-dense panels like Catalog, Cutlist, Quote
   *  that need horizontal room). `null` means no dialog is open. */
  widePanel: PanelId | null;
  /** Toggleable visual layers on the 2D canvas. */
  showAutoDimensions: boolean;
  showSnapGuides: boolean;
  showGrid: boolean;
  /** 3D scene lighting controls. `daylightHour` is 0-24 (12 = noon).
   * `lightsOn` toggles all interior fixtures in the walkthrough. */
  daylightHour: number;
  lightsOn: boolean;
  /** Lighting overlays. `heatmap` toggles the floor-plane lux map in 3D
   *  preview; future flags (contour, falsecolor) live alongside. */
  lights: { heatmap: boolean };
  /** Pending comment anchor placed by the comment tool. The
   *  `CommentsPanel` reads this on render to populate the next comment
   *  with the click location, then clears it once posted/cancelled. */
  pendingCommentAnchor: { roomId: string; x: number; y: number } | null;
  /**
   * Bounds of the currently visible world rect on the 2D floor plan,
   * republished by `<FloorPlan>` whenever the camera or canvas size
   * changes. The mini-map subscribes to this so it can paint the
   * "you are here" overlay without sharing camera state directly.
   */
  planViewport: { roomId: string | null; minX: number; minY: number; maxX: number; maxY: number } | null;
  /** Render quality preset for Preview3D post-fx. `low` = no effects, `med`
   *  = AO + contact shadows, `high` = AO + contact shadows + bloom. */
  qualityFx: 'low' | 'med' | 'high';
  /** 0 = assembled, 1 = fully exploded. ModuleMesh interpolates panel
   *  positions outward by this factor in the 3D preview. */
  explodedFactor: number;
  /**
   * Quest "bake-view" mode — a downscaled, low-poly walkthrough optimised
   * for standalone headsets. When on, Preview3D forces `qualityFx='low'`,
   * disables shadows + post-fx, and locks the camera to a slow orbit so
   * Quest browsers don't overheat. Decoupled from `qualityFx` so users
   * can return to their preferred quality after exiting.
   */
  bakeView: boolean;
  /**
   * How lengths are **labelled** in the editor (HUD, plan scale bar, auto
   * dimensions). Model / API coordinates remain millimetres.
   */
  displayLengthUnit: DisplayLengthUnit;
  /**
   * Optional catalog scope for `GET /catalog` + quote matrix pricing.
   * Empty string = use org defaults only.
   */
  catalogChannel: string;
  catalogRegion: string;
  /** Percent width (0–100) of the plan pane in split view; 3D gets the remainder. */
  viewportSplitPct: number;
  /** Active footprint primitive for {@link Tool} `sketch-3d`. */
  sketch3dShape: Sketch3dShape;
  /** In-progress 3D sketch session (face pick + UV points). Not persisted. */
  sketch3d: Sketch3dSession | null;

  setTool: (tool: Tool) => void;
  toggleLayer: (layer: 'showAutoDimensions' | 'showSnapGuides' | 'showGrid') => void;
  setDaylightHour: (h: number) => void;
  toggleLights: () => void;
  toggleLuxHeatmap: () => void;
  setPendingCommentAnchor: (a: { roomId: string; x: number; y: number } | null) => void;
  setPlanViewport: (v: WorkspaceState['planViewport']) => void;
  setQualityFx: (q: 'low' | 'med' | 'high') => void;
  setExplodedFactor: (f: number) => void;
  toggleBakeView: () => void;
  setDisplayLengthUnit: (u: DisplayLengthUnit) => void;
  setCatalogPricingScope: (channel: string, region: string) => void;
  setViewportSplitPct: (pct: number) => void;
  setSketch3dShape: (shape: Sketch3dShape) => void;
  setSketch3d: (session: Sketch3dSession | null) => void;
  updateSketch3d: (patch: Partial<Sketch3dSession>) => void;
  clearSketch3d: () => void;
  pushTool: (tool: Tool) => void;
  popTool: () => void;
  setViewMode: (mode: ViewMode) => void;
  select: (sel: Selection) => void;
  /** Shift-click / additive marquee: add or remove one entry from `selectionMulti`. */
  toggleSelect: (sel: Selection) => void;
  /** Replace or union (additive) the marquee / batch selection set. */
  setMarqueeSelection: (items: Selection[], opts?: { additive?: boolean }) => void;
  clearSelection: () => void;
  setCursorWorld: (x: number, y: number) => void;
  setHud: (h: { length?: number | null; angle?: number | null; snap?: string | null }) => void;
  setPanelZone: (panel: PanelId, zone: DockZone) => void;
  setPanelCollapsed: (panel: PanelId, collapsed: boolean) => void;
  togglePanelVisible: (panel: PanelId) => void;
  setPanelVisible: (panel: PanelId, visible: boolean) => void;
  setSizes: (sizes: Partial<PanelSizes>) => void;
  setLayout: (layout: WorkspaceLayout) => void;
  resetLayout: () => void;
  loadPreset: (preset: 'design' | 'manufacture' | 'present') => void;
  setPaletteOpen: (open: boolean) => void;
  togglePalette: () => void;
  setPresentMode: (on: boolean) => void;
  setShortcutsOpen: (open: boolean) => void;
  openWidePanel: (id: PanelId) => void;
  closeWidePanel: () => void;
  toggleWidePanel: (id: PanelId) => void;
}

function selectionPairUpdate(
  s: Pick<WorkspaceState, 'layout' | 'selection' | 'selectionMulti'>,
  nextMulti: Selection[]
): Pick<WorkspaceState, 'selection' | 'selectionMulti' | 'layout'> {
  const nextSel = syncPrimarySelectionFromMulti(nextMulti);
  if (nextMulti.length === 0) {
    return { selection: NO_SELECTION, selectionMulti: [] };
  }
  const slots = s.layout.slots;
  const anyRightVisible = (Object.keys(slots) as PanelId[]).some(
    (id) => id !== 'tool-rail' && slots[id]?.zone === 'right' && slots[id]?.visible
  );
  if (!anyRightVisible) {
    return {
      selection: nextSel,
      selectionMulti: nextMulti,
      layout: {
        ...s.layout,
        slots: {
          ...slots,
          inspector: { ...slots.inspector, zone: 'right', visible: true },
        },
      },
    };
  }
  return { selection: nextSel, selectionMulti: nextMulti };
}

// Phase 11 — UX declutter. Right zone now uses the "single-active" pattern
// driven by the PanelRail (one panel at a time, picked by an icon strip).
// Catalog + cutlist moved off the bottom dock and into the right zone so
// the canvas keeps its full vertical extent. Every right-zone panel starts
// hidden except `inspector` (the first thing a designer wants on selection).
const DESIGN_PRESET: WorkspaceLayout = {
  sizes: { left: 4, right: 22, bottom: 24 },
  slots: {
    'tool-rail': { zone: 'left', collapsed: false, visible: true, order: 0 },
    inspector: { zone: 'right', collapsed: false, visible: true, order: 0 },
    catalog: { zone: 'right', collapsed: false, visible: false, order: 1 },
    cutlist: { zone: 'right', collapsed: false, visible: false, order: 2 },
    render: { zone: 'right', collapsed: false, visible: false, order: 3 },
    rooms: { zone: 'right', collapsed: false, visible: false, order: 4 },
    tracing: { zone: 'right', collapsed: false, visible: false, order: 5 },
    minimap: { zone: 'floating', collapsed: false, visible: true, order: 0 },
    materials: { zone: 'right', collapsed: false, visible: false, order: 6 },
    history: { zone: 'right', collapsed: false, visible: false, order: 7 },
    comments: { zone: 'right', collapsed: false, visible: false, order: 8 },
    floors: { zone: 'left', collapsed: false, visible: false, order: 1 },
    lamnaplus: { zone: 'right', collapsed: false, visible: false, order: 9 },
    hardware: { zone: 'right', collapsed: false, visible: false, order: 10 },
    share: { zone: 'right', collapsed: false, visible: false, order: 11 },
    stylepacks: { zone: 'right', collapsed: false, visible: false, order: 12 },
    quote: { zone: 'right', collapsed: false, visible: false, order: 13 },
    structure: { zone: 'left', collapsed: false, visible: false, order: 2 },
    lighting: { zone: 'right', collapsed: false, visible: false, order: 14 },
    sheets: { zone: 'right', collapsed: false, visible: false, order: 15 },
    buildings: { zone: 'left', collapsed: false, visible: false, order: 0 },
    layers: { zone: 'left', collapsed: false, visible: false, order: 3 },
    'mfg-rules': { zone: 'right', collapsed: false, visible: false, order: 16 },
    interop: { zone: 'right', collapsed: false, visible: false, order: 17 },
    'project-hub': { zone: 'right', collapsed: false, visible: false, order: 18 },
    'component-designer': { zone: 'right', collapsed: false, visible: false, order: 19 },
    'asset-packs': { zone: 'right', collapsed: false, visible: false, order: 20 },
    'vendor-store': { zone: 'right', collapsed: false, visible: false, order: 21 },
    'sales-channels': { zone: 'right', collapsed: false, visible: false, order: 22 },
    photometric: { zone: 'right', collapsed: false, visible: false, order: 23 },
    'world-site': { zone: 'left', collapsed: false, visible: false, order: 4 },
    'kw-prefs': { zone: 'right', collapsed: false, visible: false, order: 24 },
    'design-templates': { zone: 'right', collapsed: false, visible: false, order: 25 },
    'bake-views': { zone: 'right', collapsed: false, visible: false, order: 26 },
    'design-tours': { zone: 'right', collapsed: false, visible: false, order: 27 },
  },
};

const MANUFACTURE_PRESET: WorkspaceLayout = {
  sizes: { left: 4, right: 26, bottom: 24 },
  slots: {
    'tool-rail': { zone: 'left', collapsed: false, visible: true, order: 0 },
    inspector: { zone: 'right', collapsed: false, visible: false, order: 0 },
    catalog: { zone: 'right', collapsed: false, visible: false, order: 1 },
    cutlist: { zone: 'right', collapsed: false, visible: true, order: 2 },
    render: { zone: 'right', collapsed: false, visible: false, order: 3 },
    rooms: { zone: 'right', collapsed: false, visible: false, order: 4 },
    tracing: { zone: 'right', collapsed: false, visible: false, order: 5 },
    minimap: { zone: 'floating', collapsed: false, visible: false, order: 0 },
    materials: { zone: 'right', collapsed: false, visible: false, order: 6 },
    history: { zone: 'right', collapsed: false, visible: false, order: 7 },
    comments: { zone: 'right', collapsed: false, visible: false, order: 8 },
    floors: { zone: 'left', collapsed: true, visible: false, order: 1 },
    lamnaplus: { zone: 'right', collapsed: false, visible: false, order: 9 },
    hardware: { zone: 'right', collapsed: false, visible: false, order: 10 },
    share: { zone: 'right', collapsed: false, visible: false, order: 11 },
    stylepacks: { zone: 'right', collapsed: false, visible: false, order: 12 },
    quote: { zone: 'right', collapsed: false, visible: false, order: 13 },
    structure: { zone: 'left', collapsed: true, visible: false, order: 2 },
    lighting: { zone: 'right', collapsed: false, visible: false, order: 14 },
    sheets: { zone: 'right', collapsed: false, visible: true, order: 15 },
    buildings: { zone: 'left', collapsed: true, visible: false, order: 0 },
    layers: { zone: 'left', collapsed: true, visible: false, order: 3 },
    'mfg-rules': { zone: 'right', collapsed: false, visible: true, order: 16 },
    interop: { zone: 'right', collapsed: false, visible: false, order: 17 },
    'project-hub': { zone: 'right', collapsed: false, visible: false, order: 18 },
    'component-designer': { zone: 'right', collapsed: false, visible: true, order: 19 },
    'asset-packs': { zone: 'right', collapsed: false, visible: false, order: 20 },
    'vendor-store': { zone: 'right', collapsed: false, visible: true, order: 21 },
    'sales-channels': { zone: 'right', collapsed: false, visible: false, order: 22 },
    photometric: { zone: 'right', collapsed: false, visible: false, order: 23 },
    'world-site': { zone: 'left', collapsed: true, visible: false, order: 4 },
    'kw-prefs': { zone: 'right', collapsed: false, visible: false, order: 24 },
    'design-templates': { zone: 'right', collapsed: false, visible: false, order: 25 },
    'bake-views': { zone: 'right', collapsed: false, visible: false, order: 26 },
    'design-tours': { zone: 'right', collapsed: false, visible: false, order: 27 },
  },
};

const PRESENT_PRESET: WorkspaceLayout = {
  sizes: { left: 0, right: 0, bottom: 0 },
  slots: {
    'tool-rail': { zone: 'left', collapsed: false, visible: false, order: 0 },
    inspector: { zone: 'right', collapsed: false, visible: false, order: 0 },
    catalog: { zone: 'bottom', collapsed: false, visible: false, order: 0 },
    cutlist: { zone: 'bottom', collapsed: false, visible: false, order: 1 },
    render: { zone: 'right', collapsed: false, visible: false, order: 1 },
    rooms: { zone: 'right', collapsed: false, visible: false, order: 2 },
    tracing: { zone: 'right', collapsed: false, visible: false, order: 3 },
    minimap: { zone: 'floating', collapsed: false, visible: false, order: 0 },
    materials: { zone: 'right', collapsed: false, visible: false, order: 4 },
    history: { zone: 'right', collapsed: false, visible: false, order: 5 },
    comments: { zone: 'right', collapsed: false, visible: false, order: 6 },
    floors: { zone: 'left', collapsed: false, visible: false, order: 1 },
    lamnaplus: { zone: 'right', collapsed: false, visible: false, order: 7 },
    hardware: { zone: 'right', collapsed: false, visible: false, order: 8 },
    share: { zone: 'right', collapsed: false, visible: false, order: 9 },
    stylepacks: { zone: 'right', collapsed: false, visible: false, order: 10 },
    quote: { zone: 'right', collapsed: false, visible: false, order: 11 },
    structure: { zone: 'left', collapsed: true, visible: false, order: 2 },
    lighting: { zone: 'right', collapsed: false, visible: false, order: 12 },
    sheets: { zone: 'right', collapsed: false, visible: false, order: 13 },
    buildings: { zone: 'left', collapsed: false, visible: false, order: 0 },
    layers: { zone: 'left', collapsed: false, visible: false, order: 3 },
    'mfg-rules': { zone: 'right', collapsed: false, visible: false, order: 14 },
    interop: { zone: 'right', collapsed: false, visible: false, order: 15 },
    'project-hub': { zone: 'right', collapsed: false, visible: false, order: 16 },
    'component-designer': { zone: 'right', collapsed: false, visible: false, order: 17 },
    'asset-packs': { zone: 'right', collapsed: false, visible: false, order: 18 },
    'vendor-store': { zone: 'right', collapsed: false, visible: false, order: 19 },
    'sales-channels': { zone: 'right', collapsed: false, visible: true, order: 20 },
    photometric: { zone: 'right', collapsed: false, visible: false, order: 21 },
    'world-site': { zone: 'left', collapsed: false, visible: false, order: 4 },
    'kw-prefs': { zone: 'right', collapsed: false, visible: false, order: 22 },
    'design-templates': { zone: 'right', collapsed: false, visible: false, order: 23 },
    'bake-views': { zone: 'right', collapsed: false, visible: false, order: 24 },
    'design-tours': { zone: 'right', collapsed: false, visible: false, order: 25 },
  },
};

const PRESETS: Record<'design' | 'manufacture' | 'present', WorkspaceLayout> = {
  design: DESIGN_PRESET,
  manufacture: MANUFACTURE_PRESET,
  present: PRESENT_PRESET,
};

export const useWorkspaceStore = create<WorkspaceState>()(
  persist(
    (set, get) => ({
      activeTool: 'select',
      previousTool: 'select',
      viewMode: 'split',
      selection: NO_SELECTION,
      selectionMulti: [],
      cursorWorldX: 0,
      cursorWorldY: 0,
      hudLength: null,
      hudAngle: null,
      hudSnapTarget: null,
      layout: DESIGN_PRESET,
      paletteOpen: false,
      presentMode: false,
      shortcutsOpen: false,
      widePanel: null,
      showAutoDimensions: true,
      showSnapGuides: true,
      showGrid: true,
      daylightHour: 12,
      lightsOn: true,
      lights: { heatmap: false },
      pendingCommentAnchor: null,
      planViewport: null,
      qualityFx: 'med',
      explodedFactor: 0,
      bakeView: false,
      displayLengthUnit: 'mm',
      catalogChannel: '',
      catalogRegion: '',
      viewportSplitPct: 50,
      sketch3dShape: 'rect',
      sketch3d: null,

      toggleLayer: (layer) => set((s) => ({ [layer]: !s[layer] } as Partial<WorkspaceState>)),
      setDaylightHour: (h) => set({ daylightHour: Math.max(0, Math.min(24, h)) }),
      toggleLights: () => set((s) => ({ lightsOn: !s.lightsOn })),
      toggleLuxHeatmap: () => set((s) => ({ lights: { ...s.lights, heatmap: !s.lights.heatmap } })),
      setPendingCommentAnchor: (a) => set({ pendingCommentAnchor: a }),
      setPlanViewport: (v) => set({ planViewport: v }),
      setQualityFx: (q) => set({ qualityFx: q }),
      setExplodedFactor: (f) => set({ explodedFactor: Math.max(0, Math.min(1, f)) }),
      toggleBakeView: () => set((s) => ({ bakeView: !s.bakeView })),
      setDisplayLengthUnit: (u) => set({ displayLengthUnit: u }),
      setCatalogPricingScope: (channel, region) =>
        set({ catalogChannel: channel, catalogRegion: region }),
      setViewportSplitPct: (pct) =>
        set({ viewportSplitPct: Math.min(85, Math.max(15, Math.round(pct))) }),

      setTool: (tool) =>
        set((s) => {
          if (s.activeTool === tool) return s;
          return { activeTool: tool, previousTool: tool, sketch3d: null };
        }),
      setSketch3dShape: (shape) =>
        set((s) => ({
          sketch3dShape: shape,
          sketch3d:
            s.sketch3d && s.sketch3d.pts.length > 0
              ? { ...s.sketch3d, pts: [], hover: null }
              : s.sketch3d,
        })),
      setSketch3d: (session) => set({ sketch3d: session }),
      updateSketch3d: (patch) =>
        set((s) => (s.sketch3d ? { sketch3d: { ...s.sketch3d, ...patch } } : s)),
      clearSketch3d: () => set({ sketch3d: null }),
      pushTool: (tool) =>
        set((s) =>
          s.activeTool === tool ? s : { previousTool: s.activeTool, activeTool: tool }
        ),
      popTool: () => set((s) => ({ activeTool: s.previousTool })),
      setViewMode: (mode) => set((s) => (s.viewMode === mode ? s : { viewMode: mode })),
      select: (sel) =>
        set((s) => {
          const nextMulti = sel.kind === 'none' ? [] : dedupeSelections([sel]);
          const nextSel = syncPrimarySelectionFromMulti(nextMulti);
          if (
            multiKeysEqual(nextMulti, s.selectionMulti) &&
            s.selection.kind === nextSel.kind &&
            s.selection.id === nextSel.id &&
            s.selection.parentId === nextSel.parentId
          ) {
            return s;
          }
          return selectionPairUpdate(s, nextMulti);
        }),
      toggleSelect: (sel) =>
        set((s) => {
          if (sel.kind === 'none' || !sel.id) return s;
          const k = selectionKey(sel);
          const has = s.selectionMulti.some((x) => selectionKey(x) === k);
          const nextMulti = has
            ? s.selectionMulti.filter((x) => selectionKey(x) !== k)
            : dedupeSelections([...s.selectionMulti, sel]);
          const nextSel = syncPrimarySelectionFromMulti(nextMulti);
          if (
            multiKeysEqual(nextMulti, s.selectionMulti) &&
            s.selection.kind === nextSel.kind &&
            s.selection.id === nextSel.id &&
            s.selection.parentId === nextSel.parentId
          ) {
            return s;
          }
          return selectionPairUpdate(s, nextMulti);
        }),
      setMarqueeSelection: (items, opts) =>
        set((s) => {
          const base = dedupeSelections(items);
          const nextMulti = opts?.additive
            ? dedupeSelections([...s.selectionMulti, ...base])
            : base;
          const nextSel = syncPrimarySelectionFromMulti(nextMulti);
          if (
            multiKeysEqual(nextMulti, s.selectionMulti) &&
            s.selection.kind === nextSel.kind &&
            s.selection.id === nextSel.id &&
            s.selection.parentId === nextSel.parentId
          ) {
            return s;
          }
          return selectionPairUpdate(s, nextMulti);
        }),
      clearSelection: () =>
        set((s) =>
          s.selection.kind === 'none' && s.selectionMulti.length === 0
            ? s
            : { selection: NO_SELECTION, selectionMulti: [] }
        ),
      setCursorWorld: (x, y) =>
        set((s) =>
          s.cursorWorldX === x && s.cursorWorldY === y ? s : { cursorWorldX: x, cursorWorldY: y }
        ),
      setHud: ({ length, angle, snap }) =>
        set((s) => {
          const nextLength = length === undefined ? s.hudLength : length;
          const nextAngle = angle === undefined ? s.hudAngle : angle;
          const nextSnap = snap === undefined ? s.hudSnapTarget : snap;
          if (
            nextLength === s.hudLength &&
            nextAngle === s.hudAngle &&
            nextSnap === s.hudSnapTarget
          ) {
            return s;
          }
          return { hudLength: nextLength, hudAngle: nextAngle, hudSnapTarget: nextSnap };
        }),
      setPanelZone: (panel, zone) =>
        set((s) => ({
          layout: {
            ...s.layout,
            slots: {
              ...s.layout.slots,
              [panel]: { ...s.layout.slots[panel], zone },
            },
          },
        })),
      setPanelCollapsed: (panel, collapsed) =>
        set((s) => ({
          layout: {
            ...s.layout,
            slots: {
              ...s.layout.slots,
              [panel]: { ...s.layout.slots[panel], collapsed },
            },
          },
        })),
      togglePanelVisible: (panel) =>
        set((s) => ({
          layout: {
            ...s.layout,
            slots: {
              ...s.layout.slots,
              [panel]: { ...s.layout.slots[panel], visible: !s.layout.slots[panel].visible },
            },
          },
        })),
      setPanelVisible: (panel, visible) =>
        set((s) => ({
          layout: {
            ...s.layout,
            slots: {
              ...s.layout.slots,
              [panel]: { ...s.layout.slots[panel], visible },
            },
          },
        })),
      setSizes: (sizes) =>
        set((s) => ({ layout: { ...s.layout, sizes: { ...s.layout.sizes, ...sizes } } })),
      setLayout: (layout) => set({ layout }),
      resetLayout: () => set({ layout: DESIGN_PRESET }),
      loadPreset: (preset) => set({ layout: PRESETS[preset] }),
      setPaletteOpen: (open) => set({ paletteOpen: open }),
      togglePalette: () => set((s) => ({ paletteOpen: !s.paletteOpen })),
      setPresentMode: (on) => {
        if (on) get().loadPreset('present');
        else get().loadPreset('design');
        set({ presentMode: on });
      },
      setShortcutsOpen: (open) => set({ shortcutsOpen: open }),
      openWidePanel: (id) => set((s) => (s.widePanel === id ? s : { widePanel: id })),
      closeWidePanel: () => set((s) => (s.widePanel === null ? s : { widePanel: null })),
      toggleWidePanel: (id) =>
        set((s) => (s.widePanel === id ? { widePanel: null } : { widePanel: id })),
    }),
    {
      name: 'lamna.workspace.layout',
      version: 8,
      storage: createJSONStorage(() => localStorage),
      // v1 → v2: added `lamnaplus` panel slot.
      // v2 → v3: PanelRail introduced — wholesale replace the persisted
      //          layout with the new DESIGN_PRESET so nobody is stuck with
      //          11 stacked cards on the right.
      // v3 → v4: Floors / Catalog / Cutlist / Quote / Materials / Hardware
      //          moved to the WidePanelDialog. Floors no longer auto-renders
      //          in the left dock; reset to the new preset to avoid a stale
      //          left-zone Floors panel sitting alongside the new dialog.
      // v4 → v5: `displayLengthUnit` for plan/HUD labels (model still mm).
      // v5 → v6: catalog channel/region for pricing + catalog API.
      // v6 → v7: resizable split viewport percentage.
      // v7 → v8: session field `selectionMulti` (not persisted) — ensure no
      //          stale partial state if older clients wrote unexpected keys.
      migrate: (state, fromVersion) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const s = state as any;
        if (fromVersion < 2 && s?.layout?.slots && !s.layout.slots.lamnaplus) {
          s.layout.slots.lamnaplus = {
            zone: 'right',
            collapsed: true,
            visible: true,
            order: 7,
          };
        }
        if (fromVersion < 4) {
          s.layout = DESIGN_PRESET;
        }
        if (fromVersion < 5 && s.displayLengthUnit == null) {
          s.displayLengthUnit = 'mm';
        }
        if (fromVersion < 6) {
          s.catalogChannel = s.catalogChannel ?? '';
          s.catalogRegion = s.catalogRegion ?? '';
        }
        if (fromVersion < 7) {
          s.viewportSplitPct = typeof s.viewportSplitPct === 'number' ? s.viewportSplitPct : 50;
        }
        if (fromVersion < 8) {
          delete s.selectionMulti;
        }
        return s;
      },
      // Only persist the layout + tool/view preferences. Selection, cursor and
      // HUD are session-only.
      partialize: (s) => ({
        layout: s.layout,
        activeTool: s.activeTool,
        viewMode: s.viewMode,
        showAutoDimensions: s.showAutoDimensions,
        showSnapGuides: s.showSnapGuides,
        showGrid: s.showGrid,
        daylightHour: s.daylightHour,
        lightsOn: s.lightsOn,
        qualityFx: s.qualityFx,
        displayLengthUnit: s.displayLengthUnit,
        catalogChannel: s.catalogChannel,
        catalogRegion: s.catalogRegion,
        viewportSplitPct: s.viewportSplitPct,
      }),
    }
  )
);

/** Re-export raw `useStore` for selector composition if ever needed. */
export const useWorkspace = <T,>(selector: (s: WorkspaceState) => T): T =>
  useStore(useWorkspaceStore, selector);

export const PRESET_LAYOUTS = PRESETS;
