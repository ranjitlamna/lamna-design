import { toast } from 'sonner';
import { autoDimensionRoom } from '@lamna/parametric';
import { useDesignStore } from '../../../stores/design.store';
import { useWorkspaceStore } from '../../../stores/workspace.store';
import { TextField, SectionHeader, ToggleField } from './Field';
import { TrashIcon, HomeIcon, ArrowsPointingOutIcon } from '@heroicons/react/24/outline';
import { newId } from '../../../lib/ids';

export function RoomInspector() {
  const roomId = useDesignStore((s) => s.selectedRoomId);
  const room = useDesignStore((s) => s.state.rooms.find((r) => r.id === s.selectedRoomId));
  const renameRoom = useDesignStore((s) => s.renameRoom);
  const removeRoom = useDesignStore((s) => s.removeRoom);
  const setFalseCeiling = useDesignStore((s) => s.setFalseCeiling);
  const replaceRoomLinearDimensions = useDesignStore((s) => s.replaceRoomLinearDimensions);
  const select = useWorkspaceStore((s) => s.select);

  const handleAutoDimension = () => {
    if (!room || !roomId) return;
    const dims = autoDimensionRoom(room.walls, room.doors ?? [], room.windows ?? []);
    const next = dims.map((d) => ({ ...d, id: newId('dim') }));
    replaceRoomLinearDimensions(roomId, next);
    if (next.length > 0) {
      toast.success(
        `Applied ${next.length} wall auto-dimension${next.length === 1 ? '' : 's'} (replaced previous linear dimensions)`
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

      <TextField label="Name" value={room.name} onChange={(name) => renameRoom(roomId, name)} />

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
        title="Replace all linear dimensions with fresh chains for every wall (overall + opening + per-opening)"
      >
        <ArrowsPointingOutIcon className="size-3.5" />
        Auto-dimension walls
      </button>

      <SectionHeader title="False ceiling" />
      <ToggleField
        label="Enabled"
        value={!!fc?.enabled}
        onChange={(v) =>
          setFalseCeiling(
            roomId,
            v ? { enabled: true, dropMm: fc?.dropMm ?? 200, color: fc?.color, lights: fc?.lights } : null
          )
        }
      />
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
