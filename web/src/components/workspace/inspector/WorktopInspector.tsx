import { useDesignStore } from '../../../stores/design.store';
import { useId } from 'react';
import { useMaterials } from '../../../hooks/useMaterials';
import { NumberField, SectionHeader, Field, ColorField } from './Field';
import { TrashIcon } from '@heroicons/react/24/outline';
import { colorForMaterialName, worktopCabinetClearance, worktopDefaultRepeatMm, worktopMarbleTexture, worktopRenderRoughness } from '@lamna/parametric';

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

  if (!worktop || !room) {
    return <p className="p-4 text-xs text-[color:var(--muted-foreground)]">Worktop not found.</p>;
  }
  const set = (patch: Parameters<typeof update>[2]) => update(roomId, worktopId, patch);
  const library = materials.data ?? [];
  const selected = library.find(m => m.id === worktop.materialId);
  const finish = selected?.name ?? worktop.material;
  const libraryAlbedo = selected?.pbr?.albedo;
  const stockStone = !libraryAlbedo && worktopMarbleTexture(finish);
  const defaultRepeat = worktopDefaultRepeatMm(stockStone || undefined);
  const clearance = worktopCabinetClearance(worktop, room);
  const supportName = clearance?.modeledSupport ? 'modeled support' : 'cabinet tops';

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
      {clearance && Math.max(clearance.overlapMm, clearance.gapMm) > 0.5 && (
        <div className="my-2">
          <p role="status" className="text-xs text-amber-700">Worktop underside is {clearance.gapMm > 0
            ? `${Math.round(clearance.gapMm)} mm above the ${supportName}.`
            : `${Math.round(clearance.overlapMm)} mm below the ${supportName}.`}</p>
          <button type="button" className="ws-btn" disabled={locked} onClick={() => set({ topZ: clearance.fitTopZ })}>
            {clearance.modeledSupport ? 'Fit height to support' : 'Fit height to cabinets'}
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
          onChange={e => set({ material: e.target.value, materialId: undefined, renderBaseColor: undefined })} />
        <datalist id={listId}>
          <option value="Beige Travertine" />
          {materials.data?.map(m => <option key={m.id} value={m.name} />)}
        </datalist>
      </Field>
      <Field label="Library finish">
        <select className="ws-input" aria-label="Worktop library finish" value={worktop.materialId ?? ''} onChange={e => {
          const record = library.find(m => m.id === e.target.value);
          if (record) set({ material: record.name, materialId: record.id, renderBaseColor: undefined });
          else set({ materialId: undefined, renderBaseColor: undefined });
        }}>
          <option value="">Use material name</option>
          {worktop.materialId && !selected && <option value={worktop.materialId}>{worktop.material} (missing)</option>}
          {library.map(m => <option key={m.id} value={m.id}>
            {m.name}{library.some(other => other.id !== m.id && other.name === m.name) ? ' (' + m.id.slice(-8) + ')' : ''}
          </option>)}
        </select>
        {selected?.pbr?.albedo && <img className="mt-1 h-12 w-20 rounded object-cover" src={selected.pbr.albedo} alt={selected.name + ' library sample'} />}
      </Field>

      <ColorField label={libraryAlbedo ? 'Surface colour filter' : stockStone ? 'Stone colour filter' : 'Worktop base colour'}
        value={worktop.renderBaseColor ?? (libraryAlbedo ? selected.pbr?.tint ?? '#ffffff' : stockStone ? '#ffffff' : colorForMaterialName(finish))}
        onChange={renderBaseColor => set({ renderBaseColor })} />
      {worktop.renderBaseColor && <button type="button" className="ws-btn"
        onClick={() => set({ renderBaseColor: undefined })}>Use material colour</button>}

      <NumberField label="Surface roughness" value={worktopRenderRoughness(worktop.material, worktop.renderRoughness)}
        onChange={renderRoughness => set({ renderRoughness })} min={0} max={1} step={.01} precision={2} unit="" />
      <div className="flex flex-wrap gap-1" role="group" aria-label="Worktop render finish">
        <button type="button" className="ws-btn" onClick={() => set({ renderRoughness: .14 })}>Polished</button>
        <button type="button" className="ws-btn" onClick={() => set({ renderRoughness: .55 })}>Honed</button>
        <button type="button" className="ws-btn" onClick={() => set({ renderRoughness: undefined })}>Material default</button>
      </div>
      <NumberField label="Edge roughness"
        value={worktop.renderEdgeRoughness ?? worktopRenderRoughness(worktop.material, worktop.renderRoughness)}
        onChange={renderEdgeRoughness => set({ renderEdgeRoughness })} min={0} max={1} step={.01} precision={2} unit="" />
      {worktop.renderEdgeRoughness !== undefined && <button type="button" className="ws-btn"
        onClick={() => set({ renderEdgeRoughness: undefined })}>Match surface roughness</button>}
      {selected?.cabinetRoughness && <p className="text-xs text-[color:var(--muted-foreground)]">
        {worktop.renderRoughness === undefined ? 'Uses the library roughness map.' : 'The roughness setting adjusts the library map while retaining surface variation.'}
      </p>}
      {((worktop.materialId && selected?.cabinetNormal) || (worktopMarbleTexture(finish) && !selected?.pbr?.albedo)) && (
        <NumberField label="Surface relief" value={worktop.stoneReliefPercent ?? 100}
          onChange={stoneReliefPercent => set({ stoneReliefPercent })} min={0} max={250} step={5} unit="%" />
      )}
      <NumberField label="Finish rotation" value={worktop.finishRotationDeg ?? 0}
        onChange={finishRotationDeg => set({ finishRotationDeg })} min={-180} max={180} step={1} unit="°" />
      <NumberField label="Cycles subsurface depth" value={worktop.renderSubsurfaceMm ?? 0}
        onChange={renderSubsurfaceMm => set({ renderSubsurfaceMm: renderSubsurfaceMm || undefined })}
        min={0} max={10} step={0.25} precision={2} unit="mm" />
      <NumberField label="Sample width" value={worktop.finishRepeat?.widthMm ?? defaultRepeat}
        onChange={widthMm => set({ finishRepeat: { widthMm, heightMm: worktop.finishRepeat?.heightMm ?? defaultRepeat } })}
        min={1} max={100000} step={1} unit="mm" />
      <NumberField label="Sample height" value={worktop.finishRepeat?.heightMm ?? defaultRepeat}
        onChange={heightMm => set({ finishRepeat: { widthMm: worktop.finishRepeat?.widthMm ?? defaultRepeat, heightMm } })}
        min={1} max={100000} step={1} unit="mm" />
      <SectionHeader title="Sink detail" />
      <NumberField label="Retained slab" value={worktop.retainedSlabMm ?? 0}
        onChange={retainedSlabMm => set({ retainedSlabMm })} min={0} max={600} step={1} />
      <NumberField label="Inset from front" value={worktop.insetFromFrontMm ?? 0}
        onChange={insetFromFrontMm => set({ insetFromFrontMm })} min={0} max={600} step={1} />
      <Field label="Fixing instruction">
        <input className="ws-input" aria-label="Fixing instruction" value={worktop.fixingInstruction ?? ''}
          onChange={e => set({ fixingInstruction: e.target.value || undefined })} />
      </Field>
      <SectionHeader title="Seams" />
      <p className="text-[11px] text-[color:var(--muted-foreground)]">
        {worktop.seams?.length ?? 0} seam{(worktop.seams?.length ?? 0) === 1 ? '' : 's'} along the perimeter.
      </p>
    </div>
  );
}
