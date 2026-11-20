import { useDesignStore } from '../../../stores/design.store';
import { useWorkspaceStore } from '../../../stores/workspace.store';
import { NumberField, SectionHeader, Field } from './Field';
import { TrashIcon } from '@heroicons/react/24/outline';

export function DoorInspector({ doorId }: { doorId: string }) {
  const roomId = useDesignStore((s) => s.selectedRoomId);
  const door = useDesignStore((s) =>
    s.state.rooms.find((r) => r.id === s.selectedRoomId)?.doors?.find((d) => d.id === doorId)
  );
  const updateDoor = useDesignStore((s) => s.updateDoor);
  const removeDoor = useDesignStore((s) => s.removeDoor);
  const clearSel = useWorkspaceStore((s) => s.clearSelection);

  if (!roomId || !door) {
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
      <NumberField label="Position" value={door.position} onChange={(position) => updateDoor(roomId, doorId, { position })} min={0} step={50} precision={0} />
      <NumberField label="Width" value={door.width} onChange={(width) => updateDoor(roomId, doorId, { width })} min={400} max={3000} step={50} precision={0} />
      <NumberField label="Height" value={door.height} onChange={(height) => updateDoor(roomId, doorId, { height })} min={1500} max={3000} step={50} precision={0} />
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
