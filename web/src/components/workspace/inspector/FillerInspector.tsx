import { useDesignStore } from '../../../stores/design.store';
import { NumberField, SectionHeader, TextField, ToggleField } from './Field';
import { TrashIcon } from '@heroicons/react/24/outline';

/**
 * Inspector for an individual filler / scribe panel. Lets the user tune
 * the rectangle, vertical extent, material slug, scribed flag and
 * orientation. All edits go through `updateFiller` so undo/redo records
 * each tweak as a single transaction.
 */
export function FillerInspector({ fillerId, roomId }: { fillerId: string; roomId: string }) {
  const filler = useDesignStore((s) =>
    s.state.rooms.find((r) => r.id === roomId)?.fillers?.find((f) => f.id === fillerId)
  );
  const update = useDesignStore((s) => s.updateFiller);
  const remove = useDesignStore((s) => s.removeFiller);

  if (!filler) {
    return <p className="p-4 text-xs text-[color:var(--muted-foreground)]">Filler not found.</p>;
  }

  const set = (patch: Parameters<typeof update>[2]) => update(roomId, fillerId, patch);

  return (
    <div className="p-3">
      <header className="flex items-center justify-between gap-2 pb-2 border-b border-[color:var(--border)] mb-2">
        <div>
          <p className="text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)]">Filler</p>
          <h3 className="text-sm font-semibold">{filler.id.slice(0, 6)}</h3>
        </div>
        <button
          type="button"
          onClick={() => remove(roomId, fillerId)}
          className="rounded-md p-1.5 text-red-600 hover:bg-red-500/10"
          title="Remove filler"
          aria-label="Remove filler"
        >
          <TrashIcon className="size-4" />
        </button>
      </header>

      <SectionHeader title="Geometry" />
      <NumberField label="X" value={Math.round(filler.position.x)} onChange={(x) => set({ position: { ...filler.position, x } })} />
      <NumberField label="Y" value={Math.round(filler.position.y)} onChange={(y) => set({ position: { ...filler.position, y } })} />
      <NumberField label="Width" value={filler.width} onChange={(width) => set({ width })} min={10} />
      <NumberField label="Depth" value={filler.depth} onChange={(depth) => set({ depth })} min={10} />
      <NumberField label="Bottom" value={filler.bottom} onChange={(bottom) => set({ bottom })} min={0} />
      <NumberField label="Top" value={filler.top} onChange={(top) => set({ top })} min={50} />
      <NumberField label="Rotate" value={filler.orientation} onChange={(orientation) => set({ orientation })} unit="°" min={-360} max={360} />

      <SectionHeader title="Finish" />
      <TextField label="Material" value={filler.material} onChange={(material) => set({ material })} />
      <ToggleField label="Scribed" value={filler.scribed ?? false} onChange={(scribed) => set({ scribed })} />
    </div>
  );
}
