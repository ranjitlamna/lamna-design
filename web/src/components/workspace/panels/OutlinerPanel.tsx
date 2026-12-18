import { useCatalog } from '../../../hooks/useCatalog';
import { useMemo } from 'react';
import { ChevronDownIcon, ChevronRightIcon } from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import { useState } from 'react';
import { useDesignStore } from '../../../stores/design.store';
import { useWorkspaceStore } from '../../../stores/workspace.store';
import { boundsForModule } from '../../../lib/planBounds';
import { planEntityKey } from '../../../lib/planEntityHide';
import { moduleDisplayName } from '../../../lib/moduleDisplayName';
import { snapshotFurnitureModel, placedFurnitureModel, builtInFurnitureModelUrl, furnitureModelUrl, furnitureFinishVariants, hasApplianceFinishOptions, hasEditableUpholstery, supportsSupplierUpholstery, supportsSupplierFabricColor, furnishingMark, sectionalKind, drawingUnitLabel, drawingUnitNumbers } from '@lamna/parametric';
import { CurtainFabricSchema, CurtainFoldSchema, DecorInstanceSchema, HatchPatternSchema, RugPileSchema, type DraftPolyline } from '@lamna/types';
import { ColorField, Field, NumberField } from '../inspector/Field';
import {
  beddingAccessoryElevation, cabinetShelfSupports, ceilingDecorElevation, canRestOnBedding, canRestOnSurface,
  clearCurtainBlindOverlap, clearCurtainWindowSill, defaultFabricSheenPercent, diningChairOrientation, insetBasinWorktopOpening, pendantCableExtensionToCeiling, refitBlindToWindow, refitCurtainToWindow,
  refrigeratorWorktopConflicts, rugSupportElevation, surfaceAccessoryElevation, supportsDiningTableEdge, supportsStoneTabletop, supportsSupplierTabletopVarnish,
  supportsFurnitureWoodGrain, supportsPendantCableExtension, inspectWardrobeGarmentPlacement, worktopPlumbingElevation,
  supportsBackSilveredMirror, supportsSmokedOvenGlazing, supportsCeramicGlaze, supportsPorcelainBody, venetianBlindId,
  refitArtworkToWall, supportsArtworkWallFit,
} from '@lamna/parametric';
import { DEFAULT_DUVET_THROW_COLOR, relaxedBedModelUrl, roundedSofaModelUrl, supplierThrowUpholstery, supportsAsymmetricThrow, supportsBedFrameFinish, supportsDeeperThrowFolds, supportsDuvetStyle, supportsDuvetTopFold, supportsFloorDrapeThrow, supportsWoolBoucleThrow } from '@lamna/parametric';

const hatchNames = { solid: 'Solid', hatch_45: 'Diagonal', cross_hatch: 'Crosshatch', dot: 'Dots', concrete: 'Concrete', sand: 'Sand', tile: 'Tile' };

function HatchControls({ roomId, draft, index }: { roomId: string; draft: DraftPolyline; index: number }) {
  const update = useDesignStore(s => s.updateDraft);
  const hatch = draft.hatch!;
  const change = (patch: Partial<typeof hatch>) => update(roomId, draft.id, { hatch: { ...hatch, ...patch } });
  return <details className="ml-5">
    <summary className="cursor-pointer">Hatch {index + 1} · {hatchNames[hatch.pattern]}</summary>
    <label className="block">Hatch pattern
      <select className="ws-input" value={hatch.pattern} onChange={e => change({ pattern: HatchPatternSchema.parse(e.target.value) })}>
        {HatchPatternSchema.options.map(pattern => <option key={pattern} value={pattern}>{hatchNames[pattern]}</option>)}
      </select>
    </label>
    {hatch.pattern !== 'solid' && <>
      <NumberField label="Hatch angle" value={hatch.angle ?? (['tile','dot'].includes(hatch.pattern) ? 0 : 45)}
        min={-360} max={360} unit="°" onChange={angle => change({ angle })} />
      <NumberField label="Hatch scale" value={hatch.scale ?? 1} min={0.05} max={50} step={0.05} unit="" onChange={scale => change({ scale })} />
    </>}
  </details>;
}

function ModuleRow({
  floorId,
  roomId,
  moduleId,
  label,
  depth,
}: {
  floorId?: string;
  roomId: string;
  moduleId: string;
  label: string;
  depth: number;
}) {
  const select = useWorkspaceStore((s) => s.select);
  const selection = useWorkspaceStore((s) => s.selection);
  const selectRoom = useDesignStore((s) => s.selectRoom);
  const updateModule = useDesignStore((s) => s.updateModule);
  const mod = useDesignStore((s) => s.state.rooms.find((r) => r.id === roomId)?.modules.find((m) => m.id === moduleId));
  const isolatePlanSelection = useDesignStore((s) => s.isolatePlanSelection);
  const requestZoomExtents = useWorkspaceStore((s) => s.requestZoomExtents);
  const isSelected =
    selection.kind === 'module' && selection.id === moduleId && selection.parentId === roomId;

  const selectModule = useDesignStore((s) => s.selectModule);
  const onSelect = () => {
    if (floorId) useDesignStore.getState().setActiveFloor(floorId);
    selectRoom(roomId);
    selectModule(moduleId);
    select({ kind: 'module', id: moduleId, parentId: roomId });
    const room = useDesignStore.getState().state.rooms.find((r) => r.id === roomId);
    const mod = room?.modules.find((m) => m.id === moduleId);
    if (mod) requestZoomExtents(boundsForModule(mod));
  };

  const onIsolate = () => {
    onSelect();
    isolatePlanSelection(roomId, [planEntityKey('module', moduleId, roomId)]);
  };

  return (
    <div style={{ paddingLeft: 8 + depth * 12 }}>
      <button
        type="button"
        data-testid={`outliner-module-${moduleId}`}
        className="flex w-full items-center gap-1 truncate rounded px-1 py-0.5 text-left hover:bg-[color:var(--muted)]"
        onClick={onSelect}
        onDoubleClick={(e) => {
          e.preventDefault();
          onIsolate();
        }}
        title="Click: select + frame · Double-click: isolate"
      >
        <span className="truncate">{label}{mod?.hidden && ' (hidden)'}{mod?.excludedFromProduction && ' (design option)'}</span>
      </button>
      {isSelected && mod ? (
        <input
          type="text"
          value={mod.displayName ?? ''}
          placeholder={label}
          onChange={(e) => updateModule(roomId, moduleId, { displayName: e.target.value || undefined })}
          className="ws-input mt-0.5 h-6 w-full text-[10px]"
          aria-label="Shop name (syncs to LamnaPlus)"
        />
      ) : null}
    </div>
  );
}

