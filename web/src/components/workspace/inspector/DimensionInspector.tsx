import { useDesignStore } from '../../../stores/design.store';
import { useWorkspaceStore } from '../../../stores/workspace.store';
import { NumberField, SectionHeader, TextField } from './Field';
import { TrashIcon } from '@heroicons/react/24/outline';

export function DimensionInspector({ dimensionId }: { dimensionId: string }) {
  const roomId = useDesignStore((s) => s.selectedRoomId);
  const dim = useDesignStore((s) =>
    s.state.rooms.find((r) => r.id === s.selectedRoomId)?.dimensions?.find((d) => d.id === dimensionId)
  );
  const updateDimension = useDesignStore((s) => s.updateDimension);
  const removeDimension = useDesignStore((s) => s.removeDimension);
  const clearSel = useWorkspaceStore((s) => s.clearSelection);

  if (!roomId || !dim) {
    return <p className="p-4 text-xs text-[color:var(--muted-foreground)]">Dimension not found.</p>;
  }
  const dx = dim.end.x - dim.start.x;
  const dy = dim.end.y - dim.start.y;
  const length = Math.hypot(dx, dy);

  return (
    <div className="p-3">
      <header className="flex items-center justify-between gap-2 pb-2 border-b border-[color:var(--border)] mb-2">
        <div>
          <p className="text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)]">Dimension</p>
          <h3 className="text-sm font-semibold tabular-nums">{Math.round(length)} mm</h3>
        </div>
        <button
          type="button"
          onClick={() => {
            removeDimension(roomId, dimensionId);
            clearSel();
          }}
          className="rounded-md p-1.5 text-red-600 hover:bg-red-500/10"
          aria-label="Delete dimension"
        >
          <TrashIcon className="size-4" />
        </button>
      </header>

      <SectionHeader title="Endpoints" />
      <NumberField label="Start X" value={dim.start.x} onChange={(x) => updateDimension(roomId, dimensionId, { start: { ...dim.start, x } })} step={10} />
      <NumberField label="Start Y" value={dim.start.y} onChange={(y) => updateDimension(roomId, dimensionId, { start: { ...dim.start, y } })} step={10} />
      <NumberField label="End X" value={dim.end.x} onChange={(x) => updateDimension(roomId, dimensionId, { end: { ...dim.end, x } })} step={10} />
      <NumberField label="End Y" value={dim.end.y} onChange={(y) => updateDimension(roomId, dimensionId, { end: { ...dim.end, y } })} step={10} />

      <SectionHeader title="Style" />
      <TextField label="Dimension label" placeholder="Measured length" value={dim.label ?? ''} onChange={(label) => updateDimension(roomId, dimensionId, { label: label || undefined })} />
      <NumberField label="Offset" value={dim.offset ?? 200} onChange={(offset) => updateDimension(roomId, dimensionId, { offset })} min={-2000} max={2000} step={10} />
    </div>
  );
}
