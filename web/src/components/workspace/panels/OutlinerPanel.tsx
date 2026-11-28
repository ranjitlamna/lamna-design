import { useCatalog } from '../../../hooks/useCatalog';
import { useMemo } from 'react';
import { ChevronDownIcon, ChevronRightIcon } from '@heroicons/react/24/outline';
import { useState } from 'react';
import { useDesignStore } from '../../../stores/design.store';
import { useWorkspaceStore } from '../../../stores/workspace.store';
import { boundsForModule } from '../../../lib/planBounds';
import { planEntityKey } from '../../../lib/planEntityHide';
import { moduleDisplayName } from '../../../lib/moduleDisplayName';
import { snapshotFurnitureModel, placedFurnitureModel, furnishingMark, sectionalKind, drawingUnitLabel, drawingUnitNumbers } from '@lamna/parametric';
import { HatchPatternSchema, type DraftPolyline } from '@lamna/types';
import { ColorField, Field, NumberField } from '../inspector/Field';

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
    <div className="p-1 text-[11px] max-h-[320px] overflow-y-auto">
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
                      const name = entry?.name ?? item.catalogItemId;
                      const updateFinish = (patch: { finishReference?: string; tint?: string }) =>
                        useDesignStore.getState().updateDecor(room.id, item.id, patch);
                      return <details key={item.id} className="ml-2">
                        <summary className="cursor-pointer">{item.drawingNumber && furnishingMark(item.drawingPrefix, item.drawingNumber) + ' · '}{name} · {item.position.x}, {item.position.y} mm</summary>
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
                        <NumberField label="Rotation" unit="°" value={item.orientation} min={-360} max={360} reviewSharedChanges
                          onChange={orientation => useDesignStore.getState().updateDecor(room.id, item.id, { orientation })} />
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
                        {item.catalogModel?.modelUrl && <p>Supplier model uses its authored materials.</p>}
                        {!!item.catalogModel?.variants?.length && <Field label="Supplier finish">
                          <select aria-label="Supplier finish" className="ws-input" value={item.supplierVariant ?? ''}
                            onChange={e => useDesignStore.getState().updateDecor(room.id, item.id, { supplierVariant: e.target.value || undefined })}>
                            <option value="">Original finish</option>
                            {item.catalogModel.variants.map(v => <option key={v} value={v}>{v}</option>)}
                          </select>
                        </Field>}
                        {!item.catalogModel?.modelUrl && entry?.decorKind === 'sofa' && <Field label="Upholstery">
                          <select aria-label="Upholstery" className="ws-input" value={item.upholstery ?? 'woven'}
                            onChange={e => useDesignStore.getState().updateDecor(room.id, item.id, {
                              upholstery: e.target.value === 'velvet' ? 'velvet' : e.target.value === 'leather' ? 'leather' : 'woven',
                            })}>
                            <option value="woven">Woven fabric</option><option value="leather">Leather</option><option value="velvet">Velvet</option>
                          </select>
                        </Field>}
                        {sectionalKind(item.catalogItemId) === 'L' && <Field label="Chaise side facing sofa">
                          <select className="ws-input" value={item.chaiseSide ?? 'left'} onChange={e =>
                            useDesignStore.getState().updateDecor(room.id, item.id, { chaiseSide: e.target.value === 'right' ? 'right' : 'left' })}>
                            <option value="left">Left</option><option value="right">Right</option>
                          </select>
                        </Field>}
                        <Field label="Finish reference">
                          <input className="ws-input" value={item.finishReference ?? ''} maxLength={160}
                            placeholder="Supplier / sample code" onChange={e => updateFinish({ finishReference: e.target.value || undefined })} />
                        </Field>
                        {!item.catalogModel?.modelUrl && entry?.decorKind && ['sofa','bed','chair','dining','art','rug'].includes(entry.decorKind) && <>
                          <ColorField label="Finish colour" value={item.tint ?? (['chair','dining'].includes(entry.decorKind) ? '#7c5a3a' : '#94a3b8')}
                            onChange={tint => updateFinish({ tint })} />
                          {item.tint && <button type="button" className="ws-btn" onClick={() => updateFinish({ tint: undefined })}>Use catalogue colour</button>}
                        </>}
                        <button type="button" className="ws-btn" aria-label={'Remove ' + name}
                          onClick={() => useDesignStore.getState().removeDecor(room.id, item.id)}>Remove</button>
                      </details>;
                    })}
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
