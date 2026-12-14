import { ComponentFittingPicker } from './ComponentFittingPicker';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useDesignStore } from '../../../stores/design.store';
import { useWorkspace, useWorkspaceStore } from '../../../stores/workspace.store';
import { DrawingNoteField, NumberField, TextField, SectionHeader } from './Field';
import { HardwareSheetButton } from '../HardwareSheetButton';
import { ManufacturerFitting, HingeDatumEditor } from '../ManufacturerFitting';
import { ShutterInlaySketch } from './ShutterInlaySketch';
import { CabinetGlassCoatingSchema, ModuleStyleSchema } from '@lamna/types';
import type { DoorStyle, Module, ModuleStyle, WardrobeInternal, ModuleType } from '@lamna/types';
import {
  customBodySmoothAngle,
  supportsClearWardrobeShelf,
  wardrobeBoard,
  wallMounted,
  cabinetCeilingIssue,
  cabinetFrontEdgeRadius,
  cabinetGlassParts,
  isCabinetGlassShelf,
  cabinetPresentationPanels,
  cabinetPresetRecess,
  DEFAULT_CABINET_GLASS_ROUGHNESS,
  DEFAULT_CABINET_GLASS_REED_DEPTH_MM,
  panelsOf,
  SHUTTER_GAP_MM,
  isBlindCorner,
  classicalShakerFace,
  verticalGrooveFace,
  customBodyStockVeneer,
  groovedMassingProfile,
  massingEdgeRadiusLimit,
  supportsMassingFinishRepeat,
  massingFinishWorktops,
  resolveCabinetStack,
  setShutterRegionFinish,
  mergeShutterSplit,
  isShutterFaceRole,
  SHUTTER_SYSTEM_SKUS,
  DEFAULT_BACK_OFFSET_MM,
  DEFAULT_BACK_THICK_MM,
  isSlidingWardrobe,
  slidingWardrobeLayout,
  splitBackJoint,
  slidingLeafTravel,
  lCornerExtents,
  operatingFitIssues,
  maxBackOffsetMm,
  SHELF_FRONT_REVEAL_MM,
  SLIDING_SHELF_FRONT_REVEAL_MM,
  drawingUnitLabel,
  drawingUnitNumbers,
  supportsWorktop,
} from '@lamna/parametric';
import { TrashIcon, ArrowsPointingOutIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { PULL_CATALOG, findPullPreset } from '../../../lib/pullCatalog';
import { useCatalog } from '../../../hooks/useCatalog';
import { newId } from '../../../lib/ids';
import { moduleJaaliHoles } from '../../../lib/jaaliGlyphs';
import { resolveModuleInDesign, modulesOnSameWallRun } from '../../../lib/resolveModuleSelection';
import { swapRunModuleWidth } from '../../../lib/kitchenRunKit';
import { toast } from 'sonner';
import { snapWardrobeOffsetMm } from '../../../lib/wardrobeUvSnap';
import { useCreateCustomModule, usePublishCustomModuleToCatalog } from '../../../hooks/useCustomModules';
import { resizedSketchProfile } from '../../../lib/sketch3dMassing';
import { installationJpeg } from '../../../lib/installationImage';
import { moduleToCustomModuleDraft } from '../../../lib/moduleCatalogSnapshot';

const INSPECTOR_MODULE_TYPES: readonly ModuleType[] = ['base', 'wall', 'corner', 'open', 'custom', 'massing'];

const MASSING_FACE_KEYS = ['right', 'left', 'front', 'back', 'top', 'bottom'] as const;
const DOOR_STYLES: readonly DoorStyle[] = ['shaker', 'slab', 'raised', 'glass', 'open'];
const MODULE_SIDES4 = ['top', 'bottom', 'left', 'right'] as const;

const WARDROBE_KINDS: WardrobeInternal['kind'][] = [
  'mirror',
  'glass-shutter',
  'tinted-glass',
  'ventilation-grill',
  'pull-out-tie',
  'pull-out-tray',
  'pull-out-trouser',
  'jewelry-tray',
  'sliding-mirror',
  'hanger-rod',
  'clothing-rail',
  'vertical-divider',
  'horizontal-partition',
  'shelf',
  'drawer',
  'divisional-shutter',
];

export type ModuleSection = 'entity' | 'construction' | 'fronts' | 'geometry';
export function ModuleInspector({ section }: { section?: ModuleSection } = {}) {
  const selection = useWorkspace((s) => s.selection);
  const designState = useDesignStore((s) => s.state);
  const selectedModuleIdStore = useDesignStore((s) => s.selectedModuleId);
  const selectedModuleId = selection.kind === 'module' ? selection.id : selectedModuleIdStore;
  const selectedRoomId = useDesignStore((s) => s.selectedRoomId);
  const resolved = useMemo(
    () => resolveModuleInDesign(designState, selectedModuleId),
    [designState, selectedModuleId]
  );
  const roomId = resolved?.room.id ?? selectedRoomId;
  const moduleId = resolved?.module.id ?? selectedModuleId;
  const mod = resolved?.module;
  const room =
    resolved?.room ?? designState.rooms.find((r) => r.id === roomId);
  const finishWorktops = mod ? massingFinishWorktops(mod, room?.worktops) : [];
  const linkedFinishWorktop = finishWorktops.find(top => top.id === mod?.massingFinishWorktopId);
  const jaaliHoleCount = mod && room ? moduleJaaliHoles(mod, room).length : 0;
  const updateModule = useDesignStore((s) => s.updateModule);
  const removeModule = useDesignStore((s) => s.removeModule);
  const style = useDesignStore((s) =>
    s.state.rooms
      .find((r) => r.id === roomId)
      ?.moduleStyles?.find((ms) => ms.moduleId === moduleId)
  );
  const setModuleStyle = useDesignStore((s) => s.setModuleStyle);
  const addWardrobeInternal = useDesignStore((s) => s.addWardrobeInternal);
  const updateWardrobeInternal = useDesignStore((s) => s.updateWardrobeInternal);
  const removeWardrobeInternal = useDesignStore((s) => s.removeWardrobeInternal);
  const scaleModuleImportMesh = useDesignStore((s) => s.scaleModuleImportMesh);
  const createCustomModule = useCreateCustomModule();
  const publishCustomModule = usePublishCustomModuleToCatalog();
  const wardrobeInternals = useDesignStore(
    (s) => s.state.rooms.find((r) => r.id === roomId)?.wardrobeInternals
  );
  const wardrobeRows = useMemo(
    () => (wardrobeInternals ?? []).filter((w) => w.moduleId === moduleId && w.kind !== 'led-strip'),
    [wardrobeInternals, moduleId]
  );
  const pickedWardrobeId =
    selection.kind === 'wardrobe-internal' && selection.parentId === roomId ? selection.id : null;
  const wardrobeRowRefs = useRef<Map<string, HTMLLIElement | null>>(new Map());
  useEffect(() => {
    if (!pickedWardrobeId) return;
    const el = wardrobeRowRefs.current.get(pickedWardrobeId);
    el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [pickedWardrobeId]);

  const panels = useMemo(() => mod ? panelsOf(mod, undefined, { style }) : [], [mod, style]);
  const fronts = useMemo(() => panels.filter(p => p.frontKey), [panels]);
  const hasNaturalOakFace = fronts.some(front =>
    (front.material.trim().toLowerCase() === 'natural oak' &&
      !front.panelMaterials?.outer?.id && !front.localMaterialId) ||
    front.shutterFace?.panels.some(panel => panel.finishId !== front.material &&
      panel.finishId?.trim().toLowerCase() === 'natural oak'));
  const focusedDoorLeaf = selection.kind === 'module-door-leaf' && selection.parentId === roomId
    ? fronts.findIndex((part, i) => part.frontKey === selection.id || String(i) === selection.id) : -1;
  const focusedDoorLeafOk = focusedDoorLeaf >= 0 ? focusedDoorLeaf : null;
  const focusedFrontKey = fronts[focusedDoorLeaf]?.frontKey;
  const slidePreview = useWorkspace(s => s.slidingPreview);
  useEffect(() => {
    if (!section || section === 'fronts') return () => useWorkspaceStore.getState().setSlidingPreview(null);
  }, [section, roomId, moduleId, focusedFrontKey]);
  const systemLeafIndex = focusedDoorLeafOk ?? 0;

  const doorLeafRowRefs = useRef<Map<number, HTMLDivElement | null>>(new Map());
  const [pulseLeaf, setPulseLeaf] = useState<number | null>(null);
  const [scaleTargetW, setScaleTargetW] = useState<number | null>(null);
  const [scaleTargetH, setScaleTargetH] = useState<number | null>(null);
  const [scaleTargetD, setScaleTargetD] = useState<number | null>(null);

  useEffect(() => {
    if (!mod?.importMeshGeometry) return;
    setScaleTargetW(mod.width);
    setScaleTargetH(mod.height);
    setScaleTargetD(mod.depth);
  }, [mod?.id, mod?.importMeshGeometry, mod?.width, mod?.height, mod?.depth]);

  useEffect(() => {
    if (focusedDoorLeafOk === null) return;
    const el = doorLeafRowRefs.current.get(focusedDoorLeafOk);
    el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [focusedDoorLeafOk]);

  useEffect(() => {
    if (focusedDoorLeafOk === null) return;
    setPulseLeaf(focusedDoorLeafOk);
    const t = window.setTimeout(() => setPulseLeaf(null), 1200);
    return () => clearTimeout(t);
  }, [focusedDoorLeafOk]);
  const catalogQ = useCatalog();
  const catalogNameById = useMemo(() => {
    const m = new Map<string, string>();
    for (const it of catalogQ.data ?? []) {
      if (it.id) m.set(it.id, it.name);
    }
    return m;
  }, [catalogQ.data]);
  const catalogItemForModule = useMemo(
    () =>
      mod?.catalogItemId ? catalogQ.data?.find((c) => c.id === mod.catalogItemId) : undefined,
    [catalogQ.data, mod?.catalogItemId]
  );
  const moduleSkuParameters = catalogItemForModule?.moduleParameters;

  const runModules = useMemo(
    () => (room && moduleId ? modulesOnSameWallRun(room, moduleId) : []),
    [room, moduleId]
  );
  const heightStack = useMemo(() => {
    if (!mod) return null;
    const cat = catalogQ.data?.find((c) => c.id === mod.catalogItemId)?.category;
    return resolveCabinetStack(mod, style, cat);
  }, [mod, style, catalogQ.data]);
  const fitIssues = useMemo(
    () => mod ? operatingFitIssues(mod) : [],
    [mod],
  );

  if (!room || !roomId || !moduleId || !mod) {
    return <p className="p-4 text-xs text-[color:var(--muted-foreground)]">Module not found.</p>;
  }
  const ceilingIssue = cabinetCeilingIssue(room, mod);
  const highestWall = room.walls.reduce((h, wall) => Math.max(h, wall.height), 0);
  const mountedTop = (mod.mountBottomMm ?? 1400) + mod.height;
  const set = (patch: Partial<Module>) => updateModule(roomId, moduleId, patch);
  function editShutterFace(update: (face: NonNullable<Module['shutterFace']>) => NonNullable<Module['shutterFace']>) {
    if (!mod?.shutterFace) return;
    const face = update(mod.shutterFace);
    const customPanelsRaw = mod.customPanelsRaw?.map(panel => panel.shutterFace
      ? { ...panel, shutterFace: update(panel.shutterFace) } : panel);
    set({ shutterFace: face, ...(customPanelsRaw ? { customPanelsRaw } : {}) });
  }
  const sketchHost = fronts.find(p => isShutterFaceRole(p.type, p.name));
  const slabShutters = fronts.filter(p => p.role === 'shutter');
  const canAddVerticalGrooves = !mod.shutterFace && mod.type !== 'custom' && !mod.importMeshGeometry
    && (style?.doorStyle ?? 'slab') === 'slab' && slabShutters.length > 0
    && slabShutters.length === fronts.length
    && slabShutters.every(panel => !panel.shape && !panel.shutterFace && panel.width >= 100
      && panel.length >= 100 && panel.thick >= 12);
  const slide = slidingWardrobeLayout(mod, style?.revealMm);
  const joint = splitBackJoint(mod);
  const travel = slide && focusedFrontKey?.startsWith('sliding-')
    ? slidingLeafTravel(slide, Number(focusedFrontKey.slice(8)) - 1) : null;
  const backThickNow = mod.backThickMm ?? DEFAULT_BACK_THICK_MM;
  const lPlan = lCornerExtents(mod);
  const frontGap = isSlidingWardrobe(mod) ? SLIDING_SHELF_FRONT_REVEAL_MM : SHELF_FRONT_REVEAL_MM;
  const backDepthForClamp = lPlan?.leg ?? mod.depth;
  const backSetMax = Math.max(0, maxBackOffsetMm(backDepthForClamp, backThickNow, frontGap));
  const backSetNow = Math.min(mod.backOffsetMm ?? DEFAULT_BACK_OFFSET_MM, backSetMax);
  const shelfNow = Math.max(0, Math.round(mod.depth - frontGap - (backSetNow + backThickNow)));
  const catalogSlug = (mod.catalogItemId ?? '').split(':').pop() ?? '';
  const wardrobeFamily =
    (/wardrobe/i.test(catalogItemForModule?.category ?? '') &&
      !/loft/i.test(catalogItemForModule?.category ?? '')) ||
    /^(wh|ws|wwi|wcorn)-/i.test(catalogSlug) ||
    (!mod.catalogItemId && mod.type === 'base' && mod.height >= 1800);
  const blindCorner = /blind/i.test(catalogSlug);

  const applyRunWidthSwap = (newWidthMm: number) => {
    if (!room) return;
    const patches = swapRunModuleWidth(room, moduleId, newWidthMm);
    if (!patches) {
      toast.error('Could not rebalance wall run');
      return;
    }
    for (const p of patches) {
      updateModule(roomId, p.id, {
        x: p.x,
        y: p.y,
        ...(p.width != null ? { width: p.width } : {}),
      });
    }
    toast.success(`Run module ${newWidthMm} mm — gaps rebalanced`);
  };

  return (
    <div className="p-3">
      {(!section || section === 'entity') && <>
      <header className="flex items-center justify-between gap-2 pb-2 border-b border-[color:var(--border)] mb-2">
        <div className="min-w-0 flex-1">
          <p className="text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)]">
            {room && mod.type !== 'massing' ? drawingUnitLabel(drawingUnitNumbers(room).get(moduleId)!) : 'Module'}
          </p>
          {room && <p className="truncate text-xs text-[color:var(--muted-foreground)]">{room.name}</p>}
          {['module-panel', 'module-face', 'module-door-leaf'].includes(selection.kind) &&
            <p className="break-words text-xs">Selected {selection.kind === 'module-panel' ? 'panel' : selection.kind === 'module-face' ? 'face' : 'front'} · {selection.id}</p>}
        </div>
        <div className="flex items-center gap-0.5">
        <button
          type="button"
          data-testid="save-as-sku"
          disabled={createCustomModule.isPending || publishCustomModule.isPending}
          onClick={() => {
            const name = window.prompt('SKU name', `${mod.type} ${mod.width}×${mod.height}`);
            if (!name?.trim()) return;
            const draft = moduleToCustomModuleDraft(mod, name.trim());
            void createCustomModule
              .mutateAsync(draft)
              .then((created) => publishCustomModule.mutateAsync(created.id))
              .then(() => toast.success('Saved as personal SKU — Catalog → Personal'))
              .catch((e) => toast.error(e instanceof Error ? e.message : 'Save as SKU failed'));
          }}
          className="rounded-md px-1.5 py-1 text-[10px] font-medium hover:bg-[color:var(--muted)]"
          title="Save placed module as org/personal SKU"
        >
          Save as SKU
        </button>
        <button
          type="button"
          onClick={() => removeModule(roomId, moduleId)}
          className="rounded-md p-1.5 text-red-600 hover:bg-red-500/10"
          title="Delete module"
          aria-label="Delete module"
        >
          <TrashIcon className="size-4" />
        </button>
        </div>
      </header>
      <label className="block text-xs">
        <span>Module type</span>
        <select
          className="ws-input w-full text-xs font-semibold capitalize"
          value={mod.type}
          onChange={(e) => {
            const type = e.target.value as ModuleType;
            const patch: Partial<Module> = { type };
            if (type === 'massing') {
              if (mod.massingPitchDeg === undefined) patch.massingPitchDeg = 0;
              if (mod.massingRollDeg === undefined) patch.massingRollDeg = 0;
            }
            set(patch);
          }}
        >
          {INSPECTOR_MODULE_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </label>


      {(mod.placementWarnings && mod.placementWarnings.length > 0) || fitIssues.length > 0 ? (
        <div className="mb-2 flex flex-wrap gap-1">
          {fitIssues.map((issue) => (
            <span
              key={issue.code}
              className="inline-flex items-center rounded-full border border-amber-500/50 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-900 dark:text-amber-100"
            >
              {issue.message}
            </span>
          ))}
          {mod.placementWarnings?.includes('adjacent-swing-door') ? (
            <span className="inline-flex items-center rounded-full border border-amber-500/50 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-900 dark:text-amber-100">
              Adjacent swing doors — check ~450&nbsp;mm clearance
            </span>
          ) : null}
          {mod.placementWarnings?.includes('wide-run-gap') ? (
            <span className="inline-flex items-center rounded-full border border-amber-500/50 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-900 dark:text-amber-100">
              Wide equal gaps — add a filler or change widths before issue
            </span>
          ) : null}
          {mod.placementWarnings?.includes('outside-room') ? (
            <span className="inline-flex items-center rounded-full border border-red-500/50 bg-red-500/10 px-2 py-0.5 text-[10px] font-medium text-red-900 dark:text-red-100">
              Outside room bounds — move cabinet inside walls
            </span>
          ) : null}
        </div>
      ) : null}

      {jaaliHoleCount > 0 ? (
        <p
          data-testid="jaali-hole-summary"
          className="mb-2 rounded-md border border-sky-500/40 bg-sky-500/10 px-2 py-1 text-[11px] text-sky-800 dark:text-sky-100"
        >
          {jaaliHoleCount} back-panel jaali cutout{jaaliHoleCount === 1 ? '' : 's'} (visible on plan + elevation)
        </p>
      ) : null}

      <SectionHeader title="Dimensions" />
      </>}
      {(!section || section === 'construction') && <>
      {runModules.length >= 2 ? (
        <div className="mb-2 space-y-1">
          <p className="text-[10px] text-[color:var(--muted-foreground)]">
            Wall run ({runModules.length} modules) — swap width without re-macro; gaps rebalance.
          </p>
          <div className="flex flex-wrap gap-1">
            {[450, 600].map((w) => (
              <button
                key={w}
                type="button"
                data-testid={`swap-run-width-${w}`}
                onClick={() => applyRunWidthSwap(w)}
                className={`rounded border px-2 py-0.5 text-[10px] font-medium ${
                  mod.width === w
                    ? 'border-[color:var(--primary)] bg-[color:var(--primary)]/10 text-[color:var(--primary)]'
                    : 'border-[color:var(--border)] hover:bg-[color:var(--muted)]'
                }`}
              >
                {w} mm
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {resizedSketchProfile(mod, { width: mod.width, depth: mod.depth }) && (
        <div className="text-xs" role="status">
          <p>The drawn outline differs from the saved width or depth.</p>
          <button type="button" className="underline" onClick={() => set({ width: mod.width, depth: mod.depth })}>
            Fit outline to saved dimensions
          </button>
        </div>
      )}
      </>}
      {(!section || section === 'entity') && <>
      <NumberField key={mod.id + '-width'} reviewSharedChanges label="Width" value={mod.width} onChange={(width) => set({ width })} min={50} max={6000} step={10} />
      <NumberField key={mod.id + '-height'} reviewSharedChanges label="Height" value={mod.height} onChange={(height) => set({ height })} min={50} max={6000} step={10} />
      <NumberField
        label="Depth"
        key={mod.id + '-depth'}
        reviewSharedChanges
        value={lPlan ? lPlan.spanY : mod.depth}
        onChange={(depth) => set({ depth })}
        min={50}
        max={2000}
        step={10}
      />
      {heightStack && heightStack.rule !== 'as-entered' && heightStack.rule !== 'on-tile' && (
        <NumberField key={mod.id + '-skirting-height'} reviewSharedChanges label="Skirting height"
          value={heightStack.skirtingMm} min={0}
          max={heightStack.rule === 'includes-skirting' ? Math.max(0, Math.min(300, mod.height - 50)) : 300}
          onChange={heightMm => set({ skirtingSpec: { ...mod.skirtingSpec, heightMm } })} />
      )}
      {wallMounted(mod) && <NumberField key={mod.id + '-mount'} reviewSharedChanges
        label="Cabinet bottom above floor" value={mod.mountBottomMm ?? 1400}
        min={0} step={1} onChange={mountBottomMm => set({ mountBottomMm })} />}
      {mod.type === 'massing' && <NumberField key={mod.id + '-elevation'} reviewSharedChanges
        label="Bottom above floor" value={mod.mountBottomMm ?? 0}
        min={0} step={1} onChange={mountBottomMm => set({ mountBottomMm })} />}
      {ceilingIssue ? <p role="alert" className="text-xs text-amber-700">{ceilingIssue}</p>
        : wallMounted(mod) && highestWall > 0 && mountedTop > highestWall &&
          <p className="text-xs text-amber-700">Cabinet top {mountedTop} mm is above the tallest modeled wall ({highestWall} mm). Check the mounting detail.</p>}
      {heightStack?.rule === 'base-excludes-skirt-and-top' ? (
        <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug mt-1">
          Carcass only. Total {heightStack.carcassMm + heightStack.skirtingMm + heightStack.countertopMm} mm
          ({heightStack.carcassMm} + skirting {heightStack.skirtingMm} + counter {heightStack.countertopMm}),
          then {heightStack.floorTileMm} mm floor tile.
        </p>
      ) : null}
      {heightStack?.rule === 'floor-skirt' ? (
        <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug mt-1">
          Carcass only. Total {heightStack.carcassMm + heightStack.skirtingMm} mm
          ({heightStack.carcassMm} + skirting {heightStack.skirtingMm}), no countertop,
          then {heightStack.floorTileMm} mm floor tile.
        </p>
      ) : null}
      {heightStack?.rule === 'includes-skirting' ? (
        <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug mt-1">
          Includes skirting {heightStack.skirtingMm} mm. Side panels run to the floor
          ({heightStack.carcassMm} mm). Front and back skirting only.
          Floor tile lifts the unit {heightStack.floorTileMm} mm.
        </p>
      ) : null}
      {heightStack?.rule === 'on-tile' ? (
        <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug mt-1">
          Panel height as entered, lifted {heightStack.floorTileMm} mm for floor tile.
        </p>
      ) : null}
      {heightStack?.rule === 'as-entered' && mod.type === 'wall' ? (
        <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug mt-1">
          Height is the cabinet alone. No skirting, counter, or pelmet.
        </p>
      ) : null}
      </>}
      {(!section || section === 'construction') && <>
      <NumberField label="Thickness" value={mod.thick} onChange={(thick) => set({ thick })} min={6} max={50} step={1} />
      <NumberField
        label="Back setback"
        value={backSetNow}
        onChange={(backOffsetMm) => set({ backOffsetMm })}
        min={0}
        max={backSetMax}
        step={1}
      />
      <NumberField
        label="Back thickness"
        value={backThickNow}
        onChange={(backThickMm) => set({ backThickMm })}
        min={4}
        max={25}
        step={1}
      />
      {slide && <label className="block text-[10px]">Back construction
        <select aria-label="Back construction" className="ws-input w-full" value={mod.backJoint ? 'split' : 'one-piece'}
          onChange={event => set({ backJoint: event.target.value === 'split' ? {} : undefined })}>
          <option value="one-piece">One-piece back</option>
          <option value="split">Split back on full-height partition</option>
        </select>
      </label>}
      {joint && <>
        <label className="block text-[10px]">Shelf and back bays
          <select aria-label="Shelf and back bays" className="ws-input w-full" value={joint.bays}
            onChange={e => set({ backJoint: { ...mod.backJoint, bays: Number(e.target.value) } })}>
            {[2, 3, 4, 5, 6].map(bays => <option key={bays} value={bays}
              disabled={!splitBackJoint({ ...mod, backJoint: { bays } })}>{bays}</option>)}
          </select>
        </label>
        <NumberField label="Back joint from outside left" value={joint.fromLeft} min={joint.min} max={joint.max}
          onChange={fromLeftMm => set({ backJoint: { ...mod.backJoint, fromLeftMm } })} />
        <p className="text-[10px]">Clear bay widths {joint.clearSpans.map(w => Number(w.toFixed(3))).join(' / ')} mm.</p>
        {mod.backJoint?.fromLeftMm != null && <button className="ws-input" type="button"
          onClick={() => set({ backJoint: { bays: mod.backJoint?.bays } })}>Equal bays on resize</button>}
      </>}
      {lPlan ? (
        <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug mt-1">
          L footprint {lPlan.spanX} × {lPlan.spanY} mm. Each leg is {lPlan.leg} mm deep. The notch faces the room.
          Back board is {backThickNow} mm, set {backSetNow} mm in from the rear of the back leg.
        </p>
      ) : (
        <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug mt-1">
          Back board is {backThickNow} mm, set {backSetNow} mm in from the rear. The shelf stops {frontGap} mm behind the front
          and on the inner face of that back ({shelfNow} mm in this {mod.depth} mm carcass).
        </p>
      )}
      {!slide && !blindCorner && !lPlan && !mod.drawers && ['base', 'wall', 'tall', 'custom'].includes(mod.type) &&
        <label className="my-2 grid gap-1 text-[11px]">Shutter mounting
          <select className="ws-input w-full" value={mod.shutterMounting ?? 'full-overlay'}
            onChange={event => set({ shutterMounting: event.target.value as Module['shutterMounting'] })}>
            <option value="full-overlay">Full overlay</option>
            <option value="half-overlay">Half overlay</option>
            <option value="inset">Inset</option>
          </select>
        </label>}
      {blindCorner ? (
        <NumberField
          label="Blind shutter"
          value={mod.shutterWidthMm ?? Math.min(mod.width - 120, Math.max(300, mod.depth))}
          onChange={(shutterWidthMm) => set({ shutterWidthMm })}
          min={100}
          max={Math.max(120, mod.width - 80)}
          step={1}
        />
      ) : null}
      <NumberField
        label="Order qty"
        value={mod.orderQuantity ?? 1}
        onChange={(orderQuantity) => set({ orderQuantity })}
        min={1}
        max={999}
        step={1}
        unit="×"
      />

      {mod.type !== 'massing' && <label className="flex items-center gap-2 text-xs">
        <input type="checkbox" checked={!mod.excludedFromProduction}
          onChange={event => set({ excludedFromProduction: !event.target.checked })} />
        Include in drawings and production order
      </label>}
      {mod.excludedFromProduction && <p className="text-xs text-[color:var(--muted-foreground)]">
        This alternative stays in the editor. Client renders use the included cabinets.
      </p>}
      {mod.hidden && <div className="flex items-center justify-between gap-2 text-xs">
        <span>Hidden in plan and 3D. {mod.excludedFromProduction ? 'Excluded from the order.' : 'Included in the order.'}</span>
        <button type="button" className="ws-button" onClick={() => set({ hidden: false })}>Show cabinet</button>
      </div>}
      </>}
      {(!section || section === 'geometry') && <>
      <SectionHeader title="Push / Pull face" />
      <PushPullGrid mod={mod} set={set} />
      <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug mt-1">
        Anchors the opposite face — the module grows in only one direction. Hold ⇧ for a 50&nbsp;mm step.
        Drag the back board itself to pull its setback for the site. The rear face of the carcass still changes the cabinet depth.
        {mod.type === 'massing' ? (
          <>
            {' '}
            With pitch or roll, use the <span className="font-medium">massing</span> tool in 3D for face drag along the true
            normal.
          </>
        ) : null}
      </p>

      {mod.importMeshGeometry && <SectionHeader title="Imported mesh" />}
      {(mod.importMeshGeometry || (mod.type === 'massing' && mod.massingProfile && !mod.massingEdgeRadiusMm)) && (
        <label className="flex flex-col gap-1 text-xs mb-2">
          Edge smoothing
          <span className="text-[color:var(--muted-foreground)]">
            {customBodySmoothAngle(mod) ?? (mod.importMeshGeometry ? 30 : 0)}°
          </span>
          <input
            aria-label="Edge smoothing"
            type="range"
            min={0}
            max={180}
            step={1}
            value={customBodySmoothAngle(mod) ?? (mod.importMeshGeometry ? 30 : 0)}
            onChange={event => set({ importMeshSmoothAngleDeg: Number(event.target.value) })}
            className="w-full accent-[color:var(--primary)]"
          />
        </label>
      )}
      {mod.importMeshGeometry ? (
        <>
          <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug mt-1 mb-2">
            0° keeps each face flat. Higher angles smooth across more edges.
          </p>
          <SectionHeader title="Scale to dimensions" />
          <NumberField
            label="Target W"
            value={scaleTargetW ?? mod.width}
            onChange={(v) => setScaleTargetW(v)}
            min={10}
            max={6000}
            step={1}
          />
          <NumberField
            label="Target H"
            value={scaleTargetH ?? mod.height}
            onChange={(v) => setScaleTargetH(v)}
            min={10}
            max={6000}
            step={1}
          />
          <NumberField
            label="Target D"
            value={scaleTargetD ?? mod.depth}
            onChange={(v) => setScaleTargetD(v)}
            min={10}
            max={6000}
            step={1}
          />
          <button
            type="button"
            className="mt-1 w-full rounded-md border border-[color:var(--border)] bg-[color:var(--muted)] px-2 py-1.5 text-xs font-medium hover:bg-[color:var(--accent)]"
            onClick={() => {
              const w = scaleTargetW ?? mod.width;
              const h = scaleTargetH ?? mod.height;
              const d = scaleTargetD ?? mod.depth;
              if (w <= 0 || h <= 0 || d <= 0) {
                toast.error('Target dimensions must be positive');
                return;
              }
              scaleModuleImportMesh(roomId, moduleId, w, d, h);
              toast.success(`Scaled mesh to ${w} × ${d} × ${h} mm`);
            }}
          >
            Apply scale
          </button>
        </>
      ) : null}

      <SectionHeader title="Position" action={<ArrowsPointingOutIcon className="size-3 opacity-50" />} />
      <NumberField label="X" value={mod.x} onChange={(x) => set({ x })} step={10} />
      <NumberField label="Y" value={mod.y} onChange={(y) => set({ y })} step={10} />
      <NumberField
        label="Rotation"
        value={mod.orientation ?? 0}
        onChange={(orientation) => set({ orientation })}
        min={-360}
        max={360}
        step={15}
        unit="°"
      />

      </>}
      {(!section || section === 'construction') && <>
      {mod.type !== 'massing' ? (
        <>
          <SectionHeader title="Countertop &amp; skirting (instance)" />
          <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug mt-1 mb-1">
            Overrides global K&amp;W defaults for worktop generation and toe-kick finish on this cabinet.
          </p>
          <TextField
            label="Countertop material"
            value={mod.countertopSpec?.material ?? ''}
            onChange={(material) =>
              set({
                countertopSpec: { ...mod.countertopSpec, material: material || undefined },
              })
            }
          />
          <NumberField
            label="Countertop thick (mm)"
            value={mod.countertopSpec?.thicknessMm ?? 40}
            onChange={(thicknessMm) =>
              set({
                countertopSpec: { ...mod.countertopSpec, thicknessMm: thicknessMm <= 0 ? undefined : thicknessMm },
              })
            }
            min={8}
            max={120}
            step={1}
            unit=""
          />
          <label className="flex items-center gap-2 text-[10px] mb-1">
            <span className="w-28 shrink-0 text-[color:var(--muted-foreground)]">CT edge</span>
            <select
              className="ws-input flex-1 text-[11px]"
              value={mod.countertopSpec?.edgeProfile ?? ''}
              onChange={(e) =>
                set({
                  countertopSpec: {
                    ...mod.countertopSpec,
                    edgeProfile: (e.target.value || undefined) as NonNullable<
                      Module['countertopSpec']
                    >['edgeProfile'],
                  },
                })
              }
            >
              <option value="">—</option>
              <option value="square">square</option>
              <option value="eased">eased</option>
              <option value="bullnose">bullnose</option>
              <option value="mitred">mitred</option>
              <option value="ogee">ogee</option>
            </select>
          </label>
          <TextField
            label="Skirting material"
            value={mod.skirtingSpec?.material ?? ''}
            onChange={(material) =>
              set({ skirtingSpec: { ...mod.skirtingSpec, material: material || undefined } })
            }
          />
          <NumberField
            label="Skirting thick (mm)"
            value={mod.skirtingSpec?.thicknessMm ?? 18}
            onChange={(thicknessMm) =>
              set({
                skirtingSpec: { ...mod.skirtingSpec, thicknessMm: thicknessMm <= 0 ? undefined : thicknessMm },
              })
            }
            min={0}
            max={80}
            step={1}
            unit=""
          />
          <label className="flex items-center gap-2 text-[10px]">
            <span className="w-28 shrink-0 text-[color:var(--muted-foreground)]">Skirt edge</span>
            <select
              className="ws-input flex-1 text-[11px]"
              value={mod.skirtingSpec?.edgeProfile ?? ''}
              onChange={(e) =>
                set({
                  skirtingSpec: {
                    ...mod.skirtingSpec,
                    edgeProfile: (e.target.value || undefined) as NonNullable<Module['skirtingSpec']>['edgeProfile'],
                  },
                })
              }
            >
              <option value="">—</option>
              <option value="square">square</option>
              <option value="eased">eased</option>
              <option value="bullnose">bullnose</option>
              <option value="mitred">mitred</option>
              <option value="ogee">ogee</option>
            </select>
          </label>
        </>
      ) : null}

      </>}
      {(!section || section === 'geometry') && <>
      {mod.type === 'massing' ? (
        <>
          <SectionHeader title="Massing (3D)" />
          {customBodyStockVeneer(mod) === 'oak' && <label className="grid gap-1">
            <span className="text-xs">Natural oak grain</span>
            <select className="ws-input w-full" value={mod.massingOakGrainDirection ?? 'auto'}
              onChange={event => {
                const direction = event.target.value;
                set({ massingOakGrainDirection: direction === 'horizontal' || direction === 'vertical'
                  ? direction : undefined });
              }}>
              <option value="auto">Automatic</option>
              <option value="horizontal">Horizontal</option>
              <option value="vertical">Vertical</option>
            </select>
          </label>}
          {massingEdgeRadiusLimit(mod) >= 0.1 && (
            <NumberField label="Edge radius" min={0} max={massingEdgeRadiusLimit(mod)} step={0.1} precision={1}
              value={Math.min(mod.massingEdgeRadiusMm ?? 0, massingEdgeRadiusLimit(mod))}
              onChange={radius => set({ massingEdgeRadiusMm: radius || undefined })} />
          )}
          {!mod.massingProfile && !mod.importMeshGeometry && mod.width >= 100 && mod.depth >= 12 && (
            <button
              type="button"
              className="rounded border border-[color:var(--border)] px-2 py-0.5 text-xs"
              onClick={() => set({ massingProfile: groovedMassingProfile(mod.width, mod.depth) })}
            >
              Groove front face
            </button>
          )}
          {supportsMassingFinishRepeat(mod) && <fieldset className="space-y-2">
            <legend className="text-xs font-medium">Finish sample</legend>
            <label className="flex items-center gap-2 text-xs">
              Finish tint
              <input type="color" value={mod.massingFinishTint ?? '#ffffff'}
                onChange={event => set({ massingFinishTint: event.target.value === '#ffffff' ? undefined : event.target.value })} />
            </label>
            {finishWorktops.length > 0 && <label className="grid gap-1">
              <span className="text-xs">Align finish sample with worktop</span>
              <select className="ws-input w-full" value={linkedFinishWorktop?.id ?? ''}
                onChange={event => set({ massingFinishWorktopId: event.target.value || undefined })}>
                <option value="">Independent sample</option>
                {finishWorktops.map((top, index) =>
                  <option key={top.id} value={top.id}>Worktop {index + 1} · {top.material}</option>)}
              </select>
            </label>}
            {!linkedFinishWorktop && <>
              <NumberField label="Sample width" min={50} max={10000}
                value={mod.massingFinishRepeat?.widthMm ?? 1000}
                onChange={widthMm => set({ massingFinishRepeat: { widthMm, heightMm: mod.massingFinishRepeat?.heightMm ?? 1000 } })} />
              <NumberField label="Sample height" min={50} max={10000}
                value={mod.massingFinishRepeat?.heightMm ?? 1000}
                onChange={heightMm => set({ massingFinishRepeat: { widthMm: mod.massingFinishRepeat?.widthMm ?? 1000, heightMm } })} />
              {mod.massingFinishRepeat && <button type="button" className="ws-btn"
                onClick={() => set({ massingFinishRepeat: undefined })}>Use standard sample size</button>}
            </>}
          </fieldset>}
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={mod.massingRoughness !== undefined}
              onChange={(event) => set({ massingRoughness: event.target.checked ? 0.45 : undefined })} />
            Override surface roughness
          </label>
          {mod.massingRoughness !== undefined && (
            <NumberField label="Surface roughness" value={mod.massingRoughness}
              onChange={(massingRoughness) => set({ massingRoughness })}
              min={0} max={1} step={0.05} precision={2} unit="" />
          )}
          <NumberField
            label="Pitch"
            value={mod.massingPitchDeg ?? 0}
            onChange={(massingPitchDeg) => set({ massingPitchDeg })}
            min={-89}
            max={89}
            step={1}
            unit="°"
          />
          <NumberField
            label="Roll"
            value={mod.massingRollDeg ?? 0}
            onChange={(massingRollDeg) => set({ massingRollDeg })}
            min={-89}
            max={89}
            step={1}
            unit="°"
          />
          <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug mt-1 mb-1">
            Yaw is <span className="font-medium">Rotation</span> above. Euler order matches the 3D preview (XYZ).
          </p>
          <p className="text-[9px] uppercase tracking-wider text-[color:var(--muted-foreground)] mb-0.5">Push/pull handles</p>
          <div className="flex flex-wrap gap-1 mb-2">
            {MASSING_FACE_KEYS.map((key) => {
              const active = mod.massingFaceKeys === undefined || mod.massingFaceKeys.includes(key);
              return (
                <button
                  key={key}
                  type="button"
                  title={active ? `Hide ${key} handle` : `Show ${key} handle`}
                  onClick={() => {
                    const universe = [...MASSING_FACE_KEYS];
                    const cur = new Set(mod.massingFaceKeys ?? universe);
                    if (active) {
                      if (cur.size <= 1) return;
                      cur.delete(key);
                    } else {
                      cur.add(key);
                    }
                    const arr = [...cur] as NonNullable<Module['massingFaceKeys']>;
                    set({
                      massingFaceKeys: arr.length === universe.length ? undefined : arr,
                    });
                  }}
                  className={`rounded border px-1.5 py-0.5 text-[10px] capitalize ${
                    active
                      ? 'border-sky-500/60 bg-sky-500/15 text-[color:var(--foreground)]'
                      : 'border-[color:var(--border)] text-[color:var(--muted-foreground)] opacity-70'
                  }`}
                >
                  {key}
                </button>
              );
            })}
          </div>
        </>
      ) : null}

      </>}
      {(!section || section === 'fronts') && <>
      {cabinetPresentationPanels(fronts, style?.doorStyle).some(front =>
        cabinetFrontEdgeRadius(front, 2) !== undefined && !cabinetGlassParts(front, style)
        && !cabinetPresetRecess(front, style?.doorStyle)) && <>
        <NumberField label="Render front edge radius" min={1} max={8} value={mod.frontEdgeRadiusMm ?? 2}
          onChange={frontEdgeRadiusMm => set({ frontEdgeRadiusMm })} />
        {mod.frontEdgeRadiusMm !== undefined && <button type="button" className="ws-btn"
          onClick={() => set({ frontEdgeRadiusMm: undefined })}>Use standard edge radius</button>}
      </>}
      {hasNaturalOakFace &&
          <label className="grid gap-1">
            <span className="text-xs">Natural oak grain</span>
            <select aria-label="Natural oak grain" className="ws-input w-full" value={style?.oakGrainDirection ?? 'horizontal'}
              onChange={event => setModuleStyle(roomId, { ...style, moduleId, doorStyle: style?.doorStyle ?? 'slab',
                oakGrainDirection: event.target.value === 'vertical' ? 'vertical' : 'horizontal' })}>
              <option value="horizontal">Horizontal</option>
              <option value="vertical">Vertical</option>
            </select>
          </label>}
      {fronts.some(front => front.role === 'shutter' && !front.shutterFace) && <fieldset className="space-y-2">
        <legend className="text-xs font-medium">Front appearance</legend>
        <label className="grid gap-1">
          <span className="text-xs">Shutter presentation style</span>
          <select className="ws-input w-full" value={style?.doorStyle ?? 'slab'}
            onChange={event => setModuleStyle(roomId, {
              ...style, moduleId, doorStyle: event.target.value as DoorStyle,
            })}>
            <option value="slab">Slab</option>
            <option value="shaker">Shaker</option>
            <option value="raised">Raised panel</option>
            <option value="glass">Glass</option>
            <option value="open">Open</option>
          </select>
        </label>
        {style?.doorStyle === 'glass' && <>
          <NumberField label="Glass pane thickness" value={style.glassThicknessMm
            ?? fronts.map(front => cabinetGlassParts(front, style)).find(Boolean)?.glass.size[2] ?? 5} unit="mm"
            min={3} max={12} onChange={glassThicknessMm => setModuleStyle(roomId, { ...style, glassThicknessMm })} />
          <label className="grid gap-1">
            <span className="text-xs">Glass tint</span>
            <select aria-label="Glass tint" className="ws-input w-full" value={style.glassTint ?? 'clear'}
              onChange={event => {
                const tint = event.target.value;
                setModuleStyle(roomId, { ...style, glassTint: tint === 'smoke' || tint === 'bronze' ? tint : undefined });
              }}>
              <option value="clear">Clear</option>
              <option value="smoke">Smoke</option>
              <option value="bronze">Bronze</option>
            </select>
          </label>
          <label className="grid gap-1">
            <span className="text-xs">Glass texture</span>
            <select aria-label="Glass texture" className="ws-input w-full" value={style.glassTexture ?? 'smooth'}
              onChange={event => setModuleStyle(roomId, { ...style,
                glassTexture: event.target.value === 'reeded' ? 'reeded' : undefined })}>
              <option value="smooth">Smooth</option>
              <option value="reeded">Reeded</option>
            </select>
          </label>
          {style.glassTexture !== 'reeded' && fronts.some(front =>
            front.role === 'shutter' && !front.shutterFace && !front.shape && front.thicknessAxis[2]) &&
            <label className="grid gap-1">
              <span className="text-xs">Glass coating</span>
              <select aria-label="Glass coating" className="ws-input w-full" value={style.glassCoating ?? 'uncoated'}
                onChange={event => setModuleStyle(roomId, { ...style,
                  glassCoating: CabinetGlassCoatingSchema.safeParse(event.target.value).data })}>
                <option value="uncoated">Uncoated</option>
                <option value="reflective">Reflective</option>
                <option value="low-reflection">Low reflection</option>
                <option value="anti-reflective">Anti-reflective</option>
              </select>
            </label>}
          {style.glassTexture === 'reeded' && <>
            <NumberField label="Glass reed depth" value={style.glassReedDepthMm ?? DEFAULT_CABINET_GLASS_REED_DEPTH_MM}
              min={.25} max={1.5} step={.05} precision={2} unit="mm"
              onChange={glassReedDepthMm => setModuleStyle(roomId, {
                ...style, glassReedDepthMm: glassReedDepthMm === DEFAULT_CABINET_GLASS_REED_DEPTH_MM ? undefined : glassReedDepthMm,
              })} />
            <p className="text-xs text-[color:var(--muted-foreground)]">Reed depth is limited to 30% of the pane thickness.</p>
          </>}
          <NumberField label="Glass reflection roughness" value={style.glassRoughness ?? DEFAULT_CABINET_GLASS_ROUGHNESS}
            min={.005} max={.15} step={.005} scrubSensitivity={.001} precision={3} unit=""
            onChange={glassRoughness => setModuleStyle(roomId, {
              ...style, glassRoughness: glassRoughness === DEFAULT_CABINET_GLASS_ROUGHNESS ? undefined : glassRoughness,
            })} />
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={style.glassFrameWidthMm != null}
              onChange={event => setModuleStyle(roomId, { ...style, glassFrameWidthMm: event.target.checked ? 24 : undefined })} />
            Add glass frame
          </label>
          {style.glassFrameWidthMm != null && <>
            <label className="grid gap-1">
              <span className="text-xs">Glass frame finish</span>
              <select aria-label="Glass frame finish" className="ws-input w-full"
                value={style.glassFrameFinish ?? 'charcoal'}
                onChange={event => {
                  const value = event.target.value === 'charcoal' ? undefined : event.target.value;
                  const finish = ModuleStyleSchema.shape.glassFrameFinish.parse(value);
                  setModuleStyle(roomId, { ...style, glassFrameFinish: finish });
                }}>
                <option value="charcoal">Charcoal</option>
                <option value="powder-coated-black">Powder-coated black</option>
                <option value="satin-brass">Satin brass</option>
                <option value="satin-bronze">Satin bronze</option>
                <option value="commercial-bronze">Natural bronze (C22000)</option>
              </select>
            </label>
            <NumberField label="Glass frame width" value={style.glassFrameWidthMm}
              min={12} max={60} onChange={glassFrameWidthMm => setModuleStyle(roomId, { ...style, glassFrameWidthMm })} />
            {fronts.some(front => cabinetGlassParts(front, style)?.frame.length === 0) &&
              <p className="text-xs">Some glass fronts cannot fit a frame at this width.</p>}
          </>}
          <p className="text-xs text-[color:var(--muted-foreground)]">Glass appears in the 3D view and native renders. This setting controls presentation only.</p>
        </>}
      </fieldset>}
      <ComponentFittingPicker key={moduleId} module={mod} onChange={set} />
      </>}
      {(!section || section === 'construction') && <>
      <SectionHeader title="Storage" />
      {panels.some(isCabinetGlassShelf) && <label className="flex items-center gap-2 text-xs">
        <input type="checkbox" checked={mod.clearGlassShelves === true}
          onChange={e => set({ clearGlassShelves: e.target.checked ? true : undefined })} />
        Show standard shelves as clear glass
      </label>}
      <NumberField label="Shelves" value={mod.shelves} onChange={(shelves) => set({ shelves })} min={0} max={50} step={1} unit="" />
      <NumberField label="Drawers" value={mod.drawers} onChange={(drawers) => set({ drawers })} min={0} max={50} step={1} unit="" />
      </>}
      {(!section || section === 'fronts') && <>
      {mod.type !== 'custom' && fronts.filter(front => front.role === 'drawer-front').length > 1 && <>
        <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" checked={mod.drawerFrontGapMm != null}
            onChange={e => set({ drawerFrontGapMm: e.target.checked ? 3 : undefined })} />
          Set clear gap between drawer fronts
        </label>
        {mod.drawerFrontGapMm != null && <NumberField label="Drawer front gap" value={mod.drawerFrontGapMm}
          min={0} max={20} step={0.5} precision={2} onChange={drawerFrontGapMm => set({ drawerFrontGapMm })} />}
      </>}

      {mod.type !== 'massing' && mod.type !== 'open' ? (
        <>
          <SectionHeader title="Door + handle (per side)" />
          <p className="text-[10px] text-[color:var(--muted-foreground)] mt-1 mb-1">
            Overrides the module default for that face. Empty = use module / K&amp;W style.
          </p>
          <div className="space-y-1.5 mb-2">
            {MODULE_SIDES4.map((side) => (
              <div key={side} className="grid gap-1">
                <label className="min-w-0">
                  <span className="text-[9px] text-[color:var(--muted-foreground)] capitalize">{side} door</span>
                  <select
                    className="ws-input w-full h-7 text-[10px]"
                    value={style?.doorStyleBySide?.[side] ?? ''}
                    onChange={(e) => {
                      const v = e.target.value as DoorStyle | '';
                      const next: ModuleStyle = {
                        ...(style ?? { moduleId, doorStyle: 'slab' }),
                        doorStyleBySide: { ...(style?.doorStyleBySide ?? {}) },
                      };
                      if (!v) {
                        if (next.doorStyleBySide) delete (next.doorStyleBySide as Record<string, unknown>)[side];
                        if (next.doorStyleBySide && Object.keys(next.doorStyleBySide).length === 0)
                          delete next.doorStyleBySide;
                      } else {
                        next.doorStyleBySide = { ...next.doorStyleBySide, [side]: v };
                      }
                      setModuleStyle(roomId, next);
                    }}
                  >
                    <option value="">—</option>
                    {DOOR_STYLES.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="min-w-0">
                  <span className="text-[9px] text-[color:var(--muted-foreground)] capitalize">{side} handle SKU</span>
                  <input
                    type="text"
                    className="ws-input w-full h-7 text-[10px] font-mono"
                    value={style?.handleSkuBySide?.[side] ?? ''}
                    onChange={(e) => {
                      const v = e.target.value.trim();
                      const next: ModuleStyle = {
                        ...(style ?? { moduleId, doorStyle: 'slab' }),
                        handleSkuBySide: { ...(style?.handleSkuBySide ?? {}) },
                      };
                      if (!v) {
                        if (next.handleSkuBySide) delete (next.handleSkuBySide as Record<string, unknown>)[side];
                        if (next.handleSkuBySide && Object.keys(next.handleSkuBySide).length === 0)
                          delete next.handleSkuBySide;
                      } else {
                        next.handleSkuBySide = { ...next.handleSkuBySide, [side]: v };
                      }
                      setModuleStyle(roomId, next);
                    }}
                    placeholder="cat id"
                  />
                </label>
              </div>
            ))}
          </div>
          {!slide && fronts.length === 2 && fronts.every(p => p.role === 'shutter') ? (
            <div
              className="rounded border border-[color:var(--border)] p-2 space-y-2 mb-2"
              onMouseLeave={() => {
                const h = useWorkspaceStore.getState().modulePartHover;
                if (h?.part === 'doorLeaf' && h.moduleId === moduleId && h.roomId === roomId) {
                  useWorkspaceStore.getState().setModulePartHover(null);
                }
              }}
            >
              <p className="text-[10px] font-medium text-[color:var(--foreground)]">Double door (front)</p>
              <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug mt-1">
                Hinge edge per leaf (matches 3D swing). Hover or pick a leaf in Preview3D to highlight its row.
              </p>
              {[0, 1].map((idx) => {
                const raw = style?.leaves?.[idx]?.hingeSide ?? 'auto';
                const displayHinge: 'left' | 'right' =
                  raw === 'left' || raw === 'right' ? raw : idx === 0 ? 'left' : 'right';
                return (
                  <div
                    key={idx}
                    ref={(el) => {
                      if (el) doorLeafRowRefs.current.set(idx, el);
                      else doorLeafRowRefs.current.delete(idx);
                    }}
                    onMouseEnter={() =>
                      useWorkspaceStore.getState().setModulePartHover({
                        roomId,
                        moduleId,
                        part: 'doorLeaf',
                        leafIndex: idx,
                      })
                    }
                    className={`rounded border px-2 py-1.5 text-[10px] ${
                      focusedDoorLeafOk === idx
                        ? 'border-sky-500/80 bg-sky-500/10 ring-1 ring-sky-500/40'
                        : pulseLeaf === idx
                          ? 'ring-2 ring-sky-400/55 animate-pulse'
                          : 'border-[color:var(--border)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-medium">{idx === 0 ? 'Leaf L' : 'Leaf R'}</span>
                      <span className="text-[9px] text-[color:var(--muted-foreground)] tabular-nums">#{idx + 1}</span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {(['left', 'right'] as const).map((hinge) => (
                        <button
                          key={hinge}
                          type="button"
                          className={`rounded border px-2 py-0.5 text-[9px] font-medium ${
                            displayHinge === hinge
                              ? 'border-sky-500/70 bg-sky-500/15 text-[color:var(--foreground)]'
                              : 'border-[color:var(--border)] text-[color:var(--muted-foreground)]'
                          }`}
                          onClick={() => {
                            const cur = style?.leaves ?? [];
                            const nextLeaves = [...cur];
                            while (nextLeaves.length < 2) nextLeaves.push({ hingeSide: 'auto' });
                            nextLeaves[idx] = { ...nextLeaves[idx], hingeSide: hinge };
                            setModuleStyle(roomId, {
                              ...(style ?? { moduleId, doorStyle: 'slab' }),
                              leaves: nextLeaves,
                            });
                          }}
                        >
                          Hinge {hinge === 'left' ? 'L' : 'R'}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}

          {!slide && <><SectionHeader title="Shutter system" />
          <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug mt-1 mb-1">
            Hinged vs sliding hardware SKU per leaf. Feeds hardware schedule + track/profile cutlist rows.
          </p>
          <label className="block mb-2">
            <span className="text-[9px] text-[color:var(--muted-foreground)]">System SKU · {fronts[systemLeafIndex]?.name ?? 'Shutter'}</span>
            <select
              data-testid="shutter-system-sku"
              className="ws-input w-full h-7 text-[10px]"
              disabled={systemLeafIndex >= 8}
              value={style?.leaves?.[systemLeafIndex]?.shutterSystemSku ?? ''}
              onChange={(e) => {
                const v = e.target.value.trim();
                const cur = style?.leaves ?? [];
                const nextLeaves = [...cur];
                while (nextLeaves.length <= systemLeafIndex) nextLeaves.push({ hingeSide: 'auto' });
                nextLeaves[systemLeafIndex] = { ...nextLeaves[systemLeafIndex], shutterSystemSku: v || undefined };
                setModuleStyle(roomId, {
                  ...(style ?? { moduleId, doorStyle: 'slab' }),
                  leaves: nextLeaves,
                });
              }}
            >
              <option value="">None</option>
              {SHUTTER_SYSTEM_SKUS.map((s) => (
                <option key={s.sku} value={s.sku}>
                  {s.label}
                </option>
              ))}
            </select>
          </label></>}
        </>
      ) : null}

      <SectionHeader title="Shutter face" />

        {slide && <div className="mb-2 space-y-1">
          <p className="text-[11px] font-medium">{slide.trackCount}-track sliding wardrobe</p>
          <label className="block text-[10px]">Sliding door count
            <select className="ws-input w-full" value={slide.doorCount} onChange={e =>
              set({ slidingFront: { ...mod.slidingFront, doorCount: Number(e.target.value) } })}>
              {[2, 3, 4, 5, 6].filter(n => n >= slide.trackCount).map(n => <option key={n}>{n}</option>)}
            </select>
          </label>
          <NumberField label="Sliding overlap" min={0} max={Math.min(100, slide.opening / (slide.doorCount + 1))}
            value={slide.overlapMm} onChange={overlapMm => set({ slidingFront: { ...mod.slidingFront, overlapMm } })} />
          <NumberField label="Clearance between tracks" min={0} max={30} value={slide.trackClearanceMm}
            onChange={trackClearanceMm => set({ slidingFront: { ...mod.slidingFront, trackClearanceMm } })} />
          <TextField label="Sliding system SKU" value={mod.slidingFront?.systemSku ?? ''}
            onChange={value => set({ slidingFront: { ...mod.slidingFront, systemSku: value.trim() ? value : undefined } })} />
          {travel && focusedFrontKey && <NumberField label="Preview door travel" min={travel.min} max={travel.max}
            value={slidePreview?.frontKey === focusedFrontKey ? slidePreview.offsetMm : 0}
            onChange={offsetMm => useWorkspaceStore.getState().setSlidingPreview({ roomId, moduleId, frontKey: focusedFrontKey, offsetMm })} />}
        </div>}
      {mod.type !== 'custom' && fronts.some(p => p.role === 'shutter') && <>
        <NumberField label="Perimeter reveal" min={0} max={20} step={0.5} precision={2}
          value={style?.revealMm ?? SHUTTER_GAP_MM}
          onChange={revealMm => setModuleStyle(roomId, { ...(style ?? { moduleId, doorStyle: 'slab' }), revealMm })} />
          {!slide && (fronts.filter(p => p.role === 'shutter').length === 2 || isBlindCorner(mod)) &&
          <NumberField label="Centre shutter gap" min={0} max={20} step={0.5} precision={2}
            value={style?.shutterGapMm ?? style?.revealMm ?? SHUTTER_GAP_MM}
            onChange={shutterGapMm => setModuleStyle(roomId, { ...(style ?? { moduleId, doorStyle: 'slab' }), shutterGapMm })} />}
      </>}
      <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug mt-1 mb-1">
        Tiling + grooves on shutter / door fronts. Survives width change; cutlist + PGMX carry routes.
      </p>
      {sketchHost && !mod.importMeshGeometry && !(mod.type === 'custom' && !mod.customPanelsRaw?.length) &&
        <ShutterInlaySketch key={`${mod.id}:${sketchHost.width}:${sketchHost.length}`}
          width={sketchHost.width} height={sketchHost.length} face={mod.shutterFace}
          onAdd={poly => {
            const faces = [mod.shutterFace, ...(mod.customPanelsRaw ?? []).map(p => p.shutterFace)];
            if (faces.some(face => (face?.regions.length ?? 0) >= 64)) {
              toast.error('A shutter face can contain up to 64 regions.'); return false;
            }
            const ids = new Set(faces.flatMap(face => face?.regions.map(r => r.id) ?? []));
            let i = 1;
            while (ids.has(`inlay-${i}`)) i++;
            const region = { id: `inlay-${i}`, kind: 'inlay' as const, poly, cutSeparately: false };
            const append = (face = mod.shutterFace) => ({ ...face, regions: [...(face?.regions ?? []), region] });
            const raw = mod.customPanelsRaw?.map(p => isShutterFaceRole(p.type, p.name)
              ? { ...p, shutterFace: append(p.shutterFace) } : p);
            set({ shutterFace: append(), ...(raw && { customPanelsRaw: raw }) });
            return true;
          }} />}
      <div className="flex flex-wrap gap-1 mb-2">
        <button
          type="button"
          className="rounded border border-[color:var(--border)] px-2 py-0.5 text-[10px]"
          onClick={() => {
            const face = classicalShakerFace(6);
            const nextRaw = mod.customPanelsRaw?.map((p) =>
              p.type === 'shutter' || p.type === 'facia' ? { ...p, shutterFace: face } : p
            );
            set({ shutterFace: face, ...(nextRaw ? { customPanelsRaw: nextRaw } : {}) });
            toast.success('Applied 4-panel shaker + 2 grooves');
          }}
        >
          4-panel shaker
        </button>
        {canAddVerticalGrooves && (
          <button
            type="button"
            className="rounded border border-[color:var(--border)] px-2 py-0.5 text-[10px]"
            onClick={() => set({ shutterFace: verticalGrooveFace(Math.min(...slabShutters.map(panel => panel.width))) })}
          >
            Vertical grooves
          </button>
        )}
        {(['h-split', 'v-split'] as const).map(kind => (
          <button key={kind} type="button"
            className="rounded border border-[color:var(--border)] px-2 py-0.5 text-[10px]"
            onClick={() => {
              const face = mergeShutterSplit(mod.shutterFace, kind, 0.5);
              const nextRaw = mod.customPanelsRaw?.map(p => p.type === 'shutter' || p.type === 'facia'
                ? { ...p, shutterFace: mergeShutterSplit(p.shutterFace ?? mod.shutterFace, kind, 0.5) } : p);
              set({ shutterFace: face, ...(nextRaw ? { customPanelsRaw: nextRaw } : {}) });
            }}>
            {kind === 'h-split' ? 'H split' : 'V split'}
          </button>
        ))}
        {mod.shutterFace ? (
          <button
            type="button"
            className="rounded border border-[color:var(--border)] px-2 py-0.5 text-[10px] text-[color:var(--muted-foreground)]"
            onClick={() => {
              const nextRaw = mod.customPanelsRaw?.map((p) => {
                const { shutterFace: _drop, ...rest } = p;
                return rest;
              });
              set({ shutterFace: undefined, ...(nextRaw ? { customPanelsRaw: nextRaw } : {}) });
            }}
          >
            Clear
          </button>
        ) : null}
      </div>
      {mod.shutterFace ? (
        <>
          <p className="text-[10px] text-[color:var(--muted-foreground)] mb-2">
            {mod.shutterFace.regions.filter((r) => r.kind === 'panel').length} panels ·{' '}
            {mod.shutterFace.regions.filter((r) => r.kind === 'groove').length} grooves
          </p>
          {mod.shutterFace.regions.some(r => r.kind === 'groove') && <>
            <NumberField label="Groove width" min={0.5} max={40} step={0.5}
              value={mod.shutterFace.grooveWidthMm ?? 6} onChange={grooveWidthMm =>
                editShutterFace(face => ({ ...face, grooveWidthMm }))} />
            {mod.shutterFace.regions.filter(r => r.kind === 'groove').map(g => (
              <NumberField key={g.id} label={`Depth ${g.id}`} min={0} max={Math.max(0, Math.min(80, ...fronts.map(p => p.thick - 0.1)))} step={0.1}
                value={g.depthMm ?? Math.min(6, mod.shutterFace!.grooveWidthMm ?? 6)}
                onChange={depthMm => editShutterFace(face => ({ ...face,
                  regions: face.regions.map(r => r.kind === 'groove' && r.id === g.id ? { ...r, depthMm } : r) }))} />
            ))}
          </>}
          {mod.shutterFace.regions
            .filter((r) => r.kind !== 'groove')
            .map((r) => (
              <div key={r.id} className="space-y-1">
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={r.cutSeparately !== false}
                  onChange={e => {
                    const cutSeparately = e.currentTarget.checked;
                    editShutterFace(face => ({ ...face, regions: face.regions.map(region =>
                      region.id === r.id ? { ...region, cutSeparately } : region) }));
                  }} />
                Cut separate part {r.id}
              </label>
              {r.cutSeparately !== false && <>
                <TextField label={`Stock material ${r.id}`} value={r.stockMaterial ?? ''}
                  placeholder={(r.cutSeparately === undefined ? r.finishId : undefined) || mod.material}
                  onChange={value => editShutterFace(face => ({ ...face, regions: face.regions.map(region =>
                    region.id === r.id ? { ...region, stockMaterial: value.trim() ? value.slice(0, 120) : undefined } : region) }))} />
                <NumberField label={`Part thickness ${r.id}`} unit="mm"
                min={0.1} max={80} value={r.depthMm ?? Math.min(6, mod.shutterFace!.grooveWidthMm ?? 6)}
                onChange={depthMm => editShutterFace(face => ({ ...face, regions: face.regions.map(region =>
                  region.id === r.id ? { ...region, depthMm } : region) }))} />
              </>}
              <TextField
                label={`Finish ${r.id}`}
                testId={`shutter-region-finish-${r.id}`}
                value={r.finishId ?? ''}
                placeholder={mod.material}
                onChange={finishId => editShutterFace(face => ({ ...face, regions: face.regions.map(region =>
                  region.id === r.id ? { ...region, finishId: finishId.slice(0, 120) || undefined } : region) }))}
                onBlur={() => editShutterFace(face => setShutterRegionFinish(face, r.id, r.finishId ?? ''))}
              />
              {r.kind === 'inlay' && <button type="button" className="ws-button"
                onClick={() => editShutterFace(face => ({ ...face, regions: face.regions.filter(region => region.id !== r.id) }))}>
                Remove {r.id}
              </button>}
              </div>
            ))}
        </>
      ) : null}

      </>}
      {(!section || section === 'construction') && <>
      {moduleSkuParameters && moduleSkuParameters.length > 0 ? (
        <>
          <SectionHeader title="SKU parameters" />
          <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug mt-1 mb-1">
            Values live on this instance. Cutlist re-resolves from the parametric panel graph as you slide.
          </p>
          {moduleSkuParameters.map((p) => (
            <NumberField
              key={p.name}
              label={`${p.name}${p.unit ? ` (${p.unit})` : ''}`}
              value={mod.customParameterValues?.[p.name] ?? p.default}
              onChange={(v) =>
                set({
                  customParameterValues: {
                    ...(mod.customParameterValues ?? {}),
                    [p.name]: Math.min(p.max, Math.max(p.min, v)),
                  },
                })
              }
              min={p.min}
              max={p.max}
              step={p.max - p.min > 200 ? 10 : 1}
            />
          ))}
        </>
      ) : null}


      {supportsWorktop(mod) && <details className="mb-2 text-xs">
        <summary>Appliance cutout template</summary>
        <form key={JSON.stringify([mod.id, mod.worktopCutout])} className="mt-2 grid gap-2" onSubmit={event => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const reference = String(data.get('reference')).trim();
          const optionalMm = (key: string) => data.get(key) ? Number(data.get(key)) : undefined;
          if (reference) set({ worktopCutout: { reference, width: Number(data.get('width')), depth: Number(data.get('depth')),
            leftMm: optionalMm('left'), backMm: optionalMm('back'), radiusMm: optionalMm('radius') } });
        }}>
          <p>Enter the template cut size. Measure offsets from the cabinet edges to the opening. A blank offset centres that axis.</p>
          <label>Template reference<input name="reference" required maxLength={120} className="ws-input w-full" defaultValue={mod.worktopCutout?.reference} /></label>
          <label>Cutout width (mm)<input name="width" type="number" min="0.001" step="any" required className="ws-input w-full" defaultValue={mod.worktopCutout?.width} /></label>
          <label>Cutout depth (mm)<input name="depth" type="number" min="0.001" step="any" required className="ws-input w-full" defaultValue={mod.worktopCutout?.depth} /></label>
          <label>From cabinet left (mm)<input name="left" type="number" min="0.001" step="any" placeholder="Centred" className="ws-input w-full" defaultValue={mod.worktopCutout?.leftMm} /></label>
          <label>From cabinet back (mm)<input name="back" type="number" min="0.001" step="any" placeholder="Centred" className="ws-input w-full" defaultValue={mod.worktopCutout?.backMm} /></label>
          <label>Cutout corner radius (mm)<input name="radius" type="number" min="0" step="any" placeholder="0" className="ws-input w-full" defaultValue={mod.worktopCutout?.radiusMm} /></label>
          <button type="submit" className="ws-button">Apply cutout template</button>
          {mod.worktopCutout && <button type="button" className="underline" onClick={() => set({ worktopCutout: undefined })}>Remove template</button>}
        </form>
      </details>}
      <DrawingNoteField key={roomId + '/' + moduleId} value={mod.installationDetail ?? ''} onChange={value => set({ installationDetail: value || undefined })} />
      <TextField label="Mechanism" testId="module-mechanism" value={mod.mechanismNote ?? ''}
        onChange={value => set({ mechanismNote: value || undefined })} />
      <label className="block text-xs">
        Site or supplier reference image
        <input type="file" accept="image/jpeg,image/png" className="mt-1 block w-full text-xs"
          onChange={async event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (!file) return;
            try {
              const jpeg = await installationJpeg(file);
              set({ installationImage: { jpeg, caption: file.name.replace(/\.[^.]+$/, '').slice(0, 140) } });
            } catch (error) {
              toast.error(error instanceof Error ? error.message : 'Could not read the image.');
            }
          }} />
      </label>
      {mod.installationImage && <>
        <TextField label="Reference caption" value={mod.installationImage.caption}
          onChange={caption => set({ installationImage: { ...mod.installationImage!, caption: caption.slice(0, 140) } })} />
        <button type="button" className="text-xs underline" data-testid="remove-reference-image" onClick={() => set({ installationImage: undefined, installationImageRemoved: true })}>Remove reference image</button>
      </>}
      {wardrobeFamily || wardrobeRows.length > 0 ? (
      <>
      <SectionHeader title={wardrobeFamily ? 'Wardrobe inserts (BOQ)' : 'Cabinet inserts (BOQ)'} />
      {wardrobeRows.length === 0 ? (
        <p className="text-[10px] text-[color:var(--muted-foreground)] italic py-1">No inserts yet.</p>
      ) : (
        <ul className="space-y-1 mb-2 max-h-40 overflow-y-auto">
          {wardrobeRows.map((w) => (
            <li
              key={w.id}
              ref={(el) => {
                if (el) wardrobeRowRefs.current.set(w.id, el);
                else wardrobeRowRefs.current.delete(w.id);
              }}
              className={`rounded border px-1.5 py-1 text-[10px] space-y-1 ${
                pickedWardrobeId === w.id
                  ? 'border-sky-500/80 bg-sky-500/10 ring-1 ring-sky-500/40'
                  : 'border-[color:var(--border)]'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <button type="button" className="font-medium capitalize truncate"
                  aria-label={'Select ' + w.kind.replace(/-/g, ' ')}
                  aria-pressed={pickedWardrobeId === w.id}
                  onClick={() => useWorkspaceStore.getState().select({ kind: 'wardrobe-internal', id: w.id, parentId: roomId })}>
                  {w.kind.replace(/-/g, ' ')}
                </button>
                <button
                  type="button"
                  className="shrink-0 text-red-600 hover:underline"
                  onClick={() => removeWardrobeInternal(roomId, w.id)}
                >
                  Remove
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1">
                <label className="col-span-2">
                  <span className="text-[9px] text-[color:var(--muted-foreground)]">Kind</span>
                  <select
                    data-testid="wardrobe-kind"
                    className="ws-input w-full h-6 text-[10px]"
                    value={w.kind}
                    onChange={(e) =>
                      updateWardrobeInternal(roomId, w.id, { kind: e.target.value as WardrobeInternal['kind'] })
                    }
                  >
                    {WARDROBE_KINDS.map((k) => (
                      <option key={k} value={k}>
                        {k.replace(/-/g, ' ')}
                      </option>
                    ))}
                  </select>
                </label>
                {w.kind !== 'vertical-divider' && <NumberField label="W mm" value={w.width}
                  onChange={width => updateWardrobeInternal(roomId, w.id, { width })} min={1} max={4000} step={1} />}
                {w.kind !== 'shelf' && w.kind !== 'horizontal-partition' && <NumberField label="H mm" value={w.height}
                  onChange={height => updateWardrobeInternal(roomId, w.id, { height })} min={1} max={4000} step={1} />}
                {(() => {
                  const board = wardrobeBoard(mod, w, style);
                  if (!board) return null;
                  return <>
                    <NumberField label="Board depth" value={w.boardDepthMm ?? board.cutLength}
                      onChange={boardDepthMm => updateWardrobeInternal(roomId, w.id, { boardDepthMm })} min={1} max={mod.depth} step={1} />
                    <NumberField label="Board thickness" value={w.boardThicknessMm ?? 18}
                      onChange={boardThicknessMm => updateWardrobeInternal(roomId, w.id, { boardThicknessMm })} min={1} max={100} step={1} />
                    <span className="col-span-2" data-testid="wardrobe-board-cut">Cut {board.cutWidth} × {board.cutLength} × {board.thick} mm</span>
                  </>;
                })()}
                <label className="col-span-2">
                  <span className="text-[9px] text-[color:var(--muted-foreground)]">Anchor face</span>
                  <select
                    className="ws-input w-full h-6 text-[10px]"
                    value={w.anchor ?? 'shutter'}
                    onChange={(e) =>
                      updateWardrobeInternal(roomId, w.id, {
                        anchor: e.target.value as WardrobeInternal['anchor'],
                      })
                    }
                  >
                    {(['shutter', 'back', 'left', 'right', 'top', 'bottom'] as const).map((a) => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                </label>
                <NumberField
                  label="U mm"
                  value={w.u ?? 0}
                  onChange={(u) => updateWardrobeInternal(roomId, w.id, { u: snapWardrobeOffsetMm(u) })}
                  min={0}
                  max={4000}
                  step={32}
                />
                <NumberField
                  label="V mm"
                  value={w.v ?? 0}
                  onChange={(v) => updateWardrobeInternal(roomId, w.id, { v: snapWardrobeOffsetMm(v) })}
                  min={0}
                  max={4000}
                  step={32}
                />
                {(w.kind === 'tinted-glass' || w.kind === 'sliding-mirror') && (
                  <label className="col-span-2">
                    <span className="text-[9px] text-[color:var(--muted-foreground)]">Tint</span>
                    <input
                      type="color"
                      className="ws-input w-full h-6 p-0"
                      value={w.tint ?? '#446688'}
                      onChange={(e) => updateWardrobeInternal(roomId, w.id, { tint: e.target.value })}
                    />
                  </label>
                )}
                <div className="col-span-2">
                  <TextField
                    label="Hardware SKU"
                    value={w.hardwareSku ?? ''}
                    onChange={(hardwareSku) =>
                      updateWardrobeInternal(roomId, w.id, { hardwareSku: hardwareSku || undefined })
                    }
                  />
                </div>
                {(w.kind === 'hanger-rod' || w.kind === 'clothing-rail') && (
                  <>
                    <NumberField
                      label="Rod height (mm)"
                      value={w.rodHeightFromBottomMm ?? Math.round(mod.height * 0.55)}
                      onChange={(rodHeightFromBottomMm) =>
                        updateWardrobeInternal(roomId, w.id, { rodHeightFromBottomMm })
                      }
                      min={100}
                      max={4000}
                      step={10}
                    />
                    <NumberField
                      label="Rod Ø (mm)"
                      value={w.rodDiameterMm ?? (w.kind === 'hanger-rod' ? 25 : 20)}
                      onChange={(rodDiameterMm) => updateWardrobeInternal(roomId, w.id, { rodDiameterMm })}
                      min={10}
                      max={60}
                      step={1}
                    />
                    <label className="flex flex-col gap-1 text-xs">
                      Rail finish
                      <select
                        className="ws-input"
                        data-testid={`rail-finish-${w.id}`}
                        value={w.railFinish ?? ''}
                        onChange={event => updateWardrobeInternal(roomId, w.id, {
                          railFinish: (event.target.value || undefined) as WardrobeInternal['railFinish'],
                        })}
                      >
                        <option value="">Standard satin</option>
                        <option value="satin-brass">Satin brass</option>
                        <option value="matte-black">Matte black</option>
                      </select>
                    </label>
                  </>
                )}
                {(w.kind === 'vertical-divider' || w.kind === 'horizontal-partition' || w.kind === 'shelf') && (
                  <div className="col-span-2">
                    <TextField
                      label="Insert material"
                      value={w.insertMaterial ?? ''}
                      onChange={(insertMaterial) =>
                        updateWardrobeInternal(roomId, w.id, { insertMaterial: insertMaterial || undefined })
                      }
                    />
                    {supportsClearWardrobeShelf(w.kind) && <label className="flex items-center gap-2 text-xs">
                      <input type="checkbox" data-testid={`clear-wardrobe-shelf-${w.id}`} checked={w.clearGlassShelf === true}
                        onChange={event => updateWardrobeInternal(roomId, w.id, { clearGlassShelf: event.target.checked || undefined })} />
                      Show this shelf as clear glass
                    </label>}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {wardrobeFamily ? (
      <button
        type="button"
        data-testid="add-wardrobe-insert"
        className="w-full rounded-md border border-[color:var(--border)] px-2 py-1 text-[10px] font-medium hover:bg-[color:var(--muted)] mb-2"
        onClick={() => {
          const row: WardrobeInternal = {
            id: newId('wint'),
            moduleId,
            kind: 'mirror',
            anchor: 'shutter',
            u: 0,
            v: 0,
            width: Math.min(500, mod.width - 40),
            height: Math.min(1800, mod.height - 80),
          };
          addWardrobeInternal(roomId, row);
        }}
      >
        + Add wardrobe insert
      </button>
      ) : null}
      </>
      ) : null}

      </>}
      {(!section || section === 'fronts') && <>
      <SectionHeader title="Linked catalog (quote)" />
      <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug mt-1 mb-1">
        Use <span className="font-medium">Link</span> on a catalog card. Totals use channel / region / price field from the workspace bar when you run a quote.
      </p>
      {!(mod.catalogAccessoryRefs?.length ?? 0) ? (
        <p className="text-[10px] text-[color:var(--muted-foreground)] italic py-1">None linked.</p>
      ) : (
        <ul className="space-y-1 mb-2">
          {(mod.catalogAccessoryRefs ?? []).map((ref) => (
            <li
              key={ref.catalogItemId}
              className="flex items-center gap-1 rounded border border-[color:var(--border)] px-1.5 py-1 text-[10px]"
            >
              <div className="min-w-0 flex-1">
                <div className="font-medium text-[color:var(--foreground)] truncate">
                  {ref.hardwareSku ?? catalogNameById.get(ref.catalogItemId) ?? ref.catalogItemId}
                </div>
                {ref.hardwareVariant && <>
                  <span>{ref.hardwareVariant.name} · {ref.hardwareVariant.sizeLabel}</span>
                  {ref.hardwareVariant.sheets.map(sheet => <HardwareSheetButton key={sheet.url} sheet={sheet} />)}
                </>}
                <HingeDatumEditor refItem={ref} panels={panels} allRefs={mod.catalogAccessoryRefs ?? []}
                  onSave={hingeMounts => set({catalogAccessoryRefs:(mod.catalogAccessoryRefs ?? []).map(r => r.catalogItemId===ref.catalogItemId ? {...r,hingeMounts} : r)})} />
                <ManufacturerFitting sku={ref.hardwareSku} brand={ref.hardwareVariant?.brand} catalogItemId={ref.catalogItemId} />
                <div className="tabular-nums text-[color:var(--muted-foreground)]">
                  <label className="sr-only" htmlFor={`acc-qty-${ref.catalogItemId}`}>
                    Quantity
                  </label>
                  <span className="mr-1">×</span>
                  <input
                    id={`acc-qty-${ref.catalogItemId}`}
                    type="number"
                    min={1}
                    max={999}
                    value={ref.qty ?? 1}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      const qty = Number.isFinite(v) ? Math.min(999, Math.max(1, Math.floor(v))) : 1;
                      set({
                        catalogAccessoryRefs: (mod.catalogAccessoryRefs ?? []).map((r) =>
                          r.catalogItemId === ref.catalogItemId ? { ...r, qty, hingeMounts: r.hingeMounts?.slice(0,qty) } : r
                        ),
                      });
                    }}
                    className="ws-input w-14 h-6 text-[10px] px-1 py-0 inline"
                  />
                </div>
              </div>
              <button
                type="button"
                title="Remove link"
                className="shrink-0 rounded p-0.5 text-red-600 hover:bg-red-500/10"
                onClick={() =>
                  set({
                    catalogAccessoryRefs: (mod.catalogAccessoryRefs ?? []).filter(
                      (r) => r.catalogItemId !== ref.catalogItemId
                    ),
                  })
                }
              >
                <XMarkIcon className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <SectionHeader title="Hardware" />
      {(() => {
        const currentPreset = findPullPreset(style?.pull);
        const onPick = (presetId: string) => {
          const preset = PULL_CATALOG.find((p) => p.id === presetId);
          if (!preset) return;
          const baseStyle: ModuleStyle = style ?? {
            moduleId,
            doorStyle: 'slab',
          };
          setModuleStyle(roomId, { ...baseStyle, pull: { ...preset.config } });
        };
        return (
          <>
            <label className="block text-xs">Handle
            <select
              value={currentPreset?.id ?? ''}
              onChange={(e) => onPick(e.target.value)}
              className="ws-input w-full text-[11px] mb-1"
            >
              <option value="">— pick handle —</option>
              {PULL_CATALOG.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select></label>
            <p className="text-[10px] text-[color:var(--muted-foreground)] leading-tight">
              {currentPreset?.description ?? 'Inherits the room default until overridden.'}
            </p>
            {style?.pull && (
              <NumberField
                label="Size"
                value={style.pull.size ?? 128}
                onChange={(size) =>
                  setModuleStyle(roomId, {
                    ...(style as ModuleStyle),
                    pull: { ...(style.pull ?? {}), size },
                  })
                }
                min={8}
                max={400}
                step={4}
              />
            )}
          </>
        );
      })()}
      </>}
    </div>
  );
}

type Face = 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom';

/**
 * Push/pull controls — six paired buttons that grow or shrink the module
 * along one face while keeping the opposite face anchored. Mirrors
 * SketchUp's push/pull semantics so designers can rough-in massing
 * without dropping into the dimension fields. Holding shift bumps the
 * step from 10mm to 50mm.
 */
function PushPullGrid({ mod, set }: { mod: Module; set: (patch: Partial<Module>) => void }) {
  const apply = (face: Face, dir: 1 | -1, evt: { shiftKey: boolean }) => {
    const step = (evt.shiftKey ? 50 : 10) * dir;
    const patch: Partial<Module> = {};
    switch (face) {
      case 'right':
        patch.width = Math.max(50, mod.width + step);
        break;
      case 'left':
        patch.width = Math.max(50, mod.width + step);
        patch.x = mod.x - step;
        break;
      case 'front':
        patch.depth = Math.max(50, mod.depth + step);
        break;
      case 'back':
        patch.depth = Math.max(50, mod.depth + step);
        patch.y = mod.y - step;
        break;
      case 'top':
        patch.height = Math.max(50, mod.height + step);
        break;
      case 'bottom':
        patch.height = Math.max(50, mod.height + step);
        break;
    }
    set(patch);
  };

  const Pair = ({ face, label }: { face: Face; label: string }) => (
    <div className="tray-control-row">
      <span className="min-w-0 text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)]">{label}</span>
      <div className="tray-control flex gap-1">
      <button
        type="button"
        onClick={(e) => apply(face, -1, e)}
        className="flex-1 rounded-md border border-[color:var(--border)] px-1 py-0.5 text-[11px] hover:bg-[color:var(--muted)]"
        title={`Pull ${label.toLowerCase()} face inward`}
      >
        −
      </button>
      <button
        type="button"
        onClick={(e) => apply(face, 1, e)}
        className="flex-1 rounded-md border border-[color:var(--border)] px-1 py-0.5 text-[11px] hover:bg-[color:var(--muted)]"
        title={`Push ${label.toLowerCase()} face outward`}
      >
        +
      </button>
      </div>
    </div>
  );

  return (
    <div className="grid grid-cols-1 gap-1 mb-2">
      <Pair face="right" label="Right" />
      <Pair face="left" label="Left" />
      <Pair face="front" label="Front" />
      <Pair face="back" label="Back" />
      <Pair face="top" label="Top" />
      <Pair face="bottom" label="Bottom" />
    </div>
  );
}
