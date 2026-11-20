import { useEffect, useMemo, useRef, useState } from 'react';
import { useDesignStore } from '../../../stores/design.store';
import { useWorkspace, useWorkspaceStore, isCabinetFaceKey, type CabinetFaceKey } from '../../../stores/workspace.store';
import { NumberField, TextField, SectionHeader } from './Field';
import type { DoorStyle, Module, ModuleStyle, WardrobeInternal, ModuleType } from '@lamna/types';
import {
  classicalShakerFace,
  resolveCabinetStack,
  setShutterRegionFinish,
  shutterFaceFromSplits,
  SHUTTER_SYSTEM_SKUS,
  DEFAULT_BACK_OFFSET_MM,
  DEFAULT_BACK_THICK_MM,
  isSlidingWardrobe,
  lCornerExtents,
  maxBackOffsetMm,
  SHELF_FRONT_REVEAL_MM,
  SLIDING_SHELF_FRONT_REVEAL_MM,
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
  'led-strip',
];

export function ModuleInspector() {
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
  const jaaliHoleCount = mod && room ? moduleJaaliHoles(mod, room).length : 0;
  const updateModule = useDesignStore((s) => s.updateModule);
  const removeModule = useDesignStore((s) => s.removeModule);
  const selectModule = useDesignStore((s) => s.selectModule);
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
    () => (wardrobeInternals ?? []).filter((w) => w.moduleId === moduleId),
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

  const focusedFace =
    selection.kind === 'module-face' && selection.parentId === roomId && isCabinetFaceKey(selection.id)
      ? selection.id
      : null;
  const focusedDoorLeaf =
    selection.kind === 'module-door-leaf' && selection.parentId === roomId
      ? parseInt(selection.id, 10)
      : NaN;
  const focusedDoorLeafOk = Number.isFinite(focusedDoorLeaf) ? focusedDoorLeaf : null;

  const facePaneRefs = useRef<Map<CabinetFaceKey, HTMLDivElement | null>>(new Map());
  const doorLeafRowRefs = useRef<Map<number, HTMLDivElement | null>>(new Map());
  const [pulseFace, setPulseFace] = useState<CabinetFaceKey | null>(null);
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
    if (!focusedFace) return;
    const el = facePaneRefs.current.get(focusedFace);
    el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [focusedFace]);

  useEffect(() => {
    if (!focusedFace) return;
    setPulseFace(focusedFace);
    const t = window.setTimeout(() => setPulseFace(null), 1200);
    return () => clearTimeout(t);
  }, [focusedFace]);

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

  const frontLeafCount = useMemo(
    () => (mod ? style?.leaves?.length ?? ((mod.width ?? 0) * 0.001 > 0.8 ? 2 : 1) : 1),
    [mod, style?.leaves?.length]
  );
  const runModules = useMemo(
    () => (room && moduleId ? modulesOnSameWallRun(room, moduleId) : []),
    [room, moduleId]
  );
  const heightStack = useMemo(() => {
    if (!mod) return null;
    const cat = catalogQ.data?.find((c) => c.id === mod.catalogItemId)?.category;
    return resolveCabinetStack(mod, style, cat);
  }, [mod, style, catalogQ.data]);

  if (!roomId || !moduleId || !mod) {
    return <p className="p-4 text-xs text-[color:var(--muted-foreground)]">Module not found.</p>;
  }
  const set = (patch: Partial<Module>) => updateModule(roomId, moduleId, patch);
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
    /^(wh|ws|wwi|wcorn)-/i.test(catalogSlug);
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
      <header className="flex items-center justify-between gap-2 pb-2 border-b border-[color:var(--border)] mb-2">
        <div className="min-w-0 flex-1">
          <p className="text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)]">Module</p>
          <label className="mt-0.5 block">
            <span className="sr-only">Module type</span>
            <select
              className="ws-input w-full max-w-[11rem] text-xs font-semibold capitalize"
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
          onClick={() => {
            removeModule(roomId, moduleId);
            selectModule(null);
          }}
          className="rounded-md p-1.5 text-red-600 hover:bg-red-500/10"
          title="Delete module"
          aria-label="Delete module"
        >
          <TrashIcon className="size-4" />
        </button>
        </div>
      </header>

      {mod.placementWarnings && mod.placementWarnings.length > 0 ? (
        <div className="mb-2 flex flex-wrap gap-1">
          {mod.placementWarnings.includes('adjacent-swing-door') ? (
            <span className="inline-flex items-center rounded-full border border-amber-500/50 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-900 dark:text-amber-100">
              Adjacent swing doors — check ~450&nbsp;mm clearance
            </span>
          ) : null}
          {mod.placementWarnings.includes('outside-room') ? (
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
      <NumberField label="Width" value={mod.width} onChange={(width) => set({ width })} min={50} max={6000} step={10} />
      <NumberField label="Height" value={mod.height} onChange={(height) => set({ height })} min={50} max={6000} step={10} />
      {heightStack?.rule === 'base-excludes-skirt-and-top' ? (
        <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug -mt-1">
          Carcass only. Total {heightStack.carcassMm + heightStack.skirtingMm + heightStack.countertopMm} mm
          ({heightStack.carcassMm} + skirting {heightStack.skirtingMm} + counter {heightStack.countertopMm}),
          then {heightStack.floorTileMm} mm floor tile.
        </p>
      ) : null}
      {heightStack?.rule === 'floor-skirt' ? (
        <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug -mt-1">
          Carcass only. Total {heightStack.carcassMm + heightStack.skirtingMm} mm
          ({heightStack.carcassMm} + skirting {heightStack.skirtingMm}), no countertop,
          then {heightStack.floorTileMm} mm floor tile.
        </p>
      ) : null}
      {heightStack?.rule === 'includes-skirting' ? (
        <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug -mt-1">
          Includes skirting {heightStack.skirtingMm} mm. Side panels run to the floor
          ({heightStack.carcassMm} mm). Front and back skirting only.
          Floor tile lifts the unit {heightStack.floorTileMm} mm.
        </p>
      ) : null}
      {heightStack?.rule === 'on-tile' ? (
        <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug -mt-1">
          Panel height as entered, lifted {heightStack.floorTileMm} mm for floor tile.
        </p>
      ) : null}
      {heightStack?.rule === 'as-entered' && mod.type === 'wall' ? (
        <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug -mt-1">
          Height is the cabinet alone. No skirting, counter, or pelmet.
        </p>
      ) : null}
      <NumberField
        label="Depth"
        value={lPlan ? lPlan.spanY : mod.depth}
        onChange={(depth) => set({ depth })}
        min={50}
        max={2000}
        step={10}
      />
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
      {lPlan ? (
        <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug -mt-1">
          L footprint {lPlan.spanX} × {lPlan.spanY} mm. Each leg is {lPlan.leg} mm deep. The notch faces the room.
          Back board is {backThickNow} mm, set {backSetNow} mm in from the rear of the back leg.
        </p>
      ) : (
        <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug -mt-1">
          Back board is {backThickNow} mm, set {backSetNow} mm in from the rear. The shelf stops {frontGap} mm behind the front
          and on the inner face of that back ({shelfNow} mm in this {mod.depth} mm carcass).
        </p>
      )}
      <NumberField
        label="Order qty"
        value={mod.orderQuantity ?? 1}
        onChange={(orderQuantity) => set({ orderQuantity })}
        min={1}
        max={999}
        step={1}
        unit="×"
      />

      <SectionHeader title="Push / Pull face" />
      <PushPullGrid mod={mod} set={set} />
      <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug -mt-1">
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

      {mod.importMeshGeometry ? (
        <>
          <SectionHeader title="Imported mesh" />
          <label className="flex flex-col gap-1 text-[10px] mb-2">
            <span className="text-[color:var(--muted-foreground)]">
              Soften / smooth ({mod.importMeshSmoothAngleDeg ?? 30}°)
            </span>
            <input
              type="range"
              min={0}
              max={180}
              step={1}
              value={mod.importMeshSmoothAngleDeg ?? 30}
              onChange={(e) => set({ importMeshSmoothAngleDeg: Number(e.target.value) })}
              className="w-full accent-[color:var(--primary)]"
            />
          </label>
          <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug -mt-1 mb-2">
            0° = faceted shading; 180° = fully smooth. Does not change geometry.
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

      {mod.type !== 'massing' ? (
        <>
          <SectionHeader title="Countertop &amp; skirting (instance)" />
          <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug -mt-1 mb-1">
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

      {mod.type === 'massing' ? (
        <>
          <SectionHeader title="Massing (3D)" />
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
          <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug -mt-1 mb-1">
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

      <SectionHeader title="Storage" />
      <NumberField label="Shelves" value={mod.shelves} onChange={(shelves) => set({ shelves })} min={0} max={50} step={1} unit="" />
      <NumberField label="Drawers" value={mod.drawers} onChange={(drawers) => set({ drawers })} min={0} max={50} step={1} unit="" />

      {mod.type !== 'massing' && mod.type !== 'open' ? (
        <>
          <SectionHeader title="Door + handle (per side)" />
          <p className="text-[10px] text-[color:var(--muted-foreground)] -mt-1 mb-1">
            Overrides the module default for that face. Empty = use module / K&amp;W style.
          </p>
          <div className="space-y-1.5 mb-2">
            {MODULE_SIDES4.map((side) => (
              <div key={side} className="grid grid-cols-2 gap-1 items-end">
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
          {frontLeafCount === 2 ? (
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
              <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug -mt-1">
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

          <SectionHeader title="Shutter system" />
          <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug -mt-1 mb-1">
            Hinged vs sliding hardware SKU per leaf. Feeds hardware schedule + track/profile cutlist rows.
          </p>
          <label className="block mb-2">
            <span className="text-[9px] text-[color:var(--muted-foreground)]">System SKU</span>
            <select
              data-testid="shutter-system-sku"
              className="ws-input w-full h-7 text-[10px]"
              value={style?.leaves?.[0]?.shutterSystemSku ?? ''}
              onChange={(e) => {
                const v = e.target.value.trim();
                const cur = style?.leaves ?? [];
                const nextLeaves = [...cur];
                while (nextLeaves.length < 1) nextLeaves.push({ hingeSide: 'auto' });
                nextLeaves[0] = { ...nextLeaves[0], shutterSystemSku: v || undefined };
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
          </label>
        </>
      ) : null}

      <SectionHeader title="Shutter face" />
      <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug -mt-1 mb-1">
        Tiling + grooves on shutter / door fronts. Survives width change; cutlist + PGMX carry routes.
      </p>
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
        <button
          type="button"
          className="rounded border border-[color:var(--border)] px-2 py-0.5 text-[10px]"
          onClick={() => {
            const face = shutterFaceFromSplits([0.5], [], 6);
            const nextRaw = mod.customPanelsRaw?.map((p) =>
              p.type === 'shutter' || p.type === 'facia' ? { ...p, shutterFace: face } : p
            );
            set({ shutterFace: face, ...(nextRaw ? { customPanelsRaw: nextRaw } : {}) });
          }}
        >
          H split
        </button>
        <button
          type="button"
          className="rounded border border-[color:var(--border)] px-2 py-0.5 text-[10px]"
          onClick={() => {
            const face = shutterFaceFromSplits([], [0.5], 6);
            const nextRaw = mod.customPanelsRaw?.map((p) =>
              p.type === 'shutter' || p.type === 'facia' ? { ...p, shutterFace: face } : p
            );
            set({ shutterFace: face, ...(nextRaw ? { customPanelsRaw: nextRaw } : {}) });
          }}
        >
          V split
        </button>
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
          {mod.shutterFace.regions
            .filter((r) => r.kind === 'panel')
            .map((r) => (
              <TextField
                key={r.id}
                label={`Finish ${r.id}`}
                testId={`shutter-region-finish-${r.id}`}
                value={r.finishId ?? ''}
                placeholder={mod.material}
                onChange={(finishId) => {
                  const face = setShutterRegionFinish(mod.shutterFace!, r.id, finishId);
                  const nextRaw = mod.customPanelsRaw?.map((p) =>
                    p.type === 'shutter' || p.type === 'facia' ? { ...p, shutterFace: face } : p
                  );
                  set({ shutterFace: face, ...(nextRaw ? { customPanelsRaw: nextRaw } : {}) });
                }}
              />
            ))}
        </>
      ) : null}

      {moduleSkuParameters && moduleSkuParameters.length > 0 ? (
        <>
          <SectionHeader title="SKU parameters" />
          <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug -mt-1 mb-1">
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

      <SectionHeader title="Material" />
      <TextField label="Material" value={mod.material} onChange={(material) => set({ material })} />

      <SectionHeader title="Per-face finish" />
      <div
        onMouseLeave={() => {
          const h = useWorkspaceStore.getState().modulePartHover;
          if (h?.part === 'face' && h.moduleId === moduleId && h.roomId === roomId) {
            useWorkspaceStore.getState().setModulePartHover(null);
          }
        }}
      >
        {(['front', 'back', 'left', 'right', 'top', 'bottom'] as const).map((face) => (
          <div
            key={face}
            ref={(el) => {
              if (el) facePaneRefs.current.set(face, el);
              else facePaneRefs.current.delete(face);
            }}
            onMouseEnter={() =>
              useWorkspaceStore.getState().setModulePartHover({
                roomId,
                moduleId,
                part: 'face',
                face,
              })
            }
            className={`rounded px-0.5 py-0.5 -mx-0.5 ${
              focusedFace === face
                ? 'ring-1 ring-sky-500/50 bg-sky-500/5'
                : pulseFace === face
                  ? 'ring-2 ring-sky-400/55 animate-pulse'
                  : ''
            }`}
          >
            <TextField
              label={face[0]!.toUpperCase() + face.slice(1)}
              value={mod.faceFinish?.[face] ?? ''}
              onChange={(value) =>
                set({
                  faceFinish: {
                    ...(mod.faceFinish ?? {}),
                    [face]: value || undefined,
                  },
                })
              }
            />
          </div>
        ))}
      </div>
      <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug">
        Empty = inherit body material. Use slugs like <code>laminate-walnut</code>.
      </p>

      <SectionHeader title="Per-edge band" />
      {(['front', 'back', 'left', 'right'] as const).map((edge) => (
        <TextField
          key={edge}
          label={edge[0]!.toUpperCase() + edge.slice(1)}
          value={mod.edgeBands?.[edge] ?? ''}
          onChange={(value) =>
            set({
              edgeBands: {
                ...(mod.edgeBands ?? {}),
                [edge]: value || undefined,
              },
            })
          }
        />
      ))}
      <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug">
        Notation like <code>pvc-2mm</code>. Set <code>none</code> to suppress on that edge.
      </p>

      {wardrobeFamily || wardrobeRows.length > 0 ? (
      <>
      <SectionHeader title="Wardrobe inserts (BOQ)" />
      <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug -mt-1 mb-1">
        Mirrors, rods, partitions, LED strips, and pull-out kit appear on the cutlist / quote. Use shutter anchor for
        opening-clipped inserts; pick inserts in 3D to match the inspector row.
      </p>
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
                <span className="font-medium capitalize truncate">{w.kind.replace(/-/g, ' ')}</span>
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
                <NumberField
                  label="W mm"
                  value={w.width}
                  onChange={(width) => updateWardrobeInternal(roomId, w.id, { width })}
                  min={50}
                  max={4000}
                  step={10}
                />
                <NumberField
                  label="H mm"
                  value={w.height}
                  onChange={(height) => updateWardrobeInternal(roomId, w.id, { height })}
                  min={50}
                  max={4000}
                  step={10}
                />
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
                  </>
                )}
                {(w.kind === 'vertical-divider' || w.kind === 'horizontal-partition' || w.kind === 'led-strip') && (
                  <div className="col-span-2">
                    <TextField
                      label="Insert material"
                      value={w.insertMaterial ?? ''}
                      onChange={(insertMaterial) =>
                        updateWardrobeInternal(roomId, w.id, { insertMaterial: insertMaterial || undefined })
                      }
                    />
                  </div>
                )}
                {w.kind === 'led-strip' && (
                  <>
                    <NumberField
                      label="Kelvin"
                      value={w.ledKelvin ?? 4000}
                      onChange={(ledKelvin) => updateWardrobeInternal(roomId, w.id, { ledKelvin })}
                      min={2500}
                      max={6500}
                      step={100}
                    />
                    <NumberField
                      label="lm/m"
                      value={w.ledLumensPerM ?? 900}
                      onChange={(ledLumensPerM) => updateWardrobeInternal(roomId, w.id, { ledLumensPerM })}
                      min={50}
                      max={5000}
                      step={50}
                    />
                    <div className="col-span-2">
                      <TextField
                        label="Driver SKU"
                        value={w.ledDriverSku ?? ''}
                        onChange={(ledDriverSku) =>
                          updateWardrobeInternal(roomId, w.id, { ledDriverSku: ledDriverSku || undefined })
                        }
                      />
                    </div>
                  </>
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

      <SectionHeader title="Linked catalog (quote)" />
      <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug -mt-1 mb-1">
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
                  {catalogNameById.get(ref.catalogItemId) ?? ref.catalogItemId.slice(0, 8) + '…'}
                </div>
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
                          r.catalogItemId === ref.catalogItemId ? { ...r, qty } : r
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
            </select>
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
    <div className="flex items-center gap-1">
      <span className="w-12 text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)]">{label}</span>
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
