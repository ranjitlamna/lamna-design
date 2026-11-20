import { useDesignStore } from '../../../stores/design.store';
import { useWorkspaceStore } from '../../../stores/workspace.store';
import { NumberField, SectionHeader } from './Field';
import { TrashIcon } from '@heroicons/react/24/outline';

export function WindowInspector({ windowId }: { windowId: string }) {
  const roomId = useDesignStore((s) => s.selectedRoomId);
  const win = useDesignStore((s) =>
    s.state.rooms.find((r) => r.id === s.selectedRoomId)?.windows?.find((w) => w.id === windowId)
  );
  const updateWindow = useDesignStore((s) => s.updateWindow);
  const removeWindow = useDesignStore((s) => s.removeWindow);
  const clearSel = useWorkspaceStore((s) => s.clearSelection);

  if (!roomId || !win) {
    return <p className="p-4 text-xs text-[color:var(--muted-foreground)]">Window not found.</p>;
  }

  return (
    <div className="p-3">
      <header className="flex items-center justify-between gap-2 pb-2 border-b border-[color:var(--border)] mb-2">
        <div>
          <p className="text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)]">Window</p>
          <h3 className="text-sm font-semibold">on wall {win.wallId.slice(0, 6)}</h3>
        </div>
        <button
          type="button"
          onClick={() => {
            removeWindow(roomId, windowId);
            clearSel();
          }}
          className="rounded-md p-1.5 text-red-600 hover:bg-red-500/10"
          aria-label="Delete window"
        >
          <TrashIcon className="size-4" />
        </button>
      </header>

      <SectionHeader title="Geometry" />
      <NumberField label="Position" value={win.position} onChange={(position) => updateWindow(roomId, windowId, { position })} min={0} step={50} precision={0} />
      <NumberField label="Sill height" value={win.sillHeight ?? 900} onChange={(sillHeight) => updateWindow(roomId, windowId, { sillHeight })} min={0} max={2500} step={50} precision={0} />
      <NumberField label="Width" value={win.width} onChange={(width) => updateWindow(roomId, windowId, { width })} min={300} max={5000} step={50} precision={0} />
      <NumberField label="Height" value={win.height} onChange={(height) => updateWindow(roomId, windowId, { height })} min={300} max={3000} step={50} precision={0} />
    </div>
  );
}
