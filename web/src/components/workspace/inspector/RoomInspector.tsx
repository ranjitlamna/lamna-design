import { useEffect, useRef, useState } from 'react';
import { useDesignMaterials, type DesignMaterial } from '../../../hooks/useMaterials';
import { useOptionalDesignId } from '../dock/DesignContext';
import { toast } from 'sonner';
import { closedRoomBoundary, drawingSetoutDatum, floorFinishFallbackColor, isArcWall, ROOM_CEILING_PAINT_COLOR, servicePointPlate, wallLength, wallPointAtDistance } from '@lamna/parametric';
import { RoomLightingPresetSchema, TileFinishSchema, type Module } from '@lamna/types';
import { autoDimensionRoom, DEFAULT_STYLEPACKS, getStylepack, rectangleLockTargets, roomSheetDims, stylepackModulePatch } from '@lamna/parametric';
import { useDesignStore } from '../../../stores/design.store';
import { useWorkspaceStore } from '../../../stores/workspace.store';
import { Field, TextField, SectionHeader, ToggleField, ColorField, NumberField } from './Field';
import { TrashIcon, HomeIcon, ArrowsPointingOutIcon } from '@heroicons/react/24/outline';
import { newId } from '../../../lib/ids';
import { buildDecorRowAlongLongestWall } from '../../../lib/decorAutoplace';
import { mergeFalseCeiling } from '../../../lib/falseCeilingOps';
import { ROOM_CATEGORIES } from '../../../lib/hierarchyOps';
import { catalogueSampleSize } from '../../../lib/catalogueSample';

