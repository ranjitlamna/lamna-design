import { create } from 'zustand';
import { useStore } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { DisplayLengthUnit } from '../lib/lengthDisplay';
import { SNAP_CYCLE_MODE_COUNT } from '../lib/planSnaps';
import type { KeymapProfile } from '../lib/keymaps';
import { sanitizeToolForView } from '../lib/toolContext';

export type { KeymapProfile };
export type EditorLayout = 'staged' | 'sketchup';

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
  | 'move'
  | 'rotate'
  | 'scale'
  | 'wall'
  | 'arc-wall'
  | 'door'
  | 'window'
  | 'tile'
  | 'measure'
  | 'sketcher'
  | 'pan'
  | 'zoom'
  | 'orbit'
  | 'furnish'
  | 'column'
  | 'beam'
  | 'sweep'
  | 'section'
  | 'angular'
  | 'comment'
  | 'filler'
  | 'worktop'
  // Batch 4 — CAD draft primitives.
  | 'draft-line'
  | 'draft-polyline'
  | 'draft-spline'
  | 'hatch'
  | 'offset'
  | 'fillet'
  | 'trim'
  | 'extend'
  | 'draft-arc'
  | 'leader'
  | 'area-tag'
  | 'dimension'
  // Batch 6 — 3D massing push/pull.
  | 'massing'
  // T-W3b — sketch rect/circle/arc on a picked 3D face, extrude to massing.
  | 'sketch-3d';

export type Sketch3dShape = 'rect' | 'circle' | 'arc' | 'polyline';

export type SweepMode = 'path' | 'lathe';

export interface Sketch3dPlane {
  /** Origin on the face (mm, Three.js world). */
  o: [number, number, number];
  /** Outward unit normal (extrusion +local Y on the new massing). */
  n: [number, number, number];
  u: [number, number, number];
  v: [number, number, number];
  /** When set, finish writes a shutter groove instead of a massing extrude (D1). */
  shutterHost?: {
    moduleId: string;
    panelId: string;
    widthMm: number;
    lengthMm: number;
  };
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
  /** Plan + perspective 3D + elevation (three resizable panes). */
  | 'triple'
  | 'quad'
  | 'elevation'
  | 'section'
  | 'walkthrough';

export type SelectionKind =
  | 'none'
  | 'room'
  | 'wall'
  | 'module'
  /** Carcass face in module local space (+Z = front). `id` is a {@link CabinetFaceKey}. */
  | 'module-face'
  | 'module-panel'
  /** Procedural door leaf index on the front opening (`0` = left, `1` = right when double). */
  | 'module-door-leaf'
  | 'stair'
  | 'door'
  | 'window'
  | 'tiling'
  | 'falseCeiling'
  | 'dimension'
  | 'column'
  | 'beam'
  | 'sweep-solid'
  | 'comment'
  | 'filler'
  | 'worktop'
  | 'wardrobe-internal'
  | 'decor';

/** Carcass box faces (matches `Module.faceFinish` keys). */
export const CABINET_FACE_KEYS = ['front', 'back', 'left', 'right', 'top', 'bottom'] as const;
export type CabinetFaceKey = (typeof CABINET_FACE_KEYS)[number];

export function isCabinetFaceKey(s: string): s is CabinetFaceKey {
  return (CABINET_FACE_KEYS as readonly string[]).includes(s);
}

/** Transient highlight driven from the inspector so Preview3D can tint the matching mesh. */
export type ModulePartHover =
  | { roomId: string; moduleId: string; part: 'face'; face: CabinetFaceKey }
  | { roomId: string; moduleId: string; part: 'doorLeaf'; leafIndex: number };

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
  | 'construction-methods'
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
  | 'design-tours'
  | 'ai-assist'
  | 'outputs-hub'
  | 'scenes'
  | 'outliner'
  | 'job-tree'
  | 'wardrobe-internals';

export type DockZone = 'left' | 'right' | 'bottom' | 'floating';

/** How {@link WIDE_PANEL_IDS} panels attach: right dock tray vs centered sheet. */
export type WidePanelPresentation = 'dialog' | 'tray';

/**
 * UX redesign — six designer-stages mirroring the workflow Infurnia teaches.
 * `activeStage` drives dock `layout` swaps via `setActiveStage` (per-stage
 * snapshots in `stageLayouts`) plus rail category defaults in `ToolRail` /
 * `PanelRail`.
 */
export type WorkspaceStage =
  | 'site'
  | 'design'
  | 'customize'
  | 'visualize'
  | 'present'
  | 'produce';

export const WORKSPACE_STAGES: WorkspaceStage[] = [
  'site',
  'design',
  'customize',
  'visualize',
  'present',
  'produce',
];

export function isWorkspaceStage(value: string): value is WorkspaceStage {
  return (WORKSPACE_STAGES as readonly string[]).includes(value);
}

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
  /** BI-D4 — world position + engine kind for the on-plan snap chip. */
  hudSnapBadge: { x: number; y: number; kind: string } | null;
  /** BI-D4 — `S` cycles, `Tab` resets; fed into parametric `snap()` `enabled` mask. */
  planSnapModeIndex: number;
  /** Dock layout. */
  layout: WorkspaceLayout;
  /** Modal/palette state (kept here so any component can open them). */
  paletteOpen: boolean;
  presentMode: boolean;
  toolBeforePresent: Tool | null;
  /** C5 — dealer laptop: walls/openings/catalog/quote/share only. */
  salesMode: boolean;
  /** Public share viewer — pan/measure/select only; no model edits. */
  publicViewerMode: boolean;
  /** Snapshot of `layout` taken when entering Present mode; session-only. */
  layoutBeforePresent: WorkspaceLayout | null;
  shortcutsOpen: boolean;
  /** Phase 11 UX — id of the panel currently shown as a wide centered dialog
   *  (overrides the dock for data-dense panels like Catalog, Cutlist, Quote
   *  that need horizontal room). `null` means no dialog is open. */
  widePanel: PanelId | null;
  /**
   * Per-panel presentation for {@link WIDE_PANEL_IDS}: `tray` docks in the
   * right column (Infurnia-style); `dialog` uses the centered sheet. Keys
   * omitted default via {@link resolveWidePanelPresentation}.
   */
  widePanelPresentation: Partial<Record<PanelId, WidePanelPresentation>>;
  /** Toggleable visual layers on the 2D canvas. */
  showAutoDimensions: boolean;
  showSnapGuides: boolean;
  showGrid: boolean;
  /** When false, wall constraint glyphs on the plan canvas are hidden. */
  showConstraintOverlays: boolean;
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
  slidingPreview: { roomId: string; moduleId: string; frontKey: string; offsetMm: number } | null;
  setSlidingPreview: (preview: WorkspaceState['slidingPreview']) => void;
  interiorPreview: { roomId: string; moduleId: string } | null;
  setInteriorPreview: (preview: WorkspaceState['interiorPreview']) => void;
  hiddenModulePanels: Record<string, boolean>;
  setModulePanelHidden: (id: string, hidden: boolean) => void;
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
  /**
   * Last-selected org sales channel for catalog list pricing (IV-C3).
   * Used when the open design has no `salesChannelId`; also updated whenever
   * the user picks a channel in the catalog panel.
   */
  catalogSalesChannelId: string;
  /** Percent width (0–100) of the plan pane in split view; 3D gets the remainder. */
  viewportSplitPct: number;
  /** Horizontal sizes for triple view (plan / 3D / elevation). Must sum to 100. */
  viewportTriplePct: { plan: number; three: number; elevation: number };
  /** Active footprint primitive for {@link Tool} `sketch-3d`. */
  sketch3dShape: Sketch3dShape;
  /** In-progress 3D sketch session (face pick + UV points). Not persisted. */
  sketch3d: Sketch3dSession | null;
  /** Follow Me: path vs lathe (turn) mode. */
  sweepMode: SweepMode;
  sweepProfileId: string;
  sweepProfileSizeMm: number;
  /** In-progress sweep path (plan mm + elevation). Shared by plan + 3D tools. */
  sweepDraftPoints: { x: number; y: number; elevation: number }[];
  sweepDraftCursor: { x: number; y: number; elevation: number } | null;
  /** UX redesign — current designer stage (Site → Produce). */
  activeStage: WorkspaceStage;
  /**
   * Per-stage dock snapshots (local only). Switching stages saves the
   * current `layout` under the outgoing stage and restores the incoming
   * stage's last snapshot — or a curated default when none exists yet.
   */
  stageLayouts: Partial<Record<WorkspaceStage, WorkspaceLayout>>;
  /**
   * When set, {@link MfgRulesPanel} expands and scrolls to this rule id
   * (e.g. opened from Outputs Hub “Fix in Manufacturing rules”). Session-only.
   */
  mfgRulesHighlightRuleId: string | null;
  /**
   * Last-selected PanelRail tab (1·2·3 columns) per designer stage (IV-D1).
   * Keys use {@link WorkspaceStage}; values are `edit` | `output` | `team`.
   */
  panelRailTabByStage: Partial<Record<WorkspaceStage, 'edit' | 'output' | 'team'>>;
  /** Inspector-driven 3D highlight (face row hover, door-leaf row hover). */
  modulePartHover: ModulePartHover | null;
  /** Active paint-brush material when the tile/paint tool is armed. */
  paintMaterialName: string | null;
  paintLaminateMasterId: number | null;
  paintLocalMaterialId: string | undefined;
  /** Arrow-key axis lock for 3D inference (x/y/z or null). Session-only. */
  infer3dAxisLock: 'x' | 'y' | 'z' | null;
  /** SketchUp migration — keyboard/mouse binding profile. */
  keymap: KeymapProfile;
  /** Staged Infurnia dock vs single-viewport SketchUp layout. */
  editorLayout: EditorLayout;
  /** Incremented to request zoom-to-fit on plan + 3D canvases. */
  zoomFitRequestId: number;
  /** Optional bounds override for the next zoom-fit (cleared after apply). */
  zoomFitBounds: { minX: number; minY: number; maxX: number; maxY: number } | null;
  /** Interior presentation camera fit for AI Render (rev 18). */
  presentationFitRequestId: number;
  /** While true, orbit/zoom auto-fit must not override presentation camera. */
  aiViewportCaptureActive: boolean;
  /** VCB typed measurement draft (mm or degrees depending on tool). */
  vcbDraft: string;
  /** When true, 3D canvas prioritizes orbit over tool left-click. */
  orbitNavActive: boolean;
  /** Last measured orbit FPS sample for status HUD (rev 14 P0). */
  orbitFpsHud: { fps: number; targetFps: number; tier: 'ok' | 'warn' | 'critical' } | null;
  /** Saved render ↔ model overlay when a render scene is restored (rev 17). */
  renderCompareOverlay: {
    sceneName?: string;
    renderUrl: string;
    modelUrl?: string;
    opacity: number;
  } | null;
  /** Full-screen slideshow of saved render scenes (rev 17). */
  renderSlideshowOpen: boolean;
  /** True while drei TransformControls is dragging (disables orbit). */
  gizmoDragging: boolean;
  /** Shift+Z zoom window — drag a box on the plan to fit. */
  zoomWindowActive: boolean;
  zoomDragActive: boolean;
  /** SketchUp tray width (px) and collapsed state. */
  trayWidth: number;
  trayCollapsed: boolean;
  /** Right-dock visibility is session-only in the compact shell. */
  compactDockActive: boolean;
  /** Open Default Tray sections in SketchUp layout (persisted). */
  trayOpenSections: string[];

