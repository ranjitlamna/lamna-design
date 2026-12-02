import { worktopCabinetClearance } from '@lamna/parametric';
import { useDesignStore } from '../../../stores/design.store';
import { useId } from 'react';
import { useMaterials } from '../../../hooks/useMaterials';
import { NumberField, SectionHeader, Field } from './Field';
import { TrashIcon } from '@heroicons/react/24/outline';

const EDGE_PROFILES = ['square', 'eased', 'bullnose', 'mitred', 'ogee'] as const;

/**
 * Inspector for a worktop / countertop. Surfaces the high-frequency
 * dials (top elevation, thickness, overhang, edge profile, material)
 * but keeps polygon editing in the canvas — there is no useful inline
 * editor for an N-sided polygon here.
 */
export function WorktopInspector({ worktopId, roomId }: { worktopId: string; roomId: string }) {
  const listId = useId();
  const materials = useMaterials();
  const room = useDesignStore((s) => s.state.rooms.find((r) => r.id === roomId));
  const worktop = room?.worktops?.find((w) => w.id === worktopId);
  const locked = useDesignStore(s => s.workflowLocked);
  const update = useDesignStore((s) => s.updateWorktop);
  const remove = useDesignStore((s) => s.removeWorktop);

  if (!room || !worktop) {
    return <p className="p-4 text-xs text-[color:var(--muted-foreground)]">Worktop not found.</p>;
  }
  const set = (patch: Parameters<typeof update>[2]) => update(roomId, worktopId, patch);

  const clearance = worktopCabinetClearance(worktop, room);
  const xs = worktop.polygon.map((p) => p.x);
  const ys = worktop.polygon.map((p) => p.y);
  const aabb = {
    w: Math.round(Math.max(...xs) - Math.min(...xs)),
    d: Math.round(Math.max(...ys) - Math.min(...ys)),
  };

  return (
    <div className="p-3">
      <header className="flex items-center justify-between gap-2 pb-2 border-b border-[color:var(--border)] mb-2">
        <div>
          <p className="text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)]">Worktop</p>
          <h3 className="text-sm font-semibold">{worktop.id.slice(0, 6)}</h3>
        </div>
        <button
          type="button"
          onClick={() => remove(roomId, worktopId)}
          className="rounded-md p-1.5 text-red-600 hover:bg-red-500/10"
          title="Remove worktop"
          aria-label="Remove worktop"
        >
          <TrashIcon className="size-4" />
        </button>
      </header>

      <SectionHeader title="Geometry" />
      <NumberField label="Top Z" value={worktop.topZ} onChange={(topZ) => set({ topZ })} min={300} />
      {clearance && clearance.overlapMm > 0.5 && (
        <div className="my-2">
          <p role="status" className="text-xs text-amber-700">Worktop underside is {Math.round(clearance.overlapMm)} mm below the cabinet tops.</p>
          <button type="button" className="ws-btn" disabled={locked} onClick={() => set({ topZ: clearance.fitTopZ })}>
            Fit height to cabinets
          </button>
        </div>
      )}
      <NumberField label="Thickness" value={worktop.thickness} onChange={(thickness) => set({ thickness })} min={10} max={120} />
      <NumberField label="Overhang" value={worktop.overhang} onChange={(overhang) => set({ overhang })} min={0} max={300} />
      <NumberField label="Footprint W" value={aabb.w} onChange={() => undefined} disabled />
      <NumberField label="Footprint D" value={aabb.d} onChange={() => undefined} disabled />

      {Boolean(worktop.sourceModuleIds?.length) && (
        <button type="button" className="ws-btn" onClick={() => set({ outlineLocked: false })}>
          Refit outline to cabinets and walls
        </button>
      )}
      <SectionHeader title="Edge profile" />
      <Field label="Profile">
        <select
          value={worktop.edgeProfile}
          onChange={(e) => set({ edgeProfile: e.target.value as typeof EDGE_PROFILES[number] })}
          className="ws-input"
        >
          {EDGE_PROFILES.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </Field>

      <SectionHeader title="Material" />
      <Field label="Material">
        <input className="ws-input" aria-label="Worktop material" list={listId} value={worktop.material}
          onChange={e => set({ material: e.target.value })} />
        <datalist id={listId}>
          {materials.data?.map(m => <option key={m.id} value={m.name} />)}
        </datalist>
      </Field>

      <NumberField label="Finish rotation" value={worktop.finishRotationDeg ?? 0}
        onChange={finishRotationDeg => set({ finishRotationDeg })} min={-180} max={180} step={1} unit="°" />
      <SectionHeader title="Sink detail" />
      <NumberField label="Retained slab" value={worktop.retainedSlabMm ?? 0}
        onChange={retainedSlabMm => set({ retainedSlabMm })} min={0} max={600} step={1} />
      <NumberField label="Inset from front" value={worktop.insetFromFrontMm ?? 0}
        onChange={insetFromFrontMm => set({ insetFromFrontMm })} min={0} max={600} step={1} />
      <Field label="Fixing instruction">
        <input className="ws-input" aria-label="Fixing instruction" value={worktop.fixingInstruction ?? ''}
          onChange={e => set({ fixingInstruction: e.target.value || undefined })} />
      </Field>
      <NumberField label="Sample width" value={worktop.finishRepeat?.widthMm ?? 1000}
        onChange={widthMm => set({ finishRepeat: { widthMm, heightMm: worktop.finishRepeat?.heightMm ?? 1000 } })}
        min={1} max={100000} step={1} />
      <NumberField label="Sample height" value={worktop.finishRepeat?.heightMm ?? 1000}
        onChange={heightMm => set({ finishRepeat: { widthMm: worktop.finishRepeat?.widthMm ?? 1000, heightMm } })}
        min={1} max={100000} step={1} />
      <SectionHeader title="Seams" />
      <p className="text-[11px] text-[color:var(--muted-foreground)]">
        {worktop.seams?.length ?? 0} seam{(worktop.seams?.length ?? 0) === 1 ? '' : 's'} along the perimeter.
      </p>
    </div>
  );
}