export function RoomInspector() {
  const designId = useOptionalDesignId();
  const materials = useDesignMaterials(designId);
  const roomId = useDesignStore((s) => s.selectedRoomId);
  const room = useDesignStore((s) => s.state.rooms.find((r) => r.id === s.selectedRoomId));
  const renameRoom = useDesignStore((s) => s.renameRoom);
  const setDatum = useDesignStore(s => s.setRoomSetoutDatum);
  const removeRoom = useDesignStore((s) => s.removeRoom);
  const setRoomCategory = useDesignStore((s) => s.setRoomCategory);
  const setRoomFloorFinish = useDesignStore((s) => s.setRoomFloorFinish);
  const setRoomFloorFinishRepeat = useDesignStore((s) => s.setRoomFloorFinishRepeat);
  const setRoomFloorFinishSheen = useDesignStore((s) => s.setRoomFloorFinishSheen);
  const setRoomFloorFinishMirror = useDesignStore((s) => s.setRoomFloorFinishMirror);
  const addFloorTiling = useDesignStore((s) => s.addFloorTiling);
  const setRoomWallSkirting = useDesignStore((s) => s.setRoomWallSkirting);
  const setRoomStructurePaint = useDesignStore((s) => s.setRoomStructurePaint);
  const setRoomWindowFrameColor = useDesignStore((s) => s.setRoomWindowFrameColor);
  const setRoomServicePoints = useDesignStore((s) => s.setRoomServicePoints);
  const [serviceWall, setServiceWall] = useState('');
  useEffect(() => setServiceWall(''), [roomId]);
  const setRoomIbl = useDesignStore((s) => s.setRoomIbl);
  const setWallPaint = useDesignStore((s) => s.setWallPaint);
  const setFalseCeiling = useDesignStore((s) => s.setFalseCeiling);
  const replaceRoomLinearDimensions = useDesignStore((s) => s.replaceRoomLinearDimensions);
  const addConstraint = useDesignStore((s) => s.addConstraint);
  const addModule = useDesignStore((s) => s.addModule);
  const select = useWorkspaceStore((s) => s.select);
  const floors = useDesignStore((s) => s.state.floors);
  const activeFloorId = useDesignStore((s) => s.state.activeFloorId);
  const floorSampleRequest = useRef<AbortController | null>(null);
  useEffect(() => () => floorSampleRequest.current?.abort(), [designId, roomId]);

  const readFloorSample = async (id: string, material: DesignMaterial, restore = false) => {
    if (!material.laminateMasterId) return;
    floorSampleRequest.current?.abort();
    const request = new AbortController();
    floorSampleRequest.current = request;
    try {
      const { sampleWidthMm: widthMm, sampleHeightMm: heightMm } =
        await catalogueSampleSize(material.laminateMasterId, request.signal);
      const current = useDesignStore.getState().state.rooms.find(candidate => candidate.id === id);
      if (!request.signal.aborted && current?.floorFinishId === material.id && (restore || !current.floorFinishRepeat)) {
        setRoomFloorFinishRepeat(id, { widthMm, heightMm });
      }
    } catch {
      if (restore && !request.signal.aborted) toast.error('Could not read catalogue sample dimensions.');
    }
  };
  const editFloorSample: typeof setRoomFloorFinishRepeat = (id, repeat) => {
    floorSampleRequest.current?.abort();
    setRoomFloorFinishRepeat(id, repeat);
  };

  const handleAutoDimension = () => {
    if (!room || !roomId) return;
    const dims = autoDimensionRoom(room.walls, room.doors ?? [], room.windows ?? []);
    const next = dims.map((d) => ({ ...d, id: newId('dim') }));
    if (!replaceRoomLinearDimensions(roomId, next)) return;
    if (next.length > 0) {
      toast.success(
        `Applied ${next.length} wall auto-dimension${next.length === 1 ? '' : 's'}`
      );
    } else {
      toast.message('No dimensions generated — add walls first');
    }
  };

  if (!roomId || !room) {
    return <p className="p-4 text-xs text-[color:var(--muted-foreground)]">No room selected.</p>;
  }

  const fc = room.falseCeiling;
  const wallCount = room.walls.length;
  const moduleCount = room.modules.length;
  const doorCount = room.doors?.length ?? 0;
  const windowCount = room.windows?.length ?? 0;
  const floor = floors?.find((f) => f.id === activeFloorId) ?? floors?.[0];
  const sheet = roomSheetDims(room, floor);
  const oakOutline = !room.floorTilings?.length && !room.floorFinishId?.startsWith('lp-') &&
    (!room.floorFinishId || room.floorFinishName?.trim().toLowerCase() === 'natural oak')
    ? closedRoomBoundary(room)
    : null;
  const { datum, datumName } = drawingSetoutDatum(room);
  const floorMaterial = materials.data?.find(material => material.id === room.floorFinishId);

  return (
    <div className="p-3">
      <header className="flex items-center justify-between gap-2 pb-2 border-b border-[color:var(--border)] mb-2">
        <div className="min-w-0">
          <p className="text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)]">Room</p>
          <h3 className="text-sm font-semibold truncate flex items-center gap-1.5">
            <HomeIcon className="size-4 text-[color:var(--primary)]" />
            {room.name}
          </h3>
        </div>
        <button
          type="button"
          onClick={() => {
            if (confirm(`Delete "${room.name}"?`)) {
              removeRoom(roomId);
            }
          }}
          className="rounded-md p-1.5 text-red-600 hover:bg-red-500/10"
          title="Delete room"
          aria-label="Delete room"
        >
          <TrashIcon className="size-4" />
        </button>
      </header>

      <TextField
        label="Name"
        testId="room-name"
        value={room.name}
        onChange={(name) => renameRoom(roomId, name)}
      />

      <SectionHeader title="Settings" />
      <details className="my-2 text-xs">
        <summary className="cursor-pointer">Drawing set-out datum · {datumName}</summary>
        <form key={JSON.stringify([roomId, datumName, datum.x, datum.y])} className="mt-2 grid gap-1" onSubmit={e => {
          e.preventDefault();
          const values = new FormData(e.currentTarget);
          const name = String(values.get('name')).trim();
          if (!name) { toast.error('Enter a site datum name.'); return; }
          setDatum(roomId, { name, position: { x: Number(values.get('x')), y: Number(values.get('y')) } });
        }}>
          <label>Site datum name<input className="ws-input" name="name" required maxLength={64} defaultValue={room.setoutDatum?.name ?? 'Site benchmark'} /></label>
          {(['x','y'] as const).map(axis => <label key={axis}>Datum model {axis.toUpperCase()} (mm)
            <input className="ws-input" name={axis} type="number" required step="any" defaultValue={datum[axis]} /></label>)}
          <button type="submit" className="ws-btn">Apply fixed datum</button>
          {room.setoutDatum && <button type="button" className="ws-btn" onClick={() => setDatum(roomId, undefined)}>Restore automatic datum</button>}
        </form>
      </details>
      <p className="font-mono text-[10px] tabular-nums text-[color:var(--muted-foreground)]" data-testid="room-sheet-dims">
        {Math.round(sheet.widthMm)} × {Math.round(sheet.depthMm)} × {Math.round(sheet.heightMm)} mm centreline
      </p>
      {(() => {
        const locks = rectangleLockTargets(room.walls);
        if (!locks) return null;
        return (
          <>
            <NumberField
              label="Inside width (mm)"
              value={locks.insideWidth} precision={3}
              min={50}
              max={50000}
              step={10}
              onChange={(inside) => {
                addConstraint(roomId, {
                  id: newId('con'),
                  kind: 'lockDim',
                  refs: [locks.widthWallId],
                  value: inside + locks.axisWidth - locks.insideWidth,
                  anchor: 'end',
                });
              }}
            />
            <NumberField
              label="Inside depth (mm)"
              value={locks.insideDepth} precision={3}
              min={50}
              max={50000}
              step={10}
              onChange={(inside) => {
                addConstraint(roomId, {
                  id: newId('con'),
                  kind: 'lockDim',
                  refs: [locks.depthWallId],
                  value: inside + locks.axisDepth - locks.insideDepth,
                  anchor: 'end',
                });
              }}
            />
            <p className="text-[10px] text-[color:var(--muted-foreground)] -mt-1 mb-1">
              Finished faces. A 3600 × 3000 clear room with 150 mm walls uses 3750 × 3150 mm centrelines.
            </p>
          </>
        );
      })()}
      <label className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-0.5">
        Wall skirting
        <select aria-label="Wall skirting" className="ws-input" value={room.wallSkirting?.heightMm ?? 0}
          onChange={e => setRoomWallSkirting(roomId, Number(e.target.value) ? { heightMm: Number(e.target.value), color: room.wallSkirting?.color ?? '#d9d2c6' } : undefined)}>
          <option value={0}>None</option>
          {[...new Set([60,75,100,125,150,room.wallSkirting?.heightMm ?? 0])].filter(Boolean).sort((a,b)=>a-b).map(h =>
            <option key={h} value={h}>{h} mm</option>)}
        </select>
      </label>
      {!!room.wallSkirting?.heightMm && <ColorField label="Skirting colour" value={room.wallSkirting.color}
        onChange={color => setRoomWallSkirting(roomId, { heightMm: room.wallSkirting!.heightMm, color })} />}
      {room.windows?.some(window => !window.hidden) && <>
        <Field label="Window frame finish">
          <select aria-label="Window frame finish" className="ws-input" value={room.windowFrameColor ? 'custom' : 'default'}
            onChange={event => setRoomWindowFrameColor(roomId, event.target.value === 'custom' ? '#515558' : undefined)}>
            <option value="default">Default</option>
            <option value="custom">Custom colour</option>
          </select>
        </Field>
        {room.windowFrameColor && <ColorField label="Window frame colour" value={room.windowFrameColor}
          onChange={color => setRoomWindowFrameColor(roomId, color)} />}
      </>}
      {(room.beams?.some(beam => !beam.hidden) || room.columns?.some(column => !column.hidden)) && (
        <>
          <label className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-0.5">
            Beam and column finish
            <select aria-label="Beam and column finish" className="ws-input"
              value={room.structurePaintColor ? 'paint' : 'default'}
              onChange={event => setRoomStructurePaint(roomId,
                event.target.value === 'paint' ? ROOM_CEILING_PAINT_COLOR : undefined)}>
              <option value="default">Default grey</option>
              <option value="paint">Paint</option>
            </select>
          </label>
          {room.structurePaintColor && <ColorField label="Beam and column paint" value={room.structurePaintColor}
            onChange={color => setRoomStructurePaint(roomId, color)} />}
        </>
      )}
      <label className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-0.5">
        Floor material
        <select className="ws-input" aria-label="Floor material" value={room.floorFinishId ?? ''} onChange={event => {
          const material = materials.data?.find(m => m.id === event.target.value);
          floorSampleRequest.current?.abort();
          setRoomFloorFinish(roomId, material?.id, material?.name);
          if (material) void readFloorSample(roomId, material);
        }}>
          <option value="">Room default</option>
          {room.floorFinishId && !materials.data?.some(m => m.id === room.floorFinishId) &&
            <option value={room.floorFinishId}>{room.floorFinishName ?? room.floorFinishId}</option>}
          {materials.data?.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
      </label>
      <TextField
        label="Floor finish id"
        testId="room-floor-finish"
        value={room.floorFinishId ?? ''}
        onChange={(id) => {
          floorSampleRequest.current?.abort();
          setRoomFloorFinish(roomId, id.trim() || undefined);
        }}
        placeholder="mat-…"
      />
      {oakOutline && oakOutline.length >= 3 && oakOutline.length <= 64 &&
        <button className="ws-btn" type="button" onClick={() => {
          const polygon = oakOutline.map(([x, y]) => ({ x, y }));
          const id = newId('tile');
          addFloorTiling(roomId, {
            id,
            polygon,
            origin: polygon[0],
            pattern: 'running-bond',
            surfaceMaterial: 'natural-oak',
            tileWidth: 1200,
            tileHeight: 180,
            grout: 0.8,
            groutColor: '#493525',
            color: floorFinishFallbackColor('Natural Oak'),
            finish: 'matte',
          });
          select({ kind: 'tiling', id, parentId: roomId });
        }}>Add oak plank layout</button>}
      {room.floorFinishId && <>
        <label className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-0.5">
          Continuous floor sheen
          <select className="ws-input" aria-label="Continuous floor sheen" value={room.floorFinishSheen ?? ''} onChange={event =>
            setRoomFloorFinishSheen(roomId, TileFinishSchema.safeParse(event.currentTarget.value).data)}>
            <option value="">Material default</option>
            <option value="matte">Matte</option>
            <option value="satin">Satin</option>
            <option value="polished">Polished</option>
          </select>
        </label>
        <NumberField label="Floor sample width" min={50} max={10000}
          value={room.floorFinishRepeat?.widthMm ?? 1000}
          onChange={widthMm => editFloorSample(roomId, { widthMm, heightMm: room.floorFinishRepeat?.heightMm ?? 1000 })} />
        <NumberField label="Floor sample height" min={50} max={10000}
          value={room.floorFinishRepeat?.heightMm ?? 1000}
          onChange={heightMm => editFloorSample(roomId, { widthMm: room.floorFinishRepeat?.widthMm ?? 1000, heightMm })} />
        {floorMaterial?.laminateMasterId ? <button className="ws-btn" type="button"
          onClick={() => void readFloorSample(roomId, floorMaterial, true)}>Use catalogue sample size</button>
          : room.floorFinishRepeat && <button className="ws-btn" type="button"
            onClick={() => editFloorSample(roomId, undefined)}>Reset floor sample size</button>}
        {(room.floorFinishMirror || materials.data?.some(m => m.id === room.floorFinishId && (m.pbr?.albedo || m.laminateMasterId))) &&
          <ToggleField label="Mirror floor texture repeats" testId="room-floor-mirror" value={!!room.floorFinishMirror}
            onChange={mirror => setRoomFloorFinishMirror(roomId, mirror)} />}
      </>}
      <label className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-0.5">
        <span className="text-[11px] text-[color:var(--muted-foreground)]">Category</span>
        <select
          data-testid="room-category"
          value={room.category ?? ''}
          onChange={(e) =>
            setRoomCategory(roomId, (e.target.value || undefined) as (typeof ROOM_CATEGORIES)[number] | undefined)
          }
          className="ws-input h-7 text-[11px] w-[112px]"
        >
          <option value="">(none)</option>
          {ROOM_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </label>
      <label className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-0.5">
        <span className="text-[11px] text-[color:var(--muted-foreground)]">Preview lighting</span>
        <select aria-label="Preview lighting" className="ws-input h-7 text-[11px] w-[112px]" value={room.ibl?.presetOverride ?? ''}
          onChange={e => setRoomIbl(roomId, { ...room.ibl,
            presetOverride: e.target.value ? RoomLightingPresetSchema.parse(e.target.value) : undefined })}>
          <option value="">Room default</option>
          {RoomLightingPresetSchema.options.map(preset =>
            <option key={preset} value={preset}>{preset[0]!.toUpperCase() + preset.slice(1)}</option>)}
        </select>
      </label>
      <NumberField
        label="IBL intensity"
        value={room.ibl?.intensity ?? 1}
        onChange={(intensity) => setRoomIbl(roomId, { ...(room.ibl ?? {}), intensity })}
        min={0}
        max={3}
        step={0.1}
        unit=""
      />
      <ColorField
        label="Wall paint (all)"
        value={room.wallTreatments?.find((t) => t.paintColor)?.paintColor ?? '#e2e8f0'}
        onChange={(c) => {
          for (const w of room.walls) setWallPaint(roomId, w.id, c);
        }}
      />

      <SectionHeader title="Contents" />
      <div className="grid grid-cols-2 gap-2 my-2">
        <Stat label="Walls" value={wallCount} onClick={() => wallCount > 0 && select({ kind: 'wall', id: room.walls[0].id, parentId: roomId })} />
        <Stat label="Modules" value={moduleCount} />
        <Stat label="Doors" value={doorCount} onClick={() => doorCount > 0 && select({ kind: 'door', id: room.doors![0].id, parentId: roomId })} />
        <Stat label="Windows" value={windowCount} onClick={() => windowCount > 0 && select({ kind: 'window', id: room.windows![0].id, parentId: roomId })} />
      </div>

      <SectionHeader title="Annotations" />
      <button
        type="button"
        onClick={handleAutoDimension}
        className="my-1 inline-flex w-full items-center justify-center gap-1 rounded-md border border-[color:var(--border)] bg-[color:var(--card)] px-2 py-1.5 text-[11px] font-medium hover:bg-[color:var(--muted)]"
        title="Refresh wall and opening dimensions while keeping site measurements and notes"
      >
        <ArrowsPointingOutIcon className="size-3.5" />
        Auto-dimension walls
      </button>

      <SectionHeader title="Stylepack" />
      <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug -mt-1 mb-1">
        Curated palette + carcass material; runs the same open-bay autoplace with pack dimensions.
      </p>
      <div className="flex flex-wrap gap-1 mb-2">
        {DEFAULT_STYLEPACKS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => {
              if (!room || !roomId) return;
              const sp = getStylepack(p.id);
              if (!sp) return;
              const specs = buildDecorRowAlongLongestWall(room, {
                count: sp.openBayCount,
                width: sp.defaultWidth,
                depth: sp.defaultDepth,
                height: sp.defaultHeight,
              });
              if (specs.length === 0) {
                toast.message('No suitable wall for a style row — add longer walls first.');
                return;
              }
              const patch = stylepackModulePatch(sp);
              for (const s of specs) {
                const full = { ...s, ...patch } as Omit<Module, 'id'>;
                addModule(roomId, { ...full, id: newId('mod') });
              }
              toast.success(`Applied “${sp.name}” (${specs.length} bays)`);
            }}
            className="text-[10px] rounded border border-[color:var(--border)] px-2 py-1 hover:bg-[color:var(--muted)]"
            title={p.palette.join(' · ')}
          >
            {p.name}
          </button>
        ))}
      </div>

      <SectionHeader title="Decor (beta)" />
      <button
        type="button"
        onClick={() => {
          if (!room || !roomId) return;
          const specs = buildDecorRowAlongLongestWall(room, { count: 3 });
          if (specs.length === 0) {
            toast.message('No suitable wall for a decor row — add longer walls first.');
            return;
          }
          for (const s of specs) {
            addModule(roomId, { ...s, id: newId('mod') });
          }
          toast.success(`Placed ${specs.length} open bays along the longest wall`);
        }}
        className="my-1 inline-flex w-full items-center justify-center gap-1 rounded-md border border-dashed border-amber-500/50 bg-amber-500/5 px-2 py-1.5 text-[11px] font-medium text-amber-900 dark:text-amber-200 hover:bg-amber-500/10"
        title="T-B3: rule-based row of shallow display modules using the placement solver"
      >
        Suggest decor row (longest wall)
      </button>

      <SectionHeader title="Service points" />
      <form className="grid gap-1" data-testid="service-point-form" onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const note = String(data.get('note') ?? '').trim();
        const wall = room.walls.find(w => w.id === serviceWall);
        const offset = Number(data.get('offset'));
        if (wall && (!Number.isFinite(offset) || offset < 0 || offset > wallLength(wall))) {
          toast.error('Enter a distance along the selected wall.');
          return;
        }
        const position = wall ? wallPointAtDistance(wall, offset) : { x: 0, y: 0 };
        const point = {
          id: newId('sp'),
          kind: String(data.get('kind') ?? 'socket') as 'socket' | 'switch' | 'data',
          x: position.x,
          y: position.y,
          heightAboveFinishedFloorMm: Number(data.get('height') ?? 300),
          ...(wall && { wallId: wall.id }),
          ...(note ? { note } : {}),
        };
        if (wall && !servicePointPlate(room, wall, point).length) {
          toast.error('Choose an area of solid wall where the plate fits.');
          return;
        }
        setRoomServicePoints(roomId, [...(room.servicePoints ?? []), point]);
        event.currentTarget.reset();
        setServiceWall('');
      }}>
        <label className="text-[11px]">Kind
          <select name="kind" className="ws-input w-full" aria-label="Service kind">
            <option value="socket">socket</option>
            <option value="switch">switch</option>
            <option value="data">data</option>
          </select>
        </label>
        <label className="text-[11px]">Height above finished floor (mm)
          <input name="height" type="number" min="0" max="5000" step="any" required defaultValue={300} className="ws-input w-full" aria-label="Service height" />
        </label>
        <label className="text-[11px]">Wall
          <select className="ws-input w-full" aria-label="Service wall" value={serviceWall} onChange={event => setServiceWall(event.target.value)}>
            <option value="">Drawing note only</option>
            {room.walls.map((wall, index) => !wall.hidden && !isArcWall(wall) &&
              <option key={wall.id} value={wall.id}>Wall {index + 1}</option>)}
          </select>
        </label>
        {serviceWall && <label className="text-[11px]">Distance from wall start (mm)
          <input name="offset" type="number" min="0" step="any" required className="ws-input w-full" aria-label="Service distance from wall start" />
        </label>}
        <label className="text-[11px]">Note
          <input name="note" maxLength={240} className="ws-input w-full" aria-label="Service note" />
        </label>
        <button type="submit" className="ws-button" disabled={(room.servicePoints?.length ?? 0) >= 200}>Add service point</button>
      </form>
      {(room.servicePoints ?? []).map(point => (
        <div key={point.id} className="flex items-start justify-between gap-2 text-[11px]">
          <span className="min-w-0 break-words">{point.kind} at {point.heightAboveFinishedFloorMm} mm{point.note ? `. ${point.note}` : ''}</span>
          <button type="button" className="shrink-0" aria-label={`Remove ${point.kind} service point`}
            onClick={() => setRoomServicePoints(roomId, (room.servicePoints ?? []).filter(current => current.id !== point.id))}>
            Remove
          </button>
        </div>
      ))}

      <SectionHeader title="False ceiling" />
      <ToggleField
        label="Enabled"
        testId="false-ceiling-enabled"
        value={!!fc?.enabled}
        onChange={enabled => setFalseCeiling(roomId, mergeFalseCeiling(fc, { enabled }))}
      />
      {!!fc?.enabled && (
        <button
          type="button"
          data-testid="false-ceiling-edit"
          onClick={() => select({ kind: 'falseCeiling', id: roomId, parentId: roomId })}
          className="my-1 inline-flex w-full items-center justify-center gap-1 rounded-md border border-[color:var(--border)] bg-[color:var(--card)] px-2 py-1.5 text-[11px] font-medium hover:bg-[color:var(--muted)]"
        >
          Edit polygon &amp; cove
        </button>
      )}
    </div>
  );
}

function Stat({
  label,
  value,
  onClick,
}: {
  label: string;
  value: number;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className="flex flex-col items-start rounded-md border border-[color:var(--border)] bg-[color:var(--background)] px-2 py-1.5 text-left disabled:cursor-default hover:border-[color:var(--primary)] disabled:hover:border-[color:var(--border)]"
    >
      <span className="text-[10px] uppercase text-[color:var(--muted-foreground)]">{label}</span>
      <span className="text-sm font-semibold tabular-nums">{value}</span>
    </button>
  );
}