/** Design → floors → rooms → modules tree for the Default Tray. */
function MissingFurnitureModel({ roomId, itemId, catalogId, hasSnapshot }: { roomId: string; itemId: string; catalogId: string; hasSnapshot: boolean }) {
  const library = useCatalog();
  const match = library.data?.find(row => row.id === catalogId);
  const model = match && snapshotFurnitureModel(match);
  if (hasSnapshot && !model?.modelUrl) return null;
  return <div className="p-1">
    <p>{hasSnapshot ? 'A supplier mesh is available for this catalogue item.' : 'Furniture geometry is missing from this revision.'}</p>
    {model && <button type="button" className="ws-btn" onClick={() =>
      useDesignStore.getState().updateDecor(roomId, itemId, { catalogModel: model })}>Restore model from catalogue</button>}
  </div>;
}

export function OutlinerPanel() {
  const state = useDesignStore((s) => s.state);
  const selectRoom = useDesignStore((s) => s.selectRoom);
  const select = useWorkspaceStore((s) => s.select);
  const [collapsedRooms, setCollapsedRooms] = useState<Set<string>>(() => new Set());
  const workflowLocked = useDesignStore(s => s.workflowLocked);

  const floors = useMemo(() => {
    if (!state.floors?.length) return [{ id: undefined, active: true, label: 'Active floor', rooms: state.rooms }];
    const activeId = state.activeFloorId ?? state.floors[0]!.id;
    return state.floors.map(f => ({
      id: f.id, label: f.name ?? f.id, active: f.id === activeId,
      rooms: f.id === activeId ? state.rooms : f.rooms,
    }));
  }, [state.floors, state.rooms, state.activeFloorId]);

  const toggleRoom = (id: string) =>
    setCollapsedRooms((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="outliner-tree p-1 text-[11px] max-h-[320px] overflow-y-auto">
      {floors.map((floor) => (
        <div key={floor.id ?? '__active__'} className="mb-1">
          <div className="px-1 py-0.5 font-semibold text-[color:var(--muted-foreground)]">{floor.label}</div>
          {floor.rooms.map((room) => {
            const open = !collapsedRooms.has(room.id);
            const numbers = open ? drawingUnitNumbers(room) : undefined;
            return (
              <div key={room.id}>
                <button
                  type="button"
                  aria-expanded={open}
                  className="flex w-full items-center gap-1 rounded px-1 py-0.5 font-medium hover:bg-[color:var(--muted)]"
                  onClick={() => toggleRoom(room.id)}
                >
                  {open ? <ChevronDownIcon className="size-3" /> : <ChevronRightIcon className="size-3" />}
                  {room.name}
                </button>
                {open
                  ? room.modules.map((m) => (
                      <ModuleRow
                        key={m.id}
                        floorId={floor.id}
                        roomId={room.id}
                        moduleId={m.id}
                        label={m.type === 'massing' ? moduleDisplayName(m) : `${drawingUnitLabel(numbers!.get(m.id)!)} · ${moduleDisplayName(m)}`}
                        depth={2}
                      />
                    ))
                  : null}
                {open && floor.active && !!room.decor?.length && (
                  <details className="ml-5">
                    <summary className="cursor-pointer">Furniture and appliances ({room.decor.length})</summary>
                    {room.decor.map(item => {
                      const entry = placedFurnitureModel(item);
                      const modelUrl = furnitureModelUrl(item);
                      const hasRelaxedDuvet = Boolean(relaxedBedModelUrl(item.catalogItemId) || supportsBedFrameFinish(item));
                      const supplierUpholstery = supportsSupplierUpholstery(item);
                      const supplierFabricColor = supportsSupplierFabricColor(item);
                      const defaultSheen = defaultFabricSheenPercent(item);
                      const kind = entry?.decorKind;
                      const hasFinishColor = !item.catalogModel?.modelUrl && kind &&
                        (supplierFabricColor || (!item.catalogItemId.startsWith('built-in:decor:studio-') &&
                          ['sofa', 'bed', 'chair', 'dining', 'art', 'rug'].includes(kind)));
                      const variants = furnitureFinishVariants(item);
                      const finishLabel = hasApplianceFinishOptions(item) ? 'Appliance finish' : 'Supplier finish';
                      const name = entry?.name ?? item.catalogItemId;
                      const worktopConflicts = refrigeratorWorktopConflicts(room, item);
                      const worktopElevation = worktopPlumbingElevation(room, item);
                      const shelves = !canRestOnBedding(item) && cabinetShelfSupports(room, item);
                      const rugElevation = rugSupportElevation(room, item);
                      const ceilingElevation = ceilingDecorElevation(room, item);
                      const cableExtension = pendantCableExtensionToCeiling(room, item);
                      const railFit = inspectWardrobeGarmentPlacement(room, item);
                      const railPlacement = railFit?.placement;
                      const chairAngle = diningChairOrientation(room, item);
                      const sillClearance = clearCurtainWindowSill(room, item);
                      const blindClearance = clearCurtainBlindOverlap(room, item);
                      const updateFinish = (patch: { finishReference?: string; tint?: string; keepWoodGrain?: boolean; fabricSheenPercent?: number }) =>
                        useDesignStore.getState().updateDecor(room.id, item.id, patch);
                      return <details key={item.id} className="ml-2">
                        <summary className="cursor-pointer">{item.drawingNumber && furnishingMark(item.drawingPrefix, item.drawingNumber) + ' · '}{name} · {item.position.x}, {item.position.y} mm</summary>
                        {!!worktopConflicts.length && <p role="status" className="my-1 text-amber-700">Refrigerator overlaps a worktop. Adjust the model centre or worktop opening.</p>}
                        {entry && <button type="button" className="ws-btn" onClick={() => {
                          selectRoom(room.id);
                          select({ kind: 'decor', parentId: room.id, id: item.id });
                          const workspace = useWorkspaceStore.getState();
                          workspace.setViewMode('3d');
                          workspace.requestPresentationFit();
                        }}>Frame furniture in 3D</button>}
                        {(!entry || (item.catalogModel && !item.catalogModel.modelUrl && !item.catalogItemId.startsWith('built-in:'))) &&
                          <MissingFurnitureModel roomId={room.id} itemId={item.id} catalogId={item.catalogItemId} hasSnapshot={!!entry} />}
                        <NumberField label="Base elevation" unit="mm" value={item.z} reviewSharedChanges onChange={z =>
                          useDesignStore.getState().updateDecor(room.id, item.id, { z })} />
                        {ceilingElevation !== undefined && Math.abs(item.z - ceilingElevation) > .001 &&
                          <button type="button" className="ws-btn" disabled={workflowLocked} onClick={() =>
                            useDesignStore.getState().updateDecor(room.id, item.id, { z: ceilingElevation })}>Align to ceiling</button>}
                        {supportsPendantCableExtension(item) &&
                          <NumberField label="Extra pendant cable" unit="mm" min={0} max={10000}
                            value={item.pendantCableExtensionMm ?? 0} reviewSharedChanges onChange={pendantCableExtensionMm =>
                              useDesignStore.getState().updateDecor(room.id, item.id, { pendantCableExtensionMm })} />}
                        {cableExtension !== undefined && Math.abs((item.pendantCableExtensionMm ?? 0) - cableExtension) > .001 &&
                          <button type="button" className="ws-btn" disabled={workflowLocked} onClick={() =>
                            useDesignStore.getState().updateDecor(room.id, item.id, { pendantCableExtensionMm: cableExtension })}>Extend cable to ceiling</button>}
                        {rugElevation !== undefined && Math.abs(item.z - rugElevation) > .001 &&
                          <button type="button" className="ws-btn" disabled={workflowLocked} onClick={() =>
                            useDesignStore.getState().updateDecor(room.id, item.id, { z: rugElevation })}>Rest on rug</button>}
                        {railFit?.blockedByShelf && <p role="status" className="my-1 text-amber-700">A shelf or cabinet panel blocks this garment. Adjust the layout or choose a shorter garment.</p>}
                        {railPlacement && <button type="button" className="ws-btn" disabled={workflowLocked} onClick={() =>
                          useDesignStore.getState().updateDecor(room.id, item.id, railPlacement)}>Hang on rail</button>}
                        {canRestOnBedding(item) && <button type="button" className="ws-btn" onClick={() => {
                          const store = useDesignStore.getState();
                          const decor = store.state.rooms.find(candidate => candidate.id === room.id)?.decor ?? [];
                          const current = decor.find(candidate => candidate.id === item.id);
                          if (!current) return;
                          const z = beddingAccessoryElevation(current, decor);
                          if (z === undefined) {
                            toast.info('Move the accessory over a supported bed first.');
                            return;
                          }
                          store.updateDecor(room.id, item.id, { z });
                        }}>Rest on bedding</button>}
                        {!canRestOnBedding(item) && canRestOnSurface(item) && <button type="button" className="ws-btn"
                          disabled={workflowLocked} onClick={() => {
                            const store = useDesignStore.getState();
                            const currentRoom = store.state.rooms.find(candidate => candidate.id === room.id);
                            const current = currentRoom?.decor?.find(candidate => candidate.id === item.id);
                            if (!currentRoom || !current || store.workflowLocked) return;
                            const z = surfaceAccessoryElevation(currentRoom, current);
                            if (z === undefined) {
                              toast.info('Move this item over a solid worktop or a supported piece of furniture first.');
                              return;
                            }
                            store.updateDecor(room.id, item.id, { z });
                          }}>Rest on surface</button>}
                        {shelves && shelves.length > 0 && <Field label="Rest inside cabinet">
                          <select className="ws-input" value="" disabled={workflowLocked} onChange={event => {
                            const shelf = shelves.find(candidate => candidate.id === event.target.value);
                            if (shelf) useDesignStore.getState().updateDecor(room.id, item.id, { z: shelf.z });
                          }}>
                            <option value="">Select a support</option>
                            {shelves.map(shelf => <option key={shelf.id} value={shelf.id}>
                              {drawingUnitLabel(numbers!.get(shelf.moduleId)!)} · {shelf.name} · {Math.round(shelf.z)} mm
                            </option>)}
                          </select>
                        </Field>}
                        {item.catalogItemId === 'built-in:decor:acc-inset-sink' && !item.catalogModel?.modelUrl &&
                          worktopElevation === undefined &&
                          <button type="button" className="ws-btn" disabled={workflowLocked} onClick={() => {
                            const store = useDesignStore.getState();
                            const currentRoom = store.state.rooms.find(candidate => candidate.id === room.id);
                            const basin = currentRoom?.decor?.find(candidate => candidate.id === item.id);
                            if (!currentRoom || !basin || store.workflowLocked) return;
                            const opening = insetBasinWorktopOpening(currentRoom, basin);
                            if (!opening) {
                              toast.info('Position the basin fully over one worktop, clear of existing openings.');
                              return;
                            }
                            store.updateWorktop(room.id, opening.worktopId, { cutouts: opening.cutouts, outlineLocked: true });
                          }}>Add basin opening to worktop</button>}
                        {worktopElevation !== undefined && Math.abs(item.z - worktopElevation) > .5 &&
                          <button type="button" className="ws-btn" onClick={() =>
                            useDesignStore.getState().updateDecor(room.id, item.id, { z: worktopElevation })}>
                            Set elevation to worktop
                          </button>}
                        <NumberField label="Rotation" unit="°" value={item.orientation} min={-360} max={360} reviewSharedChanges
                          onChange={orientation => useDesignStore.getState().updateDecor(room.id, item.id, { orientation })} />
                        {chairAngle !== undefined && chairAngle !== ((item.orientation % 360) + 360) % 360 &&
                          <button type="button" className="ws-btn" disabled={workflowLocked} onClick={() => {
                            const store = useDesignStore.getState();
                            const currentRoom = store.state.rooms.find(candidate => candidate.id === room.id);
                            const current = currentRoom?.decor?.find(candidate => candidate.id === item.id);
                            if (!currentRoom || !current || store.workflowLocked) return;
                            const orientation = diningChairOrientation(currentRoom, current);
                            if (orientation !== undefined) store.updateDecor(currentRoom.id, current.id, { orientation });
                          }}>Face dining table</button>}
                        {(['x', 'y'] as const).map(axis =>
                          <NumberField key={axis} label={'Model centre ' + axis.toUpperCase()} unit="mm" value={item.position[axis]} reviewSharedChanges
                            onChange={value => {
                              const store = useDesignStore.getState();
                              const current = store.state.rooms.find(r => r.id === room.id)?.decor?.find(d => d.id === item.id);
                              if (current) store.updateDecor(room.id, item.id, { position: { ...current.position, [axis]: value } });
                            }} />)}
                        {entry?.decorKind && entry.decorKind !== 'appliance' && (['width', 'depth', 'height'] as const).map(axis => {
                          const nominal = { width: entry.defaultWidth, depth: entry.defaultDepth, height: entry.defaultHeight }[axis] * item.scale;
                          return <NumberField key={axis} label={'Furniture ' + axis} unit="mm" min={1} max={nominal * 10}
                            value={nominal * (item.sizeFactors?.[axis] ?? 1)} reviewSharedChanges onChange={mm => {
                              const store = useDesignStore.getState();
                              const current = store.state.rooms.find(r => r.id === room.id)?.decor?.find(d => d.id === item.id);
                              if (current && mm > 0 && mm <= nominal * 10) store.updateDecor(room.id, item.id, {
                                sizeFactors: { width: 1, depth: 1, height: 1, ...current.sizeFactors, [axis]: mm / nominal },
                              });
                            }} />;
                        })}
                        {modelUrl && !supplierFabricColor && <p>3D model uses its catalogue finish.</p>}
                        {supportsArtworkWallFit(item) && <button type="button" className="ws-btn"
                          disabled={workflowLocked} onClick={() => {
                            const fit = refitArtworkToWall(room, item);
                            if (!fit) { toast.info('Move the frame near a wall with enough clearance.'); return; }
                            useDesignStore.getState().updateDecor(room.id, item.id, fit);
                          }}>Fit to nearby wall</button>}
                        {!item.catalogModel?.modelUrl && roundedSofaModelUrl(item.catalogItemId) && <Field label="Sofa arm shape">
                          <select aria-label="Sofa arm shape" className="ws-input" value={item.sofaArmShape ?? ''}
                            onChange={e => useDesignStore.getState().updateDecor(room.id, item.id, { sofaArmShape: e.target.value === 'rounded' ? 'rounded' : undefined })}>
                            <option value="">Flat end</option>
                            <option value="rounded">Rounded end</option>
                          </select>
                        </Field>}
                        {!modelUrl && builtInFurnitureModelUrl(item.catalogItemId) && <button type="button" className="ws-btn"
                          onClick={() => useDesignStore.getState().updateDecor(room.id, item.id, {
                            upholstery: undefined, tint: undefined, fabricSheenPercent: undefined, supplierVariant: undefined,
                          })}>Restore catalogue model and finish</button>}
                        {!!variants.length && <Field label={finishLabel}>
                          <select aria-label={finishLabel} className="ws-input" value={item.supplierVariant ?? ''}
                            onChange={e => useDesignStore.getState().updateDecor(room.id, item.id, {
                              supplierVariant: e.target.value || undefined,
                              ...(item.catalogItemId !== 'built-in:decor:studio-quilt-stack' && {
                                tint: undefined, upholstery: undefined, fabricSheenPercent: undefined,
                              }),
                            })}>
                            <option value="">{hasApplianceFinishOptions(item) ? 'Brushed stainless steel' : 'Original finish'}</option>
                            {variants.map(v => <option key={v} value={v}>{v}</option>)}
                          </select>
                        </Field>}
                        {supportsSmokedOvenGlazing(item) && <Field label="Oven door glazing">
                          <select aria-label="Oven door glazing" className="ws-input" value={item.ovenDoorGlazing ?? ''}
                            onChange={event => useDesignStore.getState().updateDecor(room.id, item.id, {
                              ovenDoorGlazing: event.target.value === 'smoked' ? 'smoked' : undefined,
                            })}>
                            <option value="">Opaque black</option>
                            <option value="smoked">Smoked glass</option>
                          </select>
                        </Field>}
                        {supportsBackSilveredMirror(item) && <Field label="Mirror construction">
                          <select aria-label="Mirror construction" className="ws-input" value={item.mirrorConstruction ?? ''}
                            onChange={event => useDesignStore.getState().updateDecor(room.id, item.id, {
                              mirrorConstruction: event.target.value === 'back-silvered' ? 'back-silvered' : undefined,
                            })}>
                            <option value="">Standard reflection</option>
                            <option value="back-silvered">Back-silvered glass (Cycles)</option>
                          </select>
                        </Field>}
                        {item.catalogItemId === 'built-in:decor:acc-curtains' && !item.catalogModel?.modelUrl && <>
                          <Field label="Curtain fabric">
                            <select className="ws-input" value={item.curtainFabric ?? 'linen'}
                              onChange={e => useDesignStore.getState().updateDecor(room.id, item.id, { curtainFabric: CurtainFabricSchema.parse(e.target.value) })}>
                              <option value="linen">Linen</option>
                              <option value="sheer">Sheer</option>
                              <option value="dim-out">Dim-out</option>
                            </select>
                          </Field>
                          <Field label="Curtain folds">
                            <select className="ws-input" value={item.curtainFold ?? 'relaxed'}
                              onChange={e => useDesignStore.getState().updateDecor(room.id, item.id, {
                                curtainFold: e.target.value === 'relaxed' ? undefined : CurtainFoldSchema.parse(e.target.value),
                              })}>
                              <option value="relaxed">Relaxed</option>
                              <option value="wave">Wave folds</option>
                            </select>
                          </Field>
                          {item.curtainFabric !== 'dim-out' && <NumberField label="Curtain yarn width" unit="%"
                            min={75} max={135} precision={0} value={item.curtainYarnWidthPercent ?? 100}
                            onChange={percent => useDesignStore.getState().updateDecor(room.id, item.id, {
                              curtainYarnWidthPercent: percent === 100 ? undefined : percent,
                            })} />}
                          <NumberField label="Curtain drop adjustment" unit="mm" min={-250} max={250} precision={0}
                            value={item.curtainDropOffsetMm ?? 0} disabled={workflowLocked}
                            onChange={mm => useDesignStore.getState().updateDecor(room.id, item.id, {
                              curtainDropOffsetMm: mm === 0 ? undefined : mm,
                            })} />
                          <NumberField label="Curtain opening" unit="%" min={0} max={100} precision={0}
                            value={item.curtainOpeningPercent ?? 100}
                            onChange={curtainOpeningPercent => useDesignStore.getState().updateDecor(room.id, item.id, { curtainOpeningPercent })} />
                          <button type="button" className="ws-btn" onClick={() => {
                            const fit = refitCurtainToWindow(room, item);
                            if (!fit) { toast.info('Move the curtains near a visible window to fit them.'); return; }
                            useDesignStore.getState().updateDecor(room.id, item.id, fit);
                          }}>Fit to nearby window</button>
                          {sillClearance && <button type="button" className="ws-btn" disabled={workflowLocked}
                            onClick={() => useDesignStore.getState().updateDecor(room.id, item.id, { position: sillClearance })}>
                            Clear window sill
                          </button>}
                          {blindClearance && <button type="button" className="ws-btn" disabled={workflowLocked}
                            onClick={() => useDesignStore.getState().updateDecor(room.id, item.id, { position: blindClearance })}>
                            Clear blind overlap
                          </button>}
                        </>}
                        {item.catalogItemId === venetianBlindId && !modelUrl && <>
                          <Field label="Blind slat profile">
                            <select className="ws-input" value={item.blindSlatProfile ?? 'flat'} disabled={workflowLocked}
                              onChange={e => useDesignStore.getState().updateDecor(room.id, item.id, {
                                blindSlatProfile: e.target.value === 'crowned' ? 'crowned' : undefined,
                              })}>
                              <option value="flat">Flat</option>
                              <option value="crowned">Crowned</option>
                            </select>
                          </Field>
                          <NumberField label="Blind slat tilt" unit="°" min={-80} max={80} precision={0}
                            value={item.blindSlatTiltDeg ?? 0} disabled={workflowLocked}
                            onChange={blindSlatTiltDeg => useDesignStore.getState().updateDecor(room.id, item.id, { blindSlatTiltDeg })} />
                          <NumberField label="Blind drop" unit="%" min={0} max={100} precision={0}
                            value={item.blindDropPercent ?? 100} disabled={workflowLocked}
                            onChange={blindDropPercent => useDesignStore.getState().updateDecor(room.id, item.id, { blindDropPercent })} />
                          <button type="button" className="ws-btn" disabled={workflowLocked} onClick={() => {
                            const fit = refitBlindToWindow(room, item);
                            if (!fit) { toast.info('Move the blind near a visible window to fit it.'); return; }
                            useDesignStore.getState().updateDecor(room.id, item.id, fit);
                          }}>Fit to nearby window</button>
                          <button type="button" className="ws-btn" disabled={workflowLocked} onClick={() => {
                            const fit = refitBlindToWindow(room, item, 'reveal');
                            if (!fit) { toast.info('Move the blind near a rectangular window with room inside its reveal.'); return; }
                            useDesignStore.getState().updateDecor(room.id, item.id, fit);
                          }}>Fit inside window reveal</button>
                        </>}
                        {!modelUrl && /^built-in:decor:acc-(?:quilt|throw)$/.test(item.catalogItemId) &&
                          <Field label="Edge drape">
                            <select aria-label="Edge drape" className="ws-input" value={item.beddingDrape ?? 'fitted'} disabled={workflowLocked}
                              onChange={event => useDesignStore.getState().updateDecor(room.id, item.id, {
                                beddingDrape: event.target.value === 'hanging' ? 'hanging' : undefined,
                              })}>
                              <option value="fitted">Fitted</option>
                              <option value="hanging">Hanging</option>
                            </select>
                          </Field>}
                        {supportsDuvetStyle(item) &&
                          <Field label="Duvet drape">
                            <select aria-label="Duvet drape" className="ws-input" value={item.duvetStyle ?? 'neat'} disabled={workflowLocked}
                              onChange={event => useDesignStore.getState().updateDecor(room.id, item.id, {
                                duvetStyle: event.target.value === 'neat' ? undefined
                                  : DecorInstanceSchema.shape.duvetStyle.parse(event.target.value),
                              })}>
                              <option value="neat">{hasRelaxedDuvet ? 'Neat' : 'Floor-length duvet'}</option>
                              {hasRelaxedDuvet && <option value="relaxed">Relaxed</option>}
                              {relaxedBedModelUrl(item.catalogItemId, 'long-drape') &&
                                <option value="long-drape">Long drape</option>}
                              {relaxedBedModelUrl(item.catalogItemId, 'long-drape-throw') &&
                                <option value="long-drape-throw">Long drape with throw</option>}
                              {relaxedBedModelUrl(item.catalogItemId, 'folded') &&
                                <option value="folded">Folded duvet</option>}
                              {relaxedBedModelUrl(item.catalogItemId, 'folded-with-throw') &&
                                <option value="folded-with-throw">Folded duvet with throw</option>}
                              {relaxedBedModelUrl(item.catalogItemId, 'folded-with-floor-throw') &&
                                <option value="folded-with-floor-throw">Folded duvet with floor-length throw</option>}
                              {relaxedBedModelUrl(item.catalogItemId, 'gathered-with-floor-throw') &&
                                <option value="gathered-with-floor-throw">Gathered duvet with floor-length throw</option>}
                              {relaxedBedModelUrl(item.catalogItemId, 'gathered-with-fuller-pillows') &&
                                <option value="gathered-with-fuller-pillows">Gathered duvet with fuller pillows</option>}
                              {relaxedBedModelUrl(item.catalogItemId, 'long-drape-with-fuller-pillows') &&
                                <option value="long-drape-with-fuller-pillows">Long drape with fuller pillows</option>}
                              {relaxedBedModelUrl(item.catalogItemId, 'long-drape-wide-throw') &&
                                <option value="long-drape-wide-throw">Long duvet and wide throw</option>}
                            </select>
                          </Field>}
                        {!workflowLocked && supportsDuvetTopFold(item) && <label className="flex items-center gap-2">
                          <input type="checkbox" checked={item.duvetTopFold ?? false}
                            onChange={event => useDesignStore.getState().updateDecor(room.id, item.id, {
                              duvetTopFold: event.target.checked || undefined,
                            })} />
                          Turn down duvet
                        </label>}
                        {!workflowLocked && supplierThrowUpholstery(item) && <>
                          {supportsWoolBoucleThrow(item.duvetStyle) && <Field label="Throw fabric">
                            <select aria-label="Throw fabric" className="ws-input" value={item.duvetThrowFinish ?? ''}
                              onChange={event => useDesignStore.getState().updateDecor(room.id, item.id, {
                                duvetThrowFinish: event.target.value === 'wool-boucle' ? 'wool-boucle' : undefined,
                              })}>
                              <option value="">Woven</option>
                              <option value="wool-boucle">Wool bouclé</option>
                            </select>
                          </Field>}
                          {supportsAsymmetricThrow(item) && <Field label="Throw arrangement">
                            <select aria-label="Throw arrangement" className="ws-input"
                              value={item.duvetThrowGathered ? (item.duvetLowerFolds ? 'lower-folds' : 'gathered') : item.duvetThrowAsymmetric ? 'asymmetric' : 'original'}
                              onChange={event => useDesignStore.getState().updateDecor(room.id, item.id, {
                                duvetThrowAsymmetric: event.target.value === 'asymmetric' ? true : undefined,
                                duvetThrowGathered: ['gathered', 'lower-folds'].includes(event.target.value) ? true : undefined,
                                duvetLowerFolds: event.target.value === 'lower-folds' ? true : undefined,
                              })}>
                              <option value="original">Original</option>
                              <option value="asymmetric">Asymmetric drape</option>
                              <option value="gathered">Gathered drape</option>
                              <option value="lower-folds">Gathered with lower folds</option>
                            </select>
                          </Field>}
                          {(supportsFloorDrapeThrow(item) || supportsDeeperThrowFolds(item)) && <Field label="Throw folds">
                            <select aria-label="Throw folds" className="ws-input"
                              value={supportsFloorDrapeThrow(item) && item.duvetThrowFloorDrape
                                ? item.duvetThrowDrapeWidth === 'narrow' ? 'narrow-floor' : 'floor'
                                : supportsDeeperThrowFolds(item) && item.duvetThrowDeepFolds ? 'deep' : 'original'}
                              onChange={event => {
                                const value = event.target.value;
                                useDesignStore.getState().updateDecor(room.id, item.id, {
                                  duvetThrowDeepFolds: value === 'deep' ? true : undefined,
                                  duvetThrowFloorDrape: value === 'floor' || value === 'narrow-floor' ? true : undefined,
                                  duvetThrowDrapeWidth: value === 'narrow-floor' ? 'narrow' : undefined,
                                });
                              }}>
                              <option value="original">Original folds</option>
                              {supportsDeeperThrowFolds(item) && <option value="deep">Deeper folds</option>}
                              {supportsFloorDrapeThrow(item) && <>
                                <option value="floor">Floor drape</option>
                                <option value="narrow-floor">Narrow floor drape</option>
                              </>}
                            </select>
                          </Field>}
                          <ColorField label="Throw color" value={item.duvetThrowColor ?? DEFAULT_DUVET_THROW_COLOR}
                            onChange={duvetThrowColor => useDesignStore.getState().updateDecor(room.id, item.id, { duvetThrowColor })} />
                          <NumberField label="Throw weave scale" unit="%" min={50} max={200} precision={0}
                            value={item.duvetThrowWeavePercent ?? 100}
                            onChange={percent => useDesignStore.getState().updateDecor(room.id, item.id, {
                              duvetThrowWeavePercent: percent === 100 ? undefined : percent,
                            })} />
                        </>}
                        {supportsBedFrameFinish(item) && <>
                          <Field label="Bed frame finish">
                            <select aria-label="Bed frame finish" className="ws-input"
                              value={item.bedFrameFabricColor ? 'fabric' : 'wood'} disabled={workflowLocked}
                              onChange={event => useDesignStore.getState().updateDecor(room.id, item.id, {
                                bedFrameFabricColor: event.target.value === 'fabric' ? '#756052' : undefined,
                              })}>
                              <option value="wood">Wood</option>
                              <option value="fabric">Woven fabric</option>
                            </select>
                          </Field>
                          {item.bedFrameFabricColor && <ColorField label="Bed frame color" value={item.bedFrameFabricColor}
                            onChange={bedFrameFabricColor => useDesignStore.getState().updateDecor(room.id, item.id, { bedFrameFabricColor })} />}
                        </>}
                        {hasEditableUpholstery(item) && <Field label="Upholstery">
                          <select aria-label="Upholstery" className="ws-input" value={item.upholstery ?? (supplierUpholstery ? '' : 'woven')}
                            onChange={e => useDesignStore.getState().updateDecor(room.id, item.id, {
                              upholstery: e.target.value === 'velvet' ? 'velvet' : e.target.value === 'leather' ? 'leather' :
                                e.target.value === 'woven' ? 'woven' : undefined,
                            })}>
                            {supplierUpholstery && <option value="">Catalogue upholstery</option>}
                            <option value="woven">Woven fabric</option><option value="leather">Leather</option><option value="velvet">Velvet</option>
                          </select>
                        </Field>}
                        {sectionalKind(item.catalogItemId) === 'L' && <Field label="Chaise side facing sofa">
                          <select className="ws-input" value={item.chaiseSide ?? 'left'} onChange={e =>
                            useDesignStore.getState().updateDecor(room.id, item.id, { chaiseSide: e.target.value === 'right' ? 'right' : 'left' })}>
                            <option value="left">Left</option><option value="right">Right</option>
                          </select>
                        </Field>}
                        {kind === 'rug' && !modelUrl && <Field label="Rug pile in stills">
                          <select aria-label="Rug pile in stills" className="ws-input" value={item.rugPile ?? 'uniform'} disabled={workflowLocked}
                            onChange={event => useDesignStore.getState().updateDecor(room.id, item.id, {
                              rugPile: event.target.value === 'uniform' ? undefined : RugPileSchema.parse(event.target.value),
                            })}>
                            <option value="uniform">Uniform</option>
                            <option value="heathered">Heathered wool</option>
                            <option value="chevron">Chevron flatweave</option>
                            <option value="scanned-wool">Scanned wool</option>
                            <option value="diamond-wool">Diamond wool</option>
                          </select>
                        </Field>}
                        {kind === 'rug' && !modelUrl && (item.rugPile === 'scanned-wool' || item.rugPile === 'diamond-wool' || item.rugPile === 'chevron') &&
                          <NumberField label="Rug texture scale" unit="%" value={item.rugTextureScalePercent ?? 100}
                            min={50} max={200} step={1} precision={0} disabled={workflowLocked} onChange={percent =>
                              useDesignStore.getState().updateDecor(room.id, item.id, {
                                rugTextureScalePercent: percent === 100 ? undefined : percent,
                              })} />}
                        {kind === 'rug' && !modelUrl && !item.catalogItemId.includes('round') && <>
                          <NumberField label="Rug fringe length" value={item.rugFringeMm ?? 0} min={0} max={100}
                            disabled={workflowLocked} onChange={rugFringeMm =>
                              useDesignStore.getState().updateDecor(room.id, item.id, { rugFringeMm: rugFringeMm || undefined })} />
                          {!!item.rugFringeMm && <Field label="Rug fringe colour">
                            <input type="color" className="ws-input" value={item.rugFringeColor ?? '#dfd2b9'} disabled={workflowLocked}
                              onChange={e => useDesignStore.getState().updateDecor(room.id, item.id, { rugFringeColor: e.target.value })} />
                          </Field>}
                        </>}
                        {supportsDiningTableEdge(item) && <><NumberField label="Table edge radius"
                          value={item.tableEdgeRadiusMm ?? 0} unit="mm" min={0} max={18} step={1}
                          disabled={workflowLocked}
                          onChange={value => useDesignStore.getState().updateDecor(room.id, item.id, { tableEdgeRadiusMm: value || undefined })} />
                          <NumberField label="Tabletop roughness"
                            value={item.tabletopRoughness ?? (item.tabletopStone === 'White Marble' ? .19 : item.tabletopStone === 'Beige Travertine' ? .26 : item.tint && item.keepWoodGrain && supportsFurnitureWoodGrain(item) ? .48 : .6)}
                            unit="" min={0} max={1} step={.01} precision={2} disabled={workflowLocked}
                            onChange={tabletopRoughness => useDesignStore.getState().updateDecor(room.id, item.id, { tabletopRoughness })} />
                          {item.tabletopRoughness !== undefined && <button type="button" className="ws-btn" disabled={workflowLocked}
                            onClick={() => useDesignStore.getState().updateDecor(room.id, item.id, { tabletopRoughness: undefined })}>
                            Use material roughness
                          </button>}
                        </>}
                        {supportsStoneTabletop(item) &&
                          <Field label="Tabletop material">
                            <select aria-label="Tabletop material" className="ws-input" value={item.tabletopStone ?? ''} disabled={workflowLocked}
                              onChange={event => {
                                const choice = event.target.value;
                                useDesignStore.getState().updateDecor(room.id, item.id, {
                                  tabletopStone: choice === 'White Marble' || choice === 'Beige Travertine' ? choice : undefined,
                                });
                              }}>
                              <option value="">Wood</option>
                              <option value="White Marble">Polished white marble</option>
                              <option value="Beige Travertine">Honed beige travertine</option>
                            </select>
                          </Field>
                        }
                        {((supportsDiningTableEdge(item) && !item.tabletopStone) || supportsSupplierTabletopVarnish(item)) &&
                          <Field label="Tabletop varnish">
                            <select aria-label="Tabletop varnish" className="ws-input" value={item.tabletopVarnish ?? ''} disabled={workflowLocked}
                              onChange={event => {
                                const choice = event.target.value;
                                useDesignStore.getState().updateDecor(room.id, item.id, {
                                  tabletopVarnish: choice === 'satin' || choice === 'gloss' ? choice : undefined,
                                });
                              }}>
                              <option value="">Material default</option>
                              <option value="satin">Satin varnish</option>
                              <option value="gloss">Gloss varnish</option>
                            </select>
                          </Field>
                        }
                        {supportsPorcelainBody(item) && <label className="block">
                          <input type="checkbox" checked={item.porcelainBody === true} disabled={workflowLocked}
                            onChange={e => useDesignStore.getState().updateDecor(room.id, item.id,
                              { porcelainBody: e.target.checked ? true : undefined })} />{' '}
                          Translucent porcelain body
                        </label>}
                        {supportsCeramicGlaze(item) && <Field label="Ceramic finish">
                          <select aria-label="Ceramic finish" className="ws-input" value={item.ceramicGlaze ?? ''} disabled={workflowLocked}
                            onChange={e => useDesignStore.getState().updateDecor(room.id, item.id, { ceramicGlaze: e.target.value === 'gloss' ? 'gloss' : undefined })}>
                            <option value="">Catalogue finish</option>
                            <option value="gloss">Gloss glaze</option>
                          </select>
                        </Field>}
                        <Field label="Finish reference">
                          <input className="ws-input" value={item.finishReference ?? ''} maxLength={160}
                            placeholder="Supplier / sample code" onChange={e => updateFinish({ finishReference: e.target.value || undefined })} />
                        </Field>
                        {supplierFabricColor && <NumberField
                          label={kind === 'bed' ? 'Duvet sheen' : 'Fabric sheen'}
                          value={item.fabricSheenPercent ?? defaultSheen} unit="%" min={0} max={100} step={1} disabled={workflowLocked}
                          onChange={value => updateFinish({ fabricSheenPercent: value === defaultSheen ? undefined : value })} />}
                        {hasFinishColor && <>
                          <ColorField label={item.catalogItemId === 'built-in:decor:studio-hanging-linen-shirt' ? 'Linen colour'
                            : supplierFabricColor && kind === 'bed' ? 'Duvet colour'
                            : supplierFabricColor ? 'Upholstery colour' : 'Finish colour'}
                            value={item.tint ?? (kind === 'chair' || kind === 'dining' ? '#7c5a3a' : '#94a3b8')}
                            onChange={tint => updateFinish({ tint })} />
                          {item.tint && supportsFurnitureWoodGrain(item) && <label className="block">
                            <input type="checkbox" checked={!!item.keepWoodGrain} disabled={workflowLocked}
                              onChange={event => updateFinish({ keepWoodGrain: event.target.checked || undefined })} />{' '}
                            Keep wood grain in render
                          </label>}
                          {item.tint && <button type="button" className="ws-btn" onClick={() =>
                            updateFinish({ tint: undefined, keepWoodGrain: undefined })}>Use catalogue colour</button>}
                        </>}
                        <button type="button" className="ws-btn" aria-label={'Remove ' + name}
                          onClick={() => useDesignStore.getState().removeDecor(room.id, item.id)}>Remove</button>
                      </details>;
                    })}
                  </details>
                )}
                  {open && floor.active && !!room.sweepSolids?.length && (
                    <details className="ml-5">
                      <summary className="cursor-pointer">Modeled profiles ({room.sweepSolids.length})</summary>
                      {room.sweepSolids.map((sweep, index) => (
                        <button key={sweep.id} type="button" className="block w-full truncate px-2 py-0.5 text-left"
                          data-testid={`outliner-sweep-${sweep.id}`} onClick={() => {
                            selectRoom(room.id);
                            select({ kind: 'sweep-solid', id: sweep.id, parentId: room.id });
                          }}>
                          {sweep.mode === 'lathe' ? 'Turned profile' : 'Profile'} {index + 1}
                          {sweep.hidden && ' (hidden)'}
                        </button>
                      ))}
                    </details>
                  )}
                  {open && floor.active && !!room.dimensions?.length && (
                  <details className="ml-5">
                    <summary className="cursor-pointer">Dimensions ({room.dimensions.length})</summary>
                    {room.dimensions.map(dim => (
                      <button key={dim.id} type="button" className="block w-full truncate px-2 py-0.5 text-left"
                        onClick={() => {
                          selectRoom(room.id);
                          select({ kind: 'dimension', id: dim.id, parentId: room.id });
                        }}>
                        {dim.label || Math.round(Math.hypot(dim.end.x - dim.start.x, dim.end.y - dim.start.y)) + ' mm'}
                        {dim.hidden && ' (hidden)'}
                      </button>
                    ))}
                  </details>
                )}
                  {open && floor.active && room.drafts?.filter((d): d is DraftPolyline =>
                  d.kind === 'polyline' && !!d.closed && !!d.hatch).map((draft, index) =>
                    <HatchControls key={draft.id} roomId={room.id} draft={draft} index={index} />)}
                  {open && floor.active && room.floorTilings?.map((tile, i) =>
                  <button key={tile.id} type="button" className="ml-5 block text-left" onClick={() => {
                    selectRoom(room.id);
                    select({ kind: 'tiling', id: tile.id, parentId: room.id });
                  }}>Floor tile area {i + 1}{tile.hidden && ' (hidden)'}</button>)}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