  setKeymap: (profile: KeymapProfile, options?: { preserveLayout?: boolean }) => void;
  setEditorLayout: (layout: EditorLayout) => void;
  requestZoomExtents: (bounds?: { minX: number; minY: number; maxX: number; maxY: number } | null) => void;
  /** Eye-level full-room frame before AI viewport capture. */
  requestPresentationFit: () => void;
  setAiViewportCaptureActive: (active: boolean) => void;
  setZoomWindowActive: (on: boolean, drag?: boolean) => void;
  setTrayWidth: (w: number) => void;
  setTrayCollapsed: (on: boolean) => void;
  toggleTrayCollapsed: () => void;
  setTrayOpenSections: (sections: string[]) => void;
  toggleTraySection: (section: string) => void;
  setVcbDraft: (draft: string) => void;
  setOrbitNavActive: (on: boolean) => void;
  setOrbitFpsHud: (sample: WorkspaceState['orbitFpsHud']) => void;
  setRenderCompareOverlay: (overlay: WorkspaceState['renderCompareOverlay']) => void;
  setRenderSlideshowOpen: (open: boolean) => void;
  setGizmoDragging: (on: boolean) => void;
  setTool: (tool: Tool) => void;
  setActiveStage: (stage: WorkspaceStage) => void;
  toggleLayer: (layer: 'showAutoDimensions' | 'showSnapGuides' | 'showGrid') => void;
  toggleConstraintOverlays: () => void;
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
  setCatalogSalesChannelId: (id: string) => void;
  setViewportSplitPct: (pct: number) => void;
  setViewportTriplePct: (layout: { plan: number; three: number; elevation: number }) => void;
  setSketch3dShape: (shape: Sketch3dShape) => void;
  setSketch3d: (session: Sketch3dSession | null) => void;
  updateSketch3d: (patch: Partial<Sketch3dSession>) => void;
  clearSketch3d: () => void;
  setSweepMode: (mode: SweepMode) => void;
  setSweepProfileId: (id: string) => void;
  setSweepProfileSizeMm: (mm: number) => void;
  appendSweepDraftPoint: (p: { x: number; y: number; elevation: number }) => void;
  setSweepDraftCursor: (p: { x: number; y: number; elevation: number } | null) => void;
  clearSweepDraft: () => void;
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
  setHud: (h: {
    length?: number | null;
    angle?: number | null;
    snap?: string | null;
    snapBadge?: { x: number; y: number; kind: string } | null;
  }) => void;
  setPlanSnapModeIndex: (n: number) => void;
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
  setSalesMode: (on: boolean) => void;
  setPublicViewerMode: (on: boolean) => void;
  setShortcutsOpen: (open: boolean) => void;
  openWidePanel: (id: PanelId) => void;
  closeWidePanel: () => void;
  toggleWidePanel: (id: PanelId) => void;
  setWidePanelPresentation: (panelId: PanelId, mode: WidePanelPresentation) => void;
  /**
   * Open a panel using the same rules everywhere (rail, palette, presets):
   *   • Wide-by-policy panels open as tray or centered dialog per prefs
   *     ({@link widePanelPresentation} + defaults).
   *   • Otherwise, the panel is moved to the right dock zone, made visible,
   *     and any other currently visible right-zone panel is hidden so we
   *     keep the single-active pattern the right rail enforces.
   * If `toggle` is true (default) and the panel is already the active
   * surface, calling again hides it.
   */
  openPanel: (id: PanelId, opts?: { toggle?: boolean }) => void;
  /** Switch to produce stage and show a single right-dock panel (atomic). */
  openProducePanel: (id: PanelId) => void;
  setMfgRulesHighlightRuleId: (id: string | null) => void;
  setPanelRailTabForStage: (stage: WorkspaceStage, tab: 'edit' | 'output' | 'team') => void;
  setModulePartHover: (h: ModulePartHover | null) => void;
  setPaintMaterialName: (name: string | null, laminateMasterId?: number, localMaterialId?: string) => void;
  setInfer3dAxisLock: (axis: 'x' | 'y' | 'z' | null) => void;
}

