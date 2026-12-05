import { OpeningGeometryFields } from './OpeningGeometryFields';
import { useDesignStore } from '../../../stores/design.store';
import { useWorkspaceStore } from '../../../stores/workspace.store';
import { ColorField, NumberField, SectionHeader, Field } from './Field';
import { TrashIcon } from '@heroicons/react/24/outline';
import { resolveRenderPassage } from '@lamna/parametric';

export function DoorInspector({ doorId }: { doorId: string }) {
  const roomId = useDesignStore((s) => s.selectedRoomId);
  const floorRooms = useDesignStore(s => s.state.rooms);
  const room = useDesignStore(s => s.state.rooms.find(r => r.id === s.selectedRoomId));
  const door = room?.doors?.find(o => o.id === doorId);
  const updateDoor = useDesignStore((s) => s.updateDoor);
  const removeDoor = useDesignStore((s) => s.removeDoor);
  const clearSel = useWorkspaceStore((s) => s.clearSelection);

  if (!roomId || !room || !door) {
    return <p className="p-4 text-xs text-[color:var(--muted-foreground)]">Door not found.</p>;
  }
  const passage = resolveRenderPassage(room, door, floorRooms);
  const alreadyOpen = room.doors?.some(other => other.id !== door.id && !other.hidden && other.renderPassage);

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

      <SectionHeader title="Appearance" />
      <Field label="Door leaf style">
        <select className="ws-input" value={door.presentationStyle ?? 'flush'} onChange={e =>
          updateDoor(roomId, doorId, { presentationStyle: e.target.value === 'recessed-panel' ? 'recessed-panel' : 'flush' })}>
          <option value="flush">Flush</option>
          <option value="recessed-panel">Recessed panel</option>
        </select>
      </Field>
      <Field label="Door surface">
        <select className="ws-input" value={door.presentationFinish ?? 'solid-colour'} onChange={e =>
          updateDoor(roomId, doorId, { presentationFinish: e.target.value === 'wood-veneer' ? 'wood-veneer' : 'solid-colour' })}>
          <option value="solid-colour">Solid colour</option>
          <option value="wood-veneer">Wood veneer</option>
        </select>
      </Field>
      <ColorField label="Door leaf colour" value={door.presentationColor ?? '#805438'}
        onChange={presentationColor => updateDoor(roomId, doorId, { presentationColor })} />
      <Field label="Door lever finish">
        <select className="ws-input" value={door.leverFinish ?? 'none'} onChange={e =>
          updateDoor(roomId, doorId, { leverFinish: e.target.value as 'none' | 'brushed-steel' | 'matte-black' })}>
          <option value="none">None</option>
          <option value="brushed-steel">Brushed steel</option>
          <option value="matte-black">Matte black</option>
        </select>
      </Field>
      <p className="text-[10px] text-[color:var(--muted-foreground)]">Appearance settings apply to the closed door in 3D and renders.</p>
      {(passage || door.renderPassage) && (
        <label className="mt-2 flex items-start gap-2 text-xs">
          <input type="checkbox" className="mt-0.5" checked={door.renderPassage === true}
            disabled={!door.renderPassage && (!passage || alreadyOpen)}
            onChange={e => updateDoor(roomId, doorId, { renderPassage: e.target.checked })} />
          <span>{passage ? `Open passage to ${passage.adjacentRoomName} in Cycles stills` : 'Open passage in Cycles stills'}
            {!passage && <span className="block text-[color:var(--muted-foreground)]">A matching shared wall is required. This door renders closed until it is restored.</span>}
          </span>
        </label>
      )}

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
