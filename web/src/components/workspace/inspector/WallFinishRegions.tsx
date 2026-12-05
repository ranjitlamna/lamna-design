import { useState } from 'react';
import { closedRoomBoundary, wallLength, worktopBacksplashRegions } from '@lamna/parametric';
import type { Space, Wall, WallTreatment } from '@lamna/types';
import { useDesignStore } from '../../../stores/design.store';
import { normalizeShapeMask, type WallShapeMask } from '../../../lib/wallTreatmentMask';
import { ColorField, Field, NumberField, SectionHeader } from './Field';
import { WallTilingFields } from './TilingInspector';

export function WallFinishRegions({ room, wall }: { room: Space; wall: Wall }) {
  const save = useDesignStore(s => s.saveWallFinishRegion);
  const [chosen, choose] = useState(0);
  const treatments = room.wallTreatments ?? [];
  const regions = treatments.flatMap((region, index) => region.wallId === wall.id && region.shapeMask ? [{ region, index }] : []);
  const selected = Math.min(chosen, Math.max(0, regions.length - 1));
  const entry = regions[selected];
  const region = entry?.region;
  const mask = normalizeShapeMask(region?.shapeMask);
  const length = wallLength(wall);
  const boundary = closedRoomBoundary(room)?.map(([x, y]) => ({ x, y }));
  const runs = worktopBacksplashRegions(wall, room.worktops ?? [], boundary, room.modules);
  const matchesRun = (m: WallShapeMask, run: typeof runs[number]) =>
    Math.abs(m.u0 * length - run.start) < 1 && Math.abs(m.u1 * length - run.end) < 1 &&
    Math.abs((m.v0 - run.shapeMask.v0) * wall.height) < 1;
  const selectedRun = runs.find(run => matchesRun(mask, run));
  function add(shapeMask: WallShapeMask) {
    save(room.id, wall.id, 'new', { wallId: wall.id, shapeMask,
      tilePattern: { tileWidth: 600, tileHeight: 300, grout: 2, color: '#e7e3da', finish: 'satin' } });
    choose(regions.length);
  }
  function patch(change: Partial<WallTreatment>) {
    if (entry) save(room.id, wall.id, entry.index, { ...entry.region, ...change });
  }
  const dimension = (key: keyof WallShapeMask, value: number, span: number) =>
    patch({ shapeMask: { ...mask, [key]: value / span } });
  return <fieldset className="min-w-0" aria-label="Wall finish regions">
    <SectionHeader title="Wall finish regions" />
    {runs.map(run => {
      const existing = regions.findIndex(({ region: r }) => matchesRun(normalizeShapeMask(r.shapeMask), run));
      return <button key={run.worktopId + ':' + run.start} type="button" className="ws-btn"
        disabled={existing < 0 && treatments.length >= 500} onClick={() => existing < 0 ? add(run.shapeMask) : choose(existing)}>
        {existing < 0 ? 'Add' : 'Edit'} backsplash over {Math.round(run.end - run.start)} mm worktop
      </button>;
    })}
    <button type="button" className="ws-btn" disabled={treatments.length >= 500 || length < 1}
      onClick={() => add({ u0: .25, u1: .75, v0: .25, v1: .75 })}>Add custom region</button>
    {region && entry && <>
      {regions.length > 1 && <Field label="Finish region">
        <select className="ws-input" value={selected} onChange={e => choose(Number(e.target.value))}>
          {regions.map((r, i) => <option key={r.index} value={i}>Region {i + 1}</option>)}
        </select>
      </Field>}
      <NumberField label="Start along wall" value={mask.u0 * length} min={0} max={Math.max(0, mask.u1 * length - 1)}
        precision={1} onChange={v => dimension('u0', v, length)} />
      <NumberField label="End along wall" value={mask.u1 * length} min={Math.min(length, mask.u0 * length + 1)} max={length}
        precision={1} onChange={v => dimension('u1', v, length)} />
      <NumberField label="Bottom above floor" value={mask.v0 * wall.height} min={0} max={Math.max(0, mask.v1 * wall.height - 1)}
        precision={1} onChange={v => dimension('v0', v, wall.height)} />
      <NumberField label="Top above floor" value={mask.v1 * wall.height} min={Math.min(wall.height, mask.v0 * wall.height + 1)} max={wall.height}
        precision={1} onChange={v => dimension('v1', v, wall.height)} />
      {selectedRun?.cabinetBottom != null && <button type="button" className="ws-btn"
        onClick={() => patch({ shapeMask: { ...mask, v1: selectedRun.shapeMask.v1 } })}>
        Fit to cabinet underside ({Math.round(selectedRun.shapeMask.v1 * wall.height)} mm)
      </button>}
      <ColorField label="Region paint" value={region.inside?.paintColor ?? region.paintColor ?? '#ffffff'}
        onChange={paintColor => patch({ inside: { ...region.inside, paintColor,
          tilePattern: region.inside?.tilePattern ?? region.tilePattern } })} />
      <WallTilingFields roomId={room.id} wallId={wall.id} tile={region.inside?.tilePattern ?? region.tilePattern}
        onChange={tile => patch({ tilePattern: undefined, inside: { ...region.inside,
          paintColor: region.inside?.paintColor ?? region.paintColor, tilePattern: tile ?? undefined } })} />
      <button type="button" className="ws-btn" onClick={() => save(room.id, wall.id, entry.index, null)}>Remove region</button>
    </>}
  </fieldset>;
}
