import { OpeningGeometryFields } from './OpeningGeometryFields';
import { useDesignStore } from '../../../stores/design.store';
import { useWorkspaceStore } from '../../../stores/workspace.store';
import { NumberField, SectionHeader, Field } from './Field';
import { TrashIcon } from '@heroicons/react/24/outline';

export function DoorInspector({ doorId }: { doorId: string }) {
  const roomId = useDesignStore((s) => s.selectedRoomId);
  const room = useDesignStore(s => s.state.rooms.find(r => r.id === s.selectedRoomId));
  const door = room?.doors?.find(o => o.id === doorId);
  const updateDoor = useDesignStore((s) => s.updateDoor);
  const removeDoor = useDesignStore((s) => s.removeDoor);
  const clearSel = useWorkspaceStore((s) => s.clearSelection);

  if (!roomId || !room || !door) {
    return <p className="p-4 text-xs text-[color:var(--muted-foreground)]">Door not found.</p>;
  }

  return (
    <div className="p-3">
      <header className="flex items-center justify-between gap-2 pb-2 border-b border-[color:var(--border)] mb-2">
        <div>
          <p className="text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)]">Door</p>
          <h3 className="text-sm font-semibold">on wall {door.wallId.slice(0, 6)}</h3>
        </div>
        <button
          type="button"
          onClick={() => {
            removeDoor(roomId, doorId);
            clearSel();
          }}
          className="rounded-md p-1.5 text-red-600 hover:bg-red-500/10"
          aria-label="Delete door"
        >
          <TrashIcon className="size-4" />
        </button>
      </header>

      <SectionHeader title="Geometry" />
      <OpeningGeometryFields key={door.id} room={room} opening={door} kind="door" update={patch => updateDoor(roomId, doorId, patch)} />
      <NumberField label="Thickness" value={door.thickness ?? 40} onChange={(thickness) => updateDoor(roomId, doorId, { thickness })} min={20} max={80} step={5} precision={0} />

      <SectionHeader title="Swing" />
      <Field label="Direction">
        <select
          value={door.swingDirection ?? 'in'}
          onChange={(e) =>
            updateDoor(roomId, doorId, {
              swingDirection: e.target.value as 'left' | 'right' | 'in' | 'out',
            })
          }
          className="ws-input"
        >
          <option value="left">Left</option>
          <option value="right">Right</option>
          <option value="in">In</option>
          <option value="out">Out</option>
        </select>
      </Field>
    </div>
  );
}
