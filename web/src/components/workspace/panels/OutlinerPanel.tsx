import { useMemo } from 'react';
import { ChevronDownIcon, ChevronRightIcon } from '@heroicons/react/24/outline';
import { useState } from 'react';
import { useDesignStore } from '../../../stores/design.store';
import { useWorkspaceStore } from '../../../stores/workspace.store';
import { boundsForModule } from '../../../lib/planBounds';
import { planEntityKey } from '../../../lib/planEntityHide';
import { moduleDisplayName } from '../../../lib/moduleDisplayName';

function ModuleRow({
  roomId,
  moduleId,
  label,
  depth,
}: {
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
    selectRoom(roomId);
    selectModule(moduleId);
    select({ kind: 'module', id: moduleId, parentId: roomId });
    const room = useDesignStore.getState().state.rooms.find((r) => r.id === roomId);
    const mod = room?.modules.find((m) => m.id === moduleId);
    if (mod) requestZoomExtents(boundsForModule(mod));
  };

  const onIsolate = () => {
    selectRoom(roomId);
    isolatePlanSelection(roomId, [planEntityKey('module', moduleId, roomId)]);
    onSelect();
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
        <span className="truncate">{label}</span>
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
export function OutlinerPanel() {
  const state = useDesignStore((s) => s.state);
  const [openRooms, setOpenRooms] = useState<Set<string>>(() => new Set(state.rooms.map((r) => r.id)));

  const floors = useMemo(() => {
    const items: Array<{ id: string; label: string; rooms: typeof state.rooms }> = [];
    if (state.floors?.length) {
      for (const f of state.floors) {
        items.push({ id: f.id, label: f.name ?? f.id, rooms: f.rooms ?? [] });
      }
    }
    items.push({ id: '__active__', label: 'Active floor', rooms: state.rooms });
    return items;
  }, [state.floors, state.rooms]);

  const toggleRoom = (id: string) =>
    setOpenRooms((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="p-1 text-[11px] max-h-[320px] overflow-y-auto">
      {floors.map((floor) => (
        <div key={floor.id} className="mb-1">
          <div className="px-1 py-0.5 font-semibold text-[color:var(--muted-foreground)]">{floor.label}</div>
          {floor.rooms.map((room) => {
            const open = openRooms.has(room.id);
            return (
              <div key={room.id}>
                <button
                  type="button"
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
                        roomId={room.id}
                        moduleId={m.id}
                        label={moduleDisplayName(m)}
                        depth={2}
                      />
                    ))
                  : null}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
