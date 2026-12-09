import { useState } from 'react';
import { Dialog } from '../ui/Dialog';
import { toast } from 'sonner';
import { moduleCopyRefusal } from '../../lib/catalogPlacement';
import { arrayDuplicateSelection, invalidGridSpacing } from '../../lib/patternArray';
import { useDesignStore } from '../../stores/design.store';
import { useWorkspaceStore } from '../../stores/workspace.store';

/**
 * Grid / radial pattern-array dialog (jaali workflow step 2: repeat the
 * motif). Operates on the current selection — module or sweep solid.
 */
export function PatternArrayDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [mode, setMode] = useState<'grid' | 'radial'>('grid');
  const [countX, setCountX] = useState(4);
  const [countY, setCountY] = useState(4);
  const [dxMm, setDxMm] = useState(150);
  const [dyMm, setDyMm] = useState(150);
  const [radialCount, setRadialCount] = useState(8);
  const [sweepDeg, setSweepDeg] = useState(360);

  if (!open) return null;

  const grid = { mode: 'grid' as const, countX, countY, dxMm, dyMm };
  const invalidSpacing = mode === 'grid' && invalidGridSpacing(grid);

  const apply = async () => {
    if (invalidSpacing) return;
    const ws = useWorkspaceStore.getState();
    const sel = ws.selectionMulti.length ? ws.selectionMulti[0]! : ws.selection;
    if (sel.kind === 'module' && sel.id && sel.parentId) {
      const room = useDesignStore.getState().state.rooms.find(room => room.id === sel.parentId);
      const catalogItemId = room?.modules.find(mod => mod.id === sel.id)?.catalogItemId;
      if (catalogItemId) {
        const reason = await moduleCopyRefusal(catalogItemId);
        if (reason) { toast.error(reason); return; }
      }
    }
    const created =
      mode === 'grid'
        ? arrayDuplicateSelection(grid)
        : arrayDuplicateSelection({ mode: 'radial', count: radialCount, sweepDeg });
    if (created > 0) onClose();
  };

  const numField = (
    label: string,
    value: number,
    set: (v: number) => void,
    min = 1,
    step = 1
  ) => (
    <label className="flex flex-col gap-1 text-[11px]">
      <span className="text-[color:var(--muted-foreground)]">{label}</span>
      <input
        type="number"
        value={value}
        min={min}
        step={step}
        onChange={(e) => set(Number(e.target.value))}
        className="w-full rounded border border-[color:var(--border)] bg-[color:var(--background)] px-2 py-1 text-xs"
      />
    </label>
  );

  return (
    <Dialog open={open} onClose={onClose} title="Pattern array" size="sm">
      <div className="mb-3 flex gap-1 rounded-md bg-[color:var(--muted)] p-0.5 text-[11px]">
        {(['grid', 'radial'] as const).map((m) => (
          <button
            key={m}
            data-autofocus={mode === m ? true : undefined}
            type="button"
            onClick={() => setMode(m)}
            className={`flex-1 rounded px-2 py-1 capitalize ${
              mode === m ? 'bg-[color:var(--card)] font-semibold shadow-sm' : 'text-[color:var(--muted-foreground)]'
            }`}
          >
            {m}
          </button>
        ))}
      </div>

      {mode === 'grid' ? (
        <div className="grid grid-cols-2 gap-2">
          {numField('Columns (total)', countX, setCountX)}
          {numField('Rows (total)', countY, setCountY)}
          {numField('Spacing X (mm)', dxMm, setDxMm, 1, 10)}
          {numField('Spacing Y (mm)', dyMm, setDyMm, 1, 10)}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {numField('Instances (total)', radialCount, setRadialCount, 2)}
          {numField('Sweep (deg)', sweepDeg, setSweepDeg, 1, 15)}
        </div>
      )}

      <p className="mt-3 text-[10px] leading-relaxed text-[color:var(--muted-foreground)]">
        Arrays the selected module or sweep solid. For jaali cuts: array the motif, box-select
        panel + motifs, then Edit → Batch subtract.
      </p>

      {invalidSpacing && (
        <p role="alert" className="mt-2 text-xs text-red-700 dark:text-red-300">
          Enter at least 1 mm of spacing on each repeated axis.
        </p>
      )}
      <div className="mt-3 flex justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          className="rounded-md border border-[color:var(--border)] px-3 py-1.5 text-xs hover:bg-[color:var(--muted)]"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={apply}
          disabled={invalidSpacing}
          className="rounded-md bg-[color:var(--primary)] px-3 py-1.5 text-xs font-semibold text-[color:var(--primary-foreground)] hover:opacity-90 disabled:opacity-50"
        >
          Apply
        </button>
      </div>
    </Dialog>
  );
}
