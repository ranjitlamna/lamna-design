import { OpeningGeometryFields } from './OpeningGeometryFields';
import { useDesignStore } from '../../../stores/design.store';
import { useWorkspaceStore } from '../../../stores/workspace.store';
import { Field, NumberField, SectionHeader } from './Field';
import { WindowGlazingSchema } from '@lamna/types';
import { windowArchLimit, windowArchRise } from '@lamna/parametric';
import { TrashIcon } from '@heroicons/react/24/outline';

export function WindowInspector({ windowId }: { windowId: string }) {
  const roomId = useDesignStore((s) => s.selectedRoomId);
  const room = useDesignStore(s => s.state.rooms.find(r => r.id === s.selectedRoomId));
  const win = room?.windows?.find(o => o.id === windowId);
  const updateWindow = useDesignStore((s) => s.updateWindow);
  const removeWindow = useDesignStore((s) => s.removeWindow);
  const clearSel = useWorkspaceStore((s) => s.clearSelection);

  if (!roomId || !room || !win) {
    return <p className="p-4 text-xs text-[color:var(--muted-foreground)]">Window not found.</p>;
  }

  const wall = room.walls.find(item => item.id === win.wallId);
  const archLimit = wall ? windowArchLimit(wall, win) : 0;
  const archRise = wall ? windowArchRise(wall, win) : 0;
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
      <OpeningGeometryFields key={win.id} room={room} opening={win} kind="window" update={patch => updateWindow(roomId, windowId, patch)} />
      {archLimit >= 20 && <Field label="Window head">
        <select className="ws-input" value={archRise ? 'arched' : 'rectangular'} onChange={event =>
          updateWindow(roomId, windowId, { archRise: event.target.value === 'arched' ? Math.min(archLimit, Math.round(win.width / 4)) : undefined })}>
          <option value="rectangular">Rectangular</option>
          <option value="arched">Elliptical arch</option>
        </select>
      </Field>}
      {archRise > 0 && <NumberField label="Arch rise" min={20} max={archLimit} value={archRise}
        onChange={value => updateWindow(roomId, windowId, { archRise: value })} />}
      <SectionHeader title="Glazing" />
      <Field label="Glass finish">
        <select className="ws-input" value={win.glazing ?? 'clear'} onChange={event =>
          updateWindow(roomId, windowId, { glazing: WindowGlazingSchema.parse(event.target.value) })}>
          <option value="clear">Clear</option>
          <option value="low-reflection">Low-reflection clear</option>
          <option value="anti-reflective">Anti-reflective clear</option>
          <option value="bronze-tinted">Bronze tint</option>
          <option value="rated-clear-t70-v1">Rated clear · 66% visible transmission</option>
          <option value="frosted">Frosted</option>
        </select>
      </Field>
      {(win.frameThickness ?? 50) > 0 && <>
        <NumberField label="Glazing grid columns" unit="" min={1} max={6} precision={0} value={win.glazingColumns ?? 1}
          onChange={glazingColumns => updateWindow(roomId, windowId, { glazingColumns })} />
        <NumberField label="Glazing grid rows" unit="" min={1} max={6} precision={0} value={win.glazingRows ?? 1}
          onChange={glazingRows => updateWindow(roomId, windowId, { glazingRows })} />
        {((win.glazingColumns ?? 1) > 1 || (win.glazingRows ?? 1) > 1) && <>
          <NumberField label="Glazing bar width" min={8} max={75}
            value={win.glazingBarWidth ?? Math.max(8, Math.min(26, (win.frameThickness ?? 50) / 2))}
            onChange={glazingBarWidth => updateWindow(roomId, windowId, { glazingBarWidth })} />
          {win.glazingBarWidth !== undefined && <button type="button" className="ws-btn"
            onClick={() => updateWindow(roomId, windowId, { glazingBarWidth: undefined })}>Use standard bar width</button>}
        </>}
      </>}
      {win.glazing === 'rated-clear-t70-v1' && <p className="text-xs text-[color:var(--muted-foreground)]">
        IEA Task 70 reference assembly without blinds. Visible transmission is 66% straight on. Use it on the exterior boundary of a closed room and render with Cycles.
      </p>}
    </div>
  );
}