/**
 * Panels that support a wide presentation (tray in the right dock or a
 * centered sheet). Defaults: catalog / materials / hardware → tray; cutlist /
 * quote / floors → dialog. Mirrored in `WidePanelDialog.tsx` (re-export).
 */
export const WIDE_PANEL_ID_LIST: PanelId[] = [
  'catalog',
  'materials',
  'hardware',
  'cutlist',
  'quote',
  'floors',
  'buildings',
];
export const FIXED_TRAY_SECTIONS: Partial<Record<PanelId, string>> = {
  inspector: 'entity', materials: 'materials', layers: 'tags', scenes: 'scenes', outliner: 'outliner', catalog: 'components',
};

export const WIDE_PANEL_IDS: ReadonlySet<PanelId> = new Set<PanelId>(WIDE_PANEL_ID_LIST);

/** Panels that must not auto-open in the SketchUp dock column (rev 10 P0). */
export const DEFERRED_DOCK_PANELS: ReadonlySet<PanelId> = new Set<PanelId>([
  'sales-channels',
  'vendor-store',
]);

function selectionPairUpdate(
  s: Pick<WorkspaceState, 'layout' | 'selection' | 'selectionMulti'>,
  nextMulti: Selection[]
): Pick<WorkspaceState, 'selection' | 'selectionMulti' | 'layout'> {
  const nextSel = syncPrimarySelectionFromMulti(nextMulti);
  if (nextMulti.length === 0) {
    return { selection: NO_SELECTION, selectionMulti: [], layout: s.layout };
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
  return { selection: nextSel, selectionMulti: nextMulti, layout: s.layout };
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
    materials: { zone: 'right', collapsed: false, visible: true, order: 6 },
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
    'construction-methods': { zone: 'right', collapsed: false, visible: false, order: 16.5 },
    interop: { zone: 'right', collapsed: false, visible: false, order: 17 },
    'project-hub': { zone: 'right', collapsed: false, visible: false, order: 18 },
    'component-designer': { zone: 'right', collapsed: false, visible: false, order: 19 },
    'asset-packs': { zone: 'right', collapsed: false, visible: false, order: 20 },
    'vendor-store': { zone: 'right', collapsed: false, visible: false, order: 21 },
    'sales-channels': { zone: 'right', collapsed: false, visible: false, order: 22 },
    photometric: { zone: 'right', collapsed: false, visible: false, order: 23 },
    'world-site': { zone: 'left', collapsed: false, visible: false, order: 4 },
    'kw-prefs': { zone: 'right', collapsed: false, visible: false, order: 24 },
    'wardrobe-internals': { zone: 'right', collapsed: false, visible: false, order: 24.5 },
    'design-templates': { zone: 'right', collapsed: false, visible: false, order: 25 },
    'bake-views': { zone: 'right', collapsed: false, visible: false, order: 26 },
    'design-tours': { zone: 'right', collapsed: false, visible: false, order: 27 },
    'ai-assist': { zone: 'right', collapsed: false, visible: false, order: 28 },
    'outputs-hub': { zone: 'right', collapsed: false, visible: false, order: 29 },
    scenes: { zone: 'right', collapsed: false, visible: false, order: 30 },
    outliner: { zone: 'right', collapsed: false, visible: false, order: 31 },
    'job-tree': { zone: 'right', collapsed: false, visible: false, order: 32 },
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
    'construction-methods': { zone: 'right', collapsed: false, visible: true, order: 16.5 },
    interop: { zone: 'right', collapsed: false, visible: false, order: 17 },
    'project-hub': { zone: 'right', collapsed: false, visible: false, order: 18 },
    'component-designer': { zone: 'right', collapsed: false, visible: true, order: 19 },
    'asset-packs': { zone: 'right', collapsed: false, visible: false, order: 20 },
    'vendor-store': { zone: 'right', collapsed: false, visible: true, order: 21 },
    'sales-channels': { zone: 'right', collapsed: false, visible: false, order: 22 },
    photometric: { zone: 'right', collapsed: false, visible: false, order: 23 },
    'world-site': { zone: 'left', collapsed: true, visible: false, order: 4 },
    'kw-prefs': { zone: 'right', collapsed: false, visible: false, order: 24 },
    'wardrobe-internals': { zone: 'right', collapsed: false, visible: false, order: 24.5 },
    'design-templates': { zone: 'right', collapsed: false, visible: false, order: 25 },
    'bake-views': { zone: 'right', collapsed: false, visible: false, order: 26 },
    'design-tours': { zone: 'right', collapsed: false, visible: false, order: 27 },
    'ai-assist': { zone: 'right', collapsed: false, visible: false, order: 28 },
    'outputs-hub': { zone: 'right', collapsed: false, visible: false, order: 29 },
    scenes: { zone: 'right', collapsed: false, visible: false, order: 30 },
    outliner: { zone: 'right', collapsed: false, visible: false, order: 31 },
    'job-tree': { zone: 'right', collapsed: false, visible: true, order: 32 },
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
    'construction-methods': { zone: 'right', collapsed: false, visible: false, order: 14.5 },
    interop: { zone: 'right', collapsed: false, visible: false, order: 15 },
    'project-hub': { zone: 'right', collapsed: false, visible: false, order: 16 },
    'component-designer': { zone: 'right', collapsed: false, visible: false, order: 17 },
    'asset-packs': { zone: 'right', collapsed: false, visible: false, order: 18 },
    'vendor-store': { zone: 'right', collapsed: false, visible: false, order: 19 },
    'sales-channels': { zone: 'right', collapsed: false, visible: false, order: 20 },
    photometric: { zone: 'right', collapsed: false, visible: false, order: 21 },
    'world-site': { zone: 'left', collapsed: false, visible: false, order: 4 },
    'kw-prefs': { zone: 'right', collapsed: false, visible: false, order: 22 },
    'wardrobe-internals': { zone: 'right', collapsed: false, visible: false, order: 22.5 },
    'design-templates': { zone: 'right', collapsed: false, visible: false, order: 23 },
    'bake-views': { zone: 'right', collapsed: false, visible: false, order: 24 },
    'design-tours': { zone: 'right', collapsed: false, visible: false, order: 25 },
    'ai-assist': { zone: 'right', collapsed: false, visible: false, order: 26 },
    'outputs-hub': { zone: 'right', collapsed: false, visible: false, order: 27 },
    scenes: { zone: 'right', collapsed: false, visible: false, order: 28 },
    outliner: { zone: 'right', collapsed: false, visible: false, order: 29 },
    'job-tree': { zone: 'right', collapsed: false, visible: false, order: 30 },
  },
};

