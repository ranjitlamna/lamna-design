import { useState } from 'react';
import { BuildingOffice2Icon, PlusIcon, TrashIcon } from '@heroicons/react/24/outline';
import { useDesignStore } from '../../../stores/design.store';
import { newId } from '../../../lib/ids';
import { DEFAULT_SLAB_MATERIAL, DEFAULT_SLAB_THICKNESS_MM, mergeFloorSlab } from '../../../lib/hierarchyOps';

/**
 * Multi-floor switcher. When `state.floors` is undefined we show a "Create
 * first floor" CTA which migrates the existing top-level rooms into a Ground
 * floor. Each floor entry is clickable to switch (snapshots are auto-handled
 * inside the design store).
 */
export function FloorsPanel() {
  const floors = useDesignStore((s) => s.state.floors);
  const activeFloorId = useDesignStore((s) => s.state.activeFloorId);
  const addFloor = useDesignStore((s) => s.addFloor);
  const removeFloor = useDesignStore((s) => s.removeFloor);
  const renameFloor = useDesignStore((s) => s.renameFloor);
  const setActive = useDesignStore((s) => s.setActiveFloor);
  const setFloorSlab = useDesignStore((s) => s.setFloorSlab);
  const updateFloor = useDesignStore((s) => s.updateFloor);
  const [editing, setEditing] = useState<string | null>(null);

  const onAdd = () => {
    const next = (floors?.length ?? 1) + 1;
    addFloor({
      id: newId('floor'),
      name: `Floor ${next}`,
      elevation: (floors?.length ?? 0) * 3000,
      height: 2700,
      rooms: [],
    });
  };

  const active = floors?.find((f) => f.id === activeFloorId) ?? floors?.[0];
  const slabFloorId = active?.id ?? 'floor-ground';
  const slab = active?.slab;
  const height = active?.height ?? 2700;

  const slabFields = (
    <div className="px-3 py-2 border-t border-[color:var(--border)] space-y-1.5" data-testid="floor-settings">
      <div className="text-[10px] font-semibold uppercase tracking-wide text-[color:var(--muted-foreground)]">
        Floor settings
      </div>
      <label className="flex items-center justify-between gap-2 text-[11px]">
        <span>Slab mm</span>
        <input
          data-testid="floor-slab-thickness"
          type="number"
          min={50}
          max={600}
          step={10}
          value={slab?.thickness ?? DEFAULT_SLAB_THICKNESS_MM}
          onChange={(e) =>
            setFloorSlab(
              slabFloorId,
              mergeFloorSlab(slab, { thickness: Number(e.target.value) || DEFAULT_SLAB_THICKNESS_MM })
            )
          }
          className="ws-input h-6 w-20 text-right tabular-nums"
        />
      </label>
      <label className="flex items-center justify-between gap-2 text-[11px]">
        <span>Material</span>
        <input
          data-testid="floor-slab-material"
          type="text"
          value={slab?.material ?? DEFAULT_SLAB_MATERIAL}
          onChange={(e) =>
            setFloorSlab(slabFloorId, mergeFloorSlab(slab, { material: e.target.value || DEFAULT_SLAB_MATERIAL }))
          }
          className="ws-input h-6 w-28"
        />
      </label>
      <label className="flex items-center justify-between gap-2 text-[11px]">
        <span>Height mm</span>
        <input
          data-testid="floor-height"
          type="number"
          min={2000}
          max={6000}
          step={50}
          value={height}
          onChange={(e) => updateFloor(slabFloorId, { height: Number(e.target.value) || 2700 })}
          className="ws-input h-6 w-20 text-right tabular-nums"
        />
      </label>
      <label className="flex items-center justify-between gap-2 text-[11px]">
        <span>Elevation mm</span>
        <input
          data-testid="floor-elevation"
          type="number"
          min={-100000}
          max={100000}
          step={50}
          value={active?.elevation ?? 0}
          onChange={(e) => updateFloor(slabFloorId, { elevation: Number(e.target.value) || 0 })}
          className="ws-input h-6 w-20 text-right tabular-nums"
        />
      </label>
      <label className="flex flex-col gap-1 text-[11px]">
        <span>Base shape JSON</span>
        <textarea
          data-testid="floor-base-shape"
          rows={2}
          defaultValue={active?.baseShape ? JSON.stringify(active.baseShape) : ''}
          key={`${slabFloorId}-${active?.baseShape?.length ?? 0}`}
          placeholder='[{"x":0,"y":0},{"x":4000,"y":0},{"x":4000,"y":3000}]'
          onBlur={(e) => {
            const raw = e.target.value.trim();
            if (!raw) {
              updateFloor(slabFloorId, { baseShape: undefined });
              return;
            }
            try {
              const parsed = JSON.parse(raw) as unknown;
              if (!Array.isArray(parsed) || parsed.length < 3) throw new Error('need 3+ points');
              const pts = parsed.map((p) => {
                const pt = p as { x?: unknown; y?: unknown };
                const x = Number(pt.x);
                const y = Number(pt.y);
                if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('xy');
                return { x, y };
              });
              updateFloor(slabFloorId, { baseShape: pts });
            } catch {
              e.target.value = active?.baseShape ? JSON.stringify(active.baseShape) : '';
            }
          }}
          className="ws-input min-h-[2.5rem] w-full font-mono text-[10px]"
        />
      </label>
    </div>
  );

  if (!floors || floors.length === 0) {
    return (
      <div className="p-3 space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold">
          <BuildingOffice2Icon className="size-3.5" />
          Floors
        </div>
        <p className="text-[10px] text-[color:var(--muted-foreground)]">
          Single-floor mode. Create a second floor to enable stacking. Slab still applies to the ground floor.
        </p>
        <button
          type="button"
          onClick={onAdd}
          className="inline-flex items-center gap-1 rounded-md border border-[color:var(--border)] px-2 py-1 text-[11px] font-medium hover:bg-[color:var(--muted)]"
        >
          <PlusIcon className="size-3" />
          Add floor
        </button>
        {slabFields}
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col">
      <div className="border-b border-[color:var(--border)] px-3 py-2 flex items-center gap-2">
        <BuildingOffice2Icon className="size-3.5" />
        <span className="text-xs font-semibold">Floors</span>
        <button
          type="button"
          onClick={onAdd}
          className="ml-auto inline-flex items-center gap-1 rounded-md border border-[color:var(--border)] px-1.5 py-0.5 text-[10px] hover:bg-[color:var(--background)]"
          title="Add floor"
        >
          <PlusIcon className="size-3" />
          Add
        </button>
      </div>
      <ul className="flex-1 overflow-auto divide-y divide-[color:var(--border)]">
        {[...floors]
          .sort((a, b) => b.elevation - a.elevation)
          .map((f) => {
            const isActive = f.id === activeFloorId;
            const isEditing = editing === f.id;
            return (
              <li
                key={f.id}
                className={`px-3 py-2 flex items-center gap-2 cursor-pointer ${
                  isActive ? 'bg-[color:var(--muted)]' : 'hover:bg-[color:var(--muted)]'
                }`}
                onClick={() => !isEditing && setActive(f.id)}
              >
                <div className="flex-1 min-w-0">
                  {isEditing ? (
                    <input
                      autoFocus
                      defaultValue={f.name}
                      onBlur={(e) => {
                        renameFloor(f.id, e.currentTarget.value || f.name);
                        setEditing(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur();
                        if (e.key === 'Escape') setEditing(null);
                      }}
                      className="ws-input h-6 text-xs"
                    />
                  ) : (
                    <div
                      className="text-xs font-medium truncate"
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setEditing(f.id);
                      }}
                      title="Double-click to rename"
                    >
                      {f.name}
                    </div>
                  )}
                  <div className="text-[10px] text-[color:var(--muted-foreground)] tabular-nums">
                    +{f.elevation}mm · {f.rooms.length} rooms
                  </div>
                </div>
                {floors.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (confirm(`Delete ${f.name}? Its rooms will be lost.`)) removeFloor(f.id);
                    }}
                    className="text-[color:var(--muted-foreground)] hover:text-red-600"
                    title="Delete floor"
                  >
                    <TrashIcon className="size-3.5" />
                  </button>
                )}
              </li>
            );
          })}
      </ul>
      {slabFields}
    </div>
  );
}
