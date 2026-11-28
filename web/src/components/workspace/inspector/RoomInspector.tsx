import { useDesignMaterials } from '../../../hooks/useMaterials';
import { useOptionalDesignId } from '../dock/DesignContext';
import { toast } from 'sonner';
import { drawingSetoutDatum } from '@lamna/parametric';
import { RoomLightingPresetSchema, type Module } from '@lamna/types';
import { autoDimensionRoom, DEFAULT_STYLEPACKS, getStylepack, rectangleLockTargets, roomSheetDims, stylepackModulePatch } from '@lamna/parametric';
import { useDesignStore } from '../../../stores/design.store';
import { useWorkspaceStore } from '../../../stores/workspace.store';
import { TextField, SectionHeader, ToggleField, ColorField, NumberField } from './Field';
import { TrashIcon, HomeIcon, ArrowsPointingOutIcon } from '@heroicons/react/24/outline';
import { newId } from '../../../lib/ids';
import { buildDecorRowAlongLongestWall } from '../../../lib/decorAutoplace';
import { mergeFalseCeiling } from '../../../lib/falseCeilingOps';
import { ROOM_CATEGORIES } from '../../../lib/hierarchyOps';

export function RoomInspector() {
  const materials = useDesignMaterials(useOptionalDesignId());
  const roomId = useDesignStore((s) => s.selectedRoomId);
  const room = useDesignStore((s) => s.state.rooms.find((r) => r.id === s.selectedRoomId));
  const renameRoom = useDesignStore((s) => s.renameRoom);
  const setDatum = useDesignStore(s => s.setRoomSetoutDatum);
  const removeRoom = useDesignStore((s) => s.removeRoom);
  const setRoomCategory = useDesignStore((s) => s.setRoomCategory);
  const setRoomFloorFinish = useDesignStore((s) => s.setRoomFloorFinish);
  const setRoomServicePoints = useDesignStore((s) => s.setRoomServicePoints);
  const setRoomIbl = useDesignStore((s) => s.setRoomIbl);
  const setWallPaint = useDesignStore((s) => s.setWallPaint);
  const setFalseCeiling = useDesignStore((s) => s.setFalseCeiling);
  const replaceRoomLinearDimensions = useDesignStore((s) => s.replaceRoomLinearDimensions);
  const addConstraint = useDesignStore((s) => s.addConstraint);
  const addModule = useDesignStore((s) => s.addModule);
  const select = useWorkspaceStore((s) => s.select);
  const floors = useDesignStore((s) => s.state.floors);
  const activeFloorId = useDesignStore((s) => s.state.activeFloorId);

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
  const { datum, datumName } = drawingSetoutDatum(room);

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
        Floor material
        <select className="ws-input" aria-label="Floor material" value={room.floorFinishId ?? ''} onChange={event => {
          const material = materials.data?.find(m => m.id === event.target.value);
          setRoomFloorFinish(roomId, material?.id, material?.name);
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
        onChange={(id) => setRoomFloorFinish(roomId, id.trim() || undefined)}
        placeholder="mat-…"
      />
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
        setRoomServicePoints(roomId, [...(room.servicePoints ?? []), {
          id: newId('sp'),
          kind: String(data.get('kind') ?? 'socket') as 'socket' | 'switch' | 'data',
          x: 0,
          y: 0,
          heightAboveFinishedFloorMm: Number(data.get('height') ?? 300),
          ...(note ? { note } : {}),
        }]);
        event.currentTarget.reset();
      }}>
        <label className="text-[11px]">Kind
          <select name="kind" className="ws-input w-full" aria-label="Service kind">
            <option value="socket">socket</option>
            <option value="switch">switch</option>
            <option value="data">data</option>
          </select>
        </label>
        <label className="text-[11px]">Height above finished floor (mm)
          <input name="height" type="number" min="0" max="5000" defaultValue={300} className="ws-input w-full" aria-label="Service height" />
        </label>
        <label className="text-[11px]">Note
          <input name="note" maxLength={240} className="ws-input w-full" aria-label="Service note" />
        </label>
        <button type="submit" className="ws-button">Add service point</button>
      </form>
      {(room.servicePoints ?? []).map(point => (
        <p key={point.id} className="text-[11px]">{point.kind} {point.id} at {point.heightAboveFinishedFloorMm} mm{point.note ? `. ${point.note}` : ''}</p>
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