const PRESETS: Record<'design' | 'manufacture' | 'present', WorkspaceLayout> = {
  design: DESIGN_PRESET,
  manufacture: MANUFACTURE_PRESET,
  present: PRESENT_PRESET,
};

function cloneWorkspaceLayout(layout: WorkspaceLayout): WorkspaceLayout {
  return structuredClone(layout);
}

/** Ensure every panel slot from the canonical preset exists (handles older persisted layouts). */
function mergeLayoutBaselines(overlay: WorkspaceLayout): WorkspaceLayout {
  const base = cloneWorkspaceLayout(DESIGN_PRESET);
  for (const id of Object.keys(base.slots) as PanelId[]) {
    const o = overlay.slots[id];
    if (o) base.slots[id] = { ...base.slots[id], ...o };
  }
  base.sizes = { ...base.sizes, ...overlay.sizes };
  if (overlay.name != null) base.name = overlay.name;
  return base;
}

/** Right-dock: hide every panel except `focus` (single-active pattern). */
function hideAllRightExcept(layout: WorkspaceLayout, focus: PanelId): WorkspaceLayout {
  const next = cloneWorkspaceLayout(layout);
  for (const id of Object.keys(next.slots) as PanelId[]) {
    const sl = next.slots[id];
    if (!sl || sl.zone !== 'right') continue;
    next.slots[id] = { ...sl, visible: id === focus };
  }
  const fs = next.slots[focus];
  if (fs) next.slots[focus] = { ...fs, zone: 'right', visible: true };
  return next;
}

/** Curated defaults per workspace stage. */
function buildCuratedStageLayout(stage: WorkspaceStage): WorkspaceLayout {
  switch (stage) {
    case 'site':
      return hideAllRightExcept(cloneWorkspaceLayout(DESIGN_PRESET), 'tracing');
    case 'visualize':
      return hideAllRightExcept(cloneWorkspaceLayout(DESIGN_PRESET), 'render');
    case 'present':
      return hideAllRightExcept(cloneWorkspaceLayout(DESIGN_PRESET), 'sheets');
    case 'produce':
      return cloneWorkspaceLayout(MANUFACTURE_PRESET);
    case 'design':
    case 'customize':
    default:
      return cloneWorkspaceLayout(DESIGN_PRESET);
  }
}

const TRAY_DEFAULT_WIDE_PANELS = new Set<PanelId>(['catalog', 'materials', 'hardware']);

const TRAY_RIGHT_DOCK_MIN = 28;
const TRAY_RIGHT_DOCK_TARGET = 34;

export function resolveWidePanelPresentation(
  prefs: Partial<Record<PanelId, WidePanelPresentation>>,
  panelId: PanelId,
  /** When set, Customize-stage Materials always uses the tray (IV-C2). */
  activeStage?: WorkspaceStage | null
): WidePanelPresentation {
  if (panelId === 'materials' && activeStage === 'customize') return 'tray';
  const v = prefs[panelId];
  if (v === 'dialog' || v === 'tray') return v;
  return TRAY_DEFAULT_WIDE_PANELS.has(panelId) ? 'tray' : 'dialog';
}

function hidePanelFromDock(layout: WorkspaceLayout, id: PanelId): WorkspaceLayout {
  const slot = layout.slots[id] ?? DESIGN_PRESET.slots[id];
  if (!slot?.visible) return layout;
  return {
    ...layout,
    slots: { ...layout.slots, [id]: { ...slot, visible: false } },
  };
}

/** Before opening a wide dialog, hide every wide-policy panel docked on the right. */
function layoutHideWidePanelsOnRight(layout: WorkspaceLayout): WorkspaceLayout {
  let next = layout;
  for (const pid of WIDE_PANEL_ID_LIST) {
    const sl = next.slots[pid];
    if (sl?.zone === 'right' && sl.visible) {
      next = {
        ...next,
        slots: { ...next.slots, [pid]: { ...sl, visible: false } },
      };
    }
  }
  return next;
}

function dockWideAsTray(layout: WorkspaceLayout, id: PanelId): WorkspaceLayout {
  const slots = layout.slots;
  const base = slots[id] ?? DESIGN_PRESET.slots[id];
  if (!base) return layout;
  const nextSlots = { ...slots } as typeof slots;
  for (const key of Object.keys(nextSlots) as PanelId[]) {
    if (key === id) continue;
    const sl = nextSlots[key];
    if (sl?.visible && sl.zone === 'right') {
      nextSlots[key] = { ...sl, visible: false };
    }
  }
  const presetSlot = DESIGN_PRESET.slots[id];
  nextSlots[id] = {
    ...base,
    zone: 'right',
    visible: true,
    collapsed: base.collapsed ?? false,
    order: base.order ?? presetSlot?.order ?? 0,
  };
  const right =
    layout.sizes.right < TRAY_RIGHT_DOCK_MIN ? TRAY_RIGHT_DOCK_TARGET : layout.sizes.right;
  return {
    ...layout,
    slots: nextSlots,
    sizes: { ...layout.sizes, right },
  };
}

