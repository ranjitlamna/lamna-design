import { useState } from 'react';
import { BuildingOffice2Icon, PlusIcon, TrashIcon } from '@heroicons/react/24/outline';
import { useDesignStore } from '../../../stores/design.store';
import { newId } from '../../../lib/ids';

/**
 * Site-level building switcher. Sits above `FloorsPanel` in the multi-floor
 * hierarchy: World → Building → Floor → Room. Adding the first building
 * migrates the design's existing floors into a default "Main Building"; the
 * panel hides itself entirely until the user opts in (single-building case
 * stays clutter-free).
 */
export function BuildingsPanel() {
  const buildings = useDesignStore((s) => s.state.buildings);
  const activeId = useDesignStore((s) => s.state.activeBuildingId);
  const addBuilding = useDesignStore((s) => s.addBuilding);
  const removeBuilding = useDesignStore((s) => s.removeBuilding);
  const renameBuilding = useDesignStore((s) => s.renameBuilding);
  const setActive = useDesignStore((s) => s.setActiveBuilding);
  const updateBuilding = useDesignStore((s) => s.updateBuilding);
  const cloneBuilding = useDesignStore((s) => s.cloneBuilding);
  const [editing, setEditing] = useState<string | null>(null);

  const onAdd = () => {
    const idx = (buildings?.length ?? 0) + 1;
    addBuilding({
      id: newId('bldg'),
      name: `Building ${String.fromCharCode(64 + idx)}`,
      floors: [
        { id: newId('floor'), name: 'Ground', elevation: 0, height: 2700, rooms: [] },
      ],
    });
  };

  if (!buildings || buildings.length === 0) {
    return (
      <div className="p-3 space-y-2 text-xs">
        <div className="flex items-center gap-1.5 font-semibold">
          <BuildingOffice2Icon className="size-3.5" />
          Buildings
        </div>
        <p className="text-[10px] text-[color:var(--muted-foreground)]">
          Single-building mode. Add a second building to manage a campus or
          duplex (existing floors migrate into Building A automatically).
        </p>
        <button
          type="button"
          onClick={onAdd}
          className="inline-flex items-center gap-1 rounded-md border border-[color:var(--border)] px-2 py-1 text-[11px] font-medium hover:bg-[color:var(--muted)]"
        >
          <PlusIcon className="size-3" />
          Add building
        </button>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col">
      <div className="border-b border-[color:var(--border)] px-3 py-2 flex items-center gap-2">
        <BuildingOffice2Icon className="size-3.5" />
        <span className="text-xs font-semibold">Buildings</span>
        <button
          type="button"
          onClick={onAdd}
          className="ml-auto inline-flex items-center gap-1 rounded-md border border-[color:var(--border)] px-1.5 py-0.5 text-[10px] hover:bg-[color:var(--background)]"
          title="Add building"
        >
          <PlusIcon className="size-3" />
          Add
        </button>
      </div>
      <ul className="flex-1 overflow-auto divide-y divide-[color:var(--border)]">
        {buildings.map((b) => {
          const isActive = b.id === activeId;
          const isEditing = editing === b.id;
          return (
            <li
              key={b.id}
              className={`px-3 py-2 flex items-center gap-2 cursor-pointer ${
                isActive ? 'bg-[color:var(--muted)]' : 'hover:bg-[color:var(--muted)]'
              }`}
              onClick={() => !isEditing && setActive(b.id)}
            >
              <div className="flex-1 min-w-0">
                {isEditing ? (
                  <input
                    autoFocus
                    defaultValue={b.name}
                    onBlur={(e) => {
                      renameBuilding(b.id, e.currentTarget.value || b.name);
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
                      setEditing(b.id);
                    }}
                    title="Double-click to rename"
                  >
                    {b.name}
                  </div>
                )}
                <div className="text-[10px] text-[color:var(--muted-foreground)] tabular-nums">
                  {b.floors.length} floor{b.floors.length === 1 ? '' : 's'}
                </div>
              </div>
              {buildings.length > 1 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (confirm(`Delete ${b.name}? Its floors will be lost.`)) removeBuilding(b.id);
                  }}
                  className="text-[color:var(--muted-foreground)] hover:text-red-600"
                  title="Delete building"
                >
                  <TrashIcon className="size-3.5" />
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {activeId && (
        <BuildingPose
          buildingId={activeId}
          originX={buildings.find((b) => b.id === activeId)?.origin?.x ?? 0}
          originY={buildings.find((b) => b.id === activeId)?.origin?.y ?? 0}
          rotationDeg={buildings.find((b) => b.id === activeId)?.rotationDeg ?? 0}
          onPatch={(patch) => updateBuilding(activeId, patch)}
          onClone={() => cloneBuilding(activeId)}
        />
      )}
    </div>
  );
}

function BuildingPose({
  buildingId,
  originX,
  originY,
  rotationDeg,
  onPatch,
  onClone,
}: {
  buildingId: string;
  originX: number;
  originY: number;
  rotationDeg: number;
  onPatch: (patch: { origin?: { x: number; y: number }; rotationDeg?: number }) => void;
  onClone: () => void;
}) {
  return (
    <div className="px-3 py-2 border-t border-[color:var(--border)] space-y-1.5" data-testid="building-settings">
      <div className="text-[10px] font-semibold uppercase tracking-wide text-[color:var(--muted-foreground)]">
        Move / rotate
      </div>
      <label className="flex items-center justify-between gap-2 text-[11px]">
        <span>Origin X</span>
        <input
          data-testid="building-origin-x"
          type="number"
          step={100}
          value={originX}
          onChange={(e) => onPatch({ origin: { x: Number(e.target.value) || 0, y: originY } })}
          className="ws-input h-6 w-24 text-right tabular-nums"
        />
      </label>
      <label className="flex items-center justify-between gap-2 text-[11px]">
        <span>Origin Y</span>
        <input
          data-testid="building-origin-y"
          type="number"
          step={100}
          value={originY}
          onChange={(e) => onPatch({ origin: { x: originX, y: Number(e.target.value) || 0 } })}
          className="ws-input h-6 w-24 text-right tabular-nums"
        />
      </label>
      <label className="flex items-center justify-between gap-2 text-[11px]">
        <span>Rotation °</span>
        <input
          data-testid="building-rotation"
          type="number"
          min={-180}
          max={180}
          step={1}
          value={rotationDeg}
          onChange={(e) => onPatch({ rotationDeg: Number(e.target.value) || 0 })}
          className="ws-input h-6 w-24 text-right tabular-nums"
        />
      </label>
      <button
        type="button"
        data-testid="building-clone"
        onClick={onClone}
        className="inline-flex w-full items-center justify-center gap-1 rounded-md border border-[color:var(--border)] px-2 py-1 text-[11px] font-medium hover:bg-[color:var(--muted)]"
      >
        Clone building
      </button>
      <span className="sr-only">{buildingId}</span>
    </div>
  );
}