export const useWorkspaceStore = create<WorkspaceState>()(
  persist(
    (set, get) => ({
      activeTool: 'select',
      previousTool: 'select',
      viewMode: 'plan',
      selection: NO_SELECTION,
      selectionMulti: [],
      cursorWorldX: 0,
      cursorWorldY: 0,
      hudLength: null,
      hudAngle: null,
      hudSnapTarget: null,
      hudSnapBadge: null,
      planSnapModeIndex: 0,
      layout: DESIGN_PRESET,
      paletteOpen: false,
      presentMode: false,
      toolBeforePresent: null,
      salesMode: false,
      publicViewerMode: false,
      layoutBeforePresent: null,
      shortcutsOpen: false,
      widePanel: null,
      widePanelPresentation: {},
      showAutoDimensions: true,
      showSnapGuides: true,
      showGrid: true,
      showConstraintOverlays: true,
      daylightHour: 12,
      lightsOn: true,
      lights: { heatmap: false },
      pendingCommentAnchor: null,
      planViewport: null,
      qualityFx: 'med',
      explodedFactor: 0,
      slidingPreview: null,
      setSlidingPreview: slidingPreview => set({ slidingPreview }),
      interiorPreview: null,
      setInteriorPreview: interiorPreview => set({ interiorPreview }),
      hiddenModulePanels: {},
      setModulePanelHidden: (id, hidden) => set(s => {
        const next = { ...s.hiddenModulePanels };
        if (hidden) next[id] = true;
        else delete next[id];
        return { hiddenModulePanels: next };
      }),
      bakeView: false,
      displayLengthUnit: 'mm',
      catalogChannel: '',
      catalogRegion: '',
      catalogSalesChannelId: '',
      viewportSplitPct: 50,
      viewportTriplePct: { plan: 34, three: 33, elevation: 33 },
      sketch3dShape: 'rect',
      sketch3d: null,
      sweepMode: 'path',
      sweepProfileId: 'rectangle',
      sweepProfileSizeMm: 40,
      sweepDraftPoints: [],
      sweepDraftCursor: null,
      activeStage: 'design',
      stageLayouts: {},
      mfgRulesHighlightRuleId: null,
      panelRailTabByStage: {},
      modulePartHover: null,
      paintMaterialName: null,
      paintLaminateMasterId: null,
      paintLocalMaterialId: undefined,
      infer3dAxisLock: null,
      keymap: 'sketchup',
      editorLayout: 'sketchup',
      zoomFitRequestId: 0,
      zoomFitBounds: null,
      presentationFitRequestId: 0,
      aiViewportCaptureActive: false,
      vcbDraft: '',
      orbitNavActive: false,
      orbitFpsHud: null,
      renderCompareOverlay: null,
      renderSlideshowOpen: false,
      gizmoDragging: false,
      zoomWindowActive: false,
      zoomDragActive: false,
      trayWidth: 280,
      trayCollapsed: true,
      compactDockActive: false,
      trayOpenSections: ['entity', 'scenes'],

      setKeymap: (profile, options) => set((s) => ({
        keymap: profile,
        editorLayout: options?.preserveLayout ? s.editorLayout : profile === 'sketchup' ? 'sketchup' : 'staged',
      })),
      setEditorLayout: (layout) =>
        set((s) => ({
          editorLayout: layout,
          viewMode: layout === 'sketchup' && s.viewMode === 'plan' ? '3d' : s.viewMode,
        })),
      requestZoomExtents: (bounds) =>
        set((s) => ({
          zoomFitRequestId: s.zoomFitRequestId + 1,
          zoomFitBounds: bounds ?? null,
        })),
      requestPresentationFit: () =>
        set((s) => ({
          presentationFitRequestId: s.presentationFitRequestId + 1,
          zoomFitBounds: null,
        })),
      setAiViewportCaptureActive: (active) => set({ aiViewportCaptureActive: active }),
      setZoomWindowActive: (on, drag = false) => set({ zoomWindowActive: on, zoomDragActive: on && drag }),
      setTrayWidth: (w) => set({ trayWidth: Math.max(200, Math.min(480, w)) }),
      setTrayCollapsed: (on) => set({ trayCollapsed: on }),
      toggleTrayCollapsed: () => set((s) => ({ trayCollapsed: !s.trayCollapsed })),
      setTrayOpenSections: (sections) => set({ trayOpenSections: sections }),
      toggleTraySection: (section) =>
        set((s) => {
          const has = s.trayOpenSections.includes(section);
          return {
            trayOpenSections: has
              ? s.trayOpenSections.filter((x) => x !== section)
              : [...s.trayOpenSections, section],
          };
        }),
      setVcbDraft: (draft) => set({ vcbDraft: draft }),
      setOrbitNavActive: (on) => set({ orbitNavActive: on }),
      setOrbitFpsHud: (sample) => set({ orbitFpsHud: sample }),
      setRenderCompareOverlay: (overlay) => set({ renderCompareOverlay: overlay }),
      setRenderSlideshowOpen: (open) => set({ renderSlideshowOpen: open }),
      setGizmoDragging: (on) => set({ gizmoDragging: on }),

      setMfgRulesHighlightRuleId: (id) => set({ mfgRulesHighlightRuleId: id }),
      setModulePartHover: (h) => set({ modulePartHover: h }),
      setPaintMaterialName: (name, laminateMasterId, localMaterialId) => set({ paintMaterialName: name,
        paintLaminateMasterId: name ? laminateMasterId ?? null : null, paintLocalMaterialId: name ? localMaterialId : undefined }),
      setInfer3dAxisLock: (axis) => set({ infer3dAxisLock: axis }),
      setPanelRailTabForStage: (stage, tab) =>
        set((s) => ({
          panelRailTabByStage: { ...s.panelRailTabByStage, [stage]: tab },
        })),

      toggleLayer: (layer) => set((s) => ({ [layer]: !s[layer] } as Partial<WorkspaceState>)),
      toggleConstraintOverlays: () =>
        set((s) => ({ showConstraintOverlays: !s.showConstraintOverlays })),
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
      setCatalogSalesChannelId: (id) => set({ catalogSalesChannelId: id }),
      setViewportSplitPct: (pct) =>
        set({ viewportSplitPct: Math.min(85, Math.max(15, Math.round(pct))) }),
      setViewportTriplePct: (layout) =>
        set(() => {
          let p = Math.round(layout.plan);
          let t = Math.round(layout.three);
          let e = Math.round(layout.elevation);
          const sum = p + t + e;
          if (sum <= 0) return { viewportTriplePct: { plan: 34, three: 33, elevation: 33 } };
          const scale = 100 / sum;
          p = Math.max(15, Math.round(p * scale));
          t = Math.max(15, Math.round(t * scale));
          e = 100 - p - t;
          if (e < 15) {
            const d = 15 - e;
            e = 15;
            if (p >= t) p = Math.max(15, p - d);
            else t = Math.max(15, t - d);
          }
          return { viewportTriplePct: { plan: p, three: t, elevation: e } };
        }),

      setActiveStage: (stage) =>
        set((s) => {
          if (s.activeStage === stage) return s;
          const savedOutgoing = cloneWorkspaceLayout(s.layout);
          const nextStageLayouts: Partial<Record<WorkspaceStage, WorkspaceLayout>> = {
            ...s.stageLayouts,
            [s.activeStage]: savedOutgoing,
          };
          const incoming = nextStageLayouts[stage];
          const nextLayout = incoming
            ? mergeLayoutBaselines(incoming)
            : buildCuratedStageLayout(stage);
          return {
            activeStage: stage,
            stageLayouts: nextStageLayouts,
            layout: nextLayout,
            widePanel: null,
            activeTool: sanitizeToolForView(s.activeTool, s.viewMode),
            sketch3d: null,
            hudSnapBadge: null,
          };
        }),

      setTool: (tool) =>
        set((s) => {
          if (s.activeTool === tool) return s;
          return { activeTool: tool, previousTool: tool, sketch3d: null, vcbDraft: "", hudSnapBadge: null, zoomWindowActive: false, zoomDragActive: false };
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
      setSweepMode: (mode) => set({ sweepMode: mode }),
      setSweepProfileId: (id) => set({ sweepProfileId: id }),
      setSweepProfileSizeMm: (mm) => set({ sweepProfileSizeMm: Math.max(1, mm) }),
      appendSweepDraftPoint: (p) =>
        set((s) => ({ sweepDraftPoints: [...s.sweepDraftPoints, p], sweepDraftCursor: p })),
      setSweepDraftCursor: (p) => set({ sweepDraftCursor: p }),
      clearSweepDraft: () => set({ sweepDraftPoints: [], sweepDraftCursor: null }),
      pushTool: (tool) =>
        set((s) =>
          s.activeTool === tool ? s : { previousTool: s.activeTool, activeTool: tool, hudSnapBadge: null }
        ),
      popTool: () => set((s) => ({ activeTool: s.previousTool, hudSnapBadge: null })),
      setViewMode: (mode) =>
        set((s) => {
          if (s.viewMode === mode) return s;
          const nextTool = sanitizeToolForView(s.activeTool, mode);
          const entering3d =
            (mode === '3d' || mode === 'walkthrough') &&
            s.viewMode !== '3d' &&
            s.viewMode !== 'walkthrough' &&
            s.viewMode !== 'split';
          return {
            viewMode: mode,
            vcbDraft: "",
            hudLength: null,
            hudAngle: null,
            hudSnapTarget: null,
            hudSnapBadge: null,
            zoomWindowActive: false,
            zoomDragActive: false,
            activeTool: nextTool,
            previousTool: nextTool,
            orbitNavActive: mode === '3d' ? s.orbitNavActive : false,
            ...(entering3d
              ? { zoomFitRequestId: s.zoomFitRequestId + 1, zoomFitBounds: null }
              : {}),
          };
        }),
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
          return { ...selectionPairUpdate(s, nextMulti), slidingPreview: null, modulePartHover: null };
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
          return { ...selectionPairUpdate(s, nextMulti), modulePartHover: null };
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
          return { ...selectionPairUpdate(s, nextMulti), modulePartHover: null };
        }),
      clearSelection: () =>
        set((s) =>
          s.selection.kind === 'none' && s.selectionMulti.length === 0 && s.modulePartHover === null
            ? s
            : { selection: NO_SELECTION, selectionMulti: [], modulePartHover: null }
        ),
      setCursorWorld: (x, y) =>
        set((s) =>
          s.cursorWorldX === x && s.cursorWorldY === y ? s : { cursorWorldX: x, cursorWorldY: y }
        ),
      setHud: ({ length, angle, snap, snapBadge }) =>
        set((s) => {
          const nextLength = length === undefined ? s.hudLength : length;
          const nextAngle = angle === undefined ? s.hudAngle : angle;
          const nextSnap = snap === undefined ? s.hudSnapTarget : snap;
          const nextBadge = snapBadge === undefined ? s.hudSnapBadge : snapBadge;
          const badgeEqual =
            nextBadge === s.hudSnapBadge ||
            (nextBadge != null &&
              s.hudSnapBadge != null &&
              nextBadge.x === s.hudSnapBadge.x &&
              nextBadge.y === s.hudSnapBadge.y &&
              nextBadge.kind === s.hudSnapBadge.kind);
          if (
            nextLength === s.hudLength &&
            nextAngle === s.hudAngle &&
            nextSnap === s.hudSnapTarget &&
            badgeEqual
          ) {
            return s;
          }
          return {
            hudLength: nextLength,
            hudAngle: nextAngle,
            hudSnapTarget: nextSnap,
            hudSnapBadge: nextBadge,
          };
        }),
      setPlanSnapModeIndex: (n) =>
        set({
          planSnapModeIndex: ((n % SNAP_CYCLE_MODE_COUNT) + SNAP_CYCLE_MODE_COUNT) % SNAP_CYCLE_MODE_COUNT,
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
          compactDockActive: visible ? !FIXED_TRAY_SECTIONS[panel] : s.compactDockActive,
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
      setLayout: (layout) =>
        set((s) => {
          const merged = mergeLayoutBaselines(layout);
          return {
            layout: merged,
            stageLayouts: { ...s.stageLayouts, [s.activeStage]: cloneWorkspaceLayout(merged) },
          };
        }),
      resetLayout: () =>
        set((s) => ({
          layout: DESIGN_PRESET,
          stageLayouts: { ...s.stageLayouts, [s.activeStage]: cloneWorkspaceLayout(DESIGN_PRESET) },
        })),
      loadPreset: (preset) =>
        set((s) => {
          const nextLayout = PRESETS[preset];
          return {
            layout: nextLayout,
            stageLayouts: { ...s.stageLayouts, [s.activeStage]: cloneWorkspaceLayout(nextLayout) },
          };
        }),
      setPaletteOpen: (open) => set({ paletteOpen: open }),
      togglePalette: () => set((s) => ({ paletteOpen: !s.paletteOpen })),
      setPresentMode: (on) => {
        const s = get();
        if (s.presentMode === on) return;
        if (on) {
          set({
            presentMode: true,
            toolBeforePresent: s.activeTool,
            activeTool: 'orbit',
            layoutBeforePresent: cloneWorkspaceLayout(s.layout),
            layout: cloneWorkspaceLayout(PRESENT_PRESET),
            widePanel: null,
          });
        } else {
          const snap = s.layoutBeforePresent;
          set({
            presentMode: false,
            toolBeforePresent: null,
            activeTool: s.toolBeforePresent ?? 'select',
            layout: snap ? cloneWorkspaceLayout(snap) : cloneWorkspaceLayout(DESIGN_PRESET),
            layoutBeforePresent: null,
          });
        }
      },
      setSalesMode: (on) => set({ salesMode: on }),
      setPublicViewerMode: (on) => set({ publicViewerMode: on }),
      setShortcutsOpen: (open) => set({ shortcutsOpen: open }),
      openWidePanel: (id) => get().openPanel(id, { toggle: false }),
      closeWidePanel: () => set((s) => (s.widePanel === null ? s : { widePanel: null })),
      toggleWidePanel: (id) => get().openPanel(id),
      setWidePanelPresentation: (panelId, mode) =>
        set((s) => {
          if (!WIDE_PANEL_IDS.has(panelId)) return s;
          const nextPrefs: Partial<Record<PanelId, WidePanelPresentation>> = {
            ...s.widePanelPresentation,
            [panelId]: mode,
          };
          const slot = s.layout.slots[panelId];
          const trayDocked = slot?.zone === 'right' && slot?.visible && s.widePanel === null;

          if (mode === 'dialog' && trayDocked) {
            let nextLayout = layoutHideWidePanelsOnRight(s.layout);
            nextLayout = hidePanelFromDock(nextLayout, panelId);
            return {
              widePanelPresentation: nextPrefs,
              widePanel: panelId,
              layout: nextLayout,
            };
          }

          if (mode === 'tray' && s.widePanel === panelId) {
            return {
              widePanelPresentation: nextPrefs,
              widePanel: null,
              compactDockActive: !FIXED_TRAY_SECTIONS[panelId],
              layout: dockWideAsTray(s.layout, panelId),
            };
          }

          return { widePanelPresentation: nextPrefs };
        }),
      openPanel: (id, opts) => {
        const toggle = opts?.toggle ?? true;
        const traySection = FIXED_TRAY_SECTIONS[id];
        if (traySection) {
          set(s => {
            const isOpen = !s.trayCollapsed && s.trayOpenSections.includes(traySection);
            const others = s.trayOpenSections.filter(section => section !== traySection);
            return { trayCollapsed: false, compactDockActive: false, trayOpenSections: toggle && isOpen ? others : [...others, traySection] };
          });
        }
        if (WIDE_PANEL_IDS.has(id)) {
          set((s) => {
            const mode = resolveWidePanelPresentation(s.widePanelPresentation, id, s.activeStage);
            if (mode === 'tray') {
              const slot = s.layout.slots[id];
              const isTrayed =
                slot?.zone === 'right' && slot?.visible && s.widePanel === null;
              if (toggle && isTrayed) {
                return {
                  widePanel: null,
                  layout: {
                    ...s.layout,
                    slots: { ...s.layout.slots, [id]: { ...slot!, visible: false } },
                  },
                };
              }
              if (!toggle && isTrayed) return s;
              return { widePanel: null, compactDockActive: !traySection, layout: dockWideAsTray(s.layout, id) };
            }

            if (toggle && s.widePanel === id) return { widePanel: null };
            if (!toggle && s.widePanel === id) return s;
            let nextLayout = layoutHideWidePanelsOnRight(s.layout);
            nextLayout = hidePanelFromDock(nextLayout, id);
            return { widePanel: id, layout: nextLayout };
          });
          return;
        }
        set((s) => {
          if (s.widePanel) {
            // Opening a dock panel implicitly closes any open wide dialog so
            // focus / context don't get muddled.
          }
          const slots = s.layout.slots;
          const slot = slots[id];
          const isActiveOnRight = slot?.zone === 'right' && slot?.visible;
          if (toggle && isActiveOnRight) {
            return {
              widePanel: null,
              layout: {
                ...s.layout,
                slots: { ...slots, [id]: { ...slot, visible: false } },
              },
            };
          }
          const nextSlots = { ...slots } as typeof slots;
          for (const key of Object.keys(nextSlots) as PanelId[]) {
            if (key === id) continue;
            const sl = nextSlots[key];
            if (sl?.visible && sl.zone === 'right') {
              nextSlots[key] = { ...sl, visible: false };
            }
          }
          nextSlots[id] = { ...slot, zone: 'right', visible: true };
          return {
            widePanel: null,
            layout: { ...s.layout, slots: nextSlots },
            compactDockActive: !traySection,
          };
        });
      },
      openProducePanel: (id) =>
        set((s) => {
          let layout = s.layout;
          let stageLayouts = s.stageLayouts;
          let activeStage = s.activeStage;
          if (activeStage !== 'produce') {
            const savedOutgoing = cloneWorkspaceLayout(s.layout);
            stageLayouts = { ...s.stageLayouts, [activeStage]: savedOutgoing };
            const incoming = stageLayouts.produce;
            layout = incoming
              ? mergeLayoutBaselines(incoming)
              : buildCuratedStageLayout('produce');
            activeStage = 'produce';
          }
          const slots = layout.slots;
          const slot = slots[id];
          const nextSlots = { ...slots } as typeof slots;
          for (const key of Object.keys(nextSlots) as PanelId[]) {
            if (key === id) continue;
            const sl = nextSlots[key];
            if (sl?.visible && sl.zone === 'right') {
              nextSlots[key] = { ...sl, visible: false };
            }
          }
          nextSlots[id] = {
            ...(slot ?? { collapsed: false, order: 16.5 }),
            zone: 'right',
            visible: true,
          };
          return {
            activeStage,
            stageLayouts,
            compactDockActive: true,
            layout: { ...layout, slots: nextSlots },
            widePanel: null,
            activeTool: sanitizeToolForView(s.activeTool, s.viewMode),
            sketch3d: null,
            hudSnapBadge: null,
          };
        }),
    }),
    {
      name: 'lamna.workspace.layout',
      version: 23,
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
      // v8 → v9: triple-viewport horizontal split percentages.
      // v9 → v10: `showConstraintOverlays` (constraint glyphs on plan).
      // v10 → v11: `activeStage` + `stageLayouts` for Infurnia-style stage strip
      //            (IV-S0). Seeds the active stage bucket with the current
      //            layout so the first stage switch never discards chrome.
      // v11 → v12: `widePanelPresentation` — catalog/materials/hardware default tray (IV-C1).
      // v12 → v13: `panelRailTabByStage` — per-stage PanelRail tab memory (IV-D1).
      // v13 → v14: `catalogSalesChannelId` — last-used sales channel for catalog (IV-C3).
      // v14 → v15: `keymap`, `editorLayout` — SketchUp migration profile + layout mode.
      migrate: (state, fromVersion) => {
         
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
        if (fromVersion < 9) {
          s.viewportTriplePct =
            s.viewportTriplePct &&
            typeof s.viewportTriplePct.plan === 'number' &&
            typeof s.viewportTriplePct.three === 'number' &&
            typeof s.viewportTriplePct.elevation === 'number'
              ? s.viewportTriplePct
              : { plan: 34, three: 33, elevation: 33 };
        }
        if (fromVersion < 10) {
          s.showConstraintOverlays = s.showConstraintOverlays !== false;
        }
        if (fromVersion < 11) {
          const stage = isWorkspaceStage(s.activeStage) ? s.activeStage : 'design';
          s.activeStage = stage;
          s.stageLayouts =
            s.stageLayouts && typeof s.stageLayouts === 'object' && !Array.isArray(s.stageLayouts)
              ? s.stageLayouts
              : {};
          if (s.layout && !s.stageLayouts[stage]) {
            s.stageLayouts[stage] = mergeLayoutBaselines(s.layout);
          }
        }
        if (fromVersion < 12) {
          s.widePanelPresentation =
            s.widePanelPresentation && typeof s.widePanelPresentation === 'object' && !Array.isArray(s.widePanelPresentation)
              ? s.widePanelPresentation
              : {};
          const wp = s.widePanel as PanelId | null | undefined;
          if (
            wp &&
            WIDE_PANEL_IDS.has(wp) &&
            s.layout &&
            resolveWidePanelPresentation(s.widePanelPresentation, wp, s.activeStage) === 'tray'
          ) {
            s.layout = dockWideAsTray(s.layout, wp);
            s.widePanel = null;
          }
        }
        if (fromVersion < 13) {
          s.panelRailTabByStage =
            s.panelRailTabByStage &&
            typeof s.panelRailTabByStage === 'object' &&
            !Array.isArray(s.panelRailTabByStage)
              ? s.panelRailTabByStage
              : {};
        }
        if (fromVersion < 14) {
          s.catalogSalesChannelId = typeof s.catalogSalesChannelId === 'string' ? s.catalogSalesChannelId : '';
        }
        if (fromVersion < 15) {
          s.keymap = s.keymap === 'sketchup' ? 'sketchup' : 'lamna';
          s.editorLayout = s.editorLayout === 'sketchup' ? 'sketchup' : 'staged';
        }
        if (fromVersion < 16) {
          // SketchUp UI becomes the default design-screen experience —
          // one-time switch; users can return via the TopRibbon toggle.
          s.editorLayout = 'sketchup';
          if (s.viewMode === 'plan' || s.viewMode === 'split') s.viewMode = '3d';
        }
        if (fromVersion < 17) {
          s.trayOpenSections = Array.isArray(s.trayOpenSections) ? s.trayOpenSections : ['entity', 'scenes'];
        }
        if (fromVersion < 18 && s.layout?.slots) {
          const extra: Partial<Record<PanelId, DockSlot>> = {
            scenes: { zone: 'right', collapsed: false, visible: false, order: 30 },
            outliner: { zone: 'right', collapsed: false, visible: false, order: 31 },
            'job-tree': { zone: 'right', collapsed: false, visible: false, order: 32 },
          };
          s.layout.slots = { ...s.layout.slots, ...extra };
        }
        if (fromVersion < 19 && s.layout?.slots) {
          s.layout.slots = {
            ...s.layout.slots,
            'construction-methods': {
              zone: 'right',
              collapsed: false,
              visible: false,
              order: 16.5,
            },
          };
        }
        if (fromVersion < 20) {
          // SketchUp layout ships with SketchUp key bindings by default.
          if (s.editorLayout === 'sketchup') s.keymap = 'sketchup';
        }
        if (fromVersion < 21 && s.layout?.slots?.['sales-channels']) {
          // Sales-channels outbound manager must not cover the canvas on first open.
          s.layout.slots['sales-channels'] = {
            ...s.layout.slots['sales-channels'],
            visible: false,
          };
        }
        if (fromVersion < 22 && s.layout?.slots?.materials) {
          s.layout.slots.materials = {
            ...s.layout.slots.materials,
            visible: true,
          };
        }
        if (fromVersion < 23 && s.layout?.slots?.materials) {
          // Rev 13 P1 — materials tray visible without reload for all persisted layouts.
          s.layout.slots.materials = {
            ...s.layout.slots.materials,
            visible: true,
            collapsed: s.layout.slots.materials.collapsed ?? false,
          };
        }
        return s;
      },
      // Only persist the layout + tool/view preferences. Selection, cursor and
      // HUD are session-only.
      partialize: (s) => ({
        layout: s.layoutBeforePresent ?? s.layout,
        activeStage: s.activeStage,
        stageLayouts: s.stageLayouts,
        activeTool: s.toolBeforePresent ?? s.activeTool,
        viewMode: s.viewMode,
        showAutoDimensions: s.showAutoDimensions,
        showSnapGuides: s.showSnapGuides,
        showGrid: s.showGrid,
        showConstraintOverlays: s.showConstraintOverlays,
        daylightHour: s.daylightHour,
        lightsOn: s.lightsOn,
        qualityFx: s.qualityFx,
        displayLengthUnit: s.displayLengthUnit,
        catalogChannel: s.catalogChannel,
        catalogRegion: s.catalogRegion,
        catalogSalesChannelId: s.catalogSalesChannelId,
        salesMode: s.salesMode,
        viewportSplitPct: s.viewportSplitPct,
        viewportTriplePct: s.viewportTriplePct,
        widePanelPresentation: s.widePanelPresentation,
        panelRailTabByStage: s.panelRailTabByStage,
        keymap: s.keymap,
        editorLayout: s.editorLayout,
        trayWidth: s.trayWidth,
        trayCollapsed: s.trayCollapsed,
        trayOpenSections: s.trayOpenSections,
      }),
    }
  )
);

/** Re-export raw `useStore` for selector composition if ever needed. */
export const useWorkspace = <T,>(selector: (s: WorkspaceState) => T): T =>
  useStore(useWorkspaceStore, selector);

export const PRESET_LAYOUTS = PRESETS;
