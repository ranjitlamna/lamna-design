import { canUseConcealedCove, CEILING_DOWNLIGHT_DEFAULTS, resolveCeilingDownlights } from '@lamna/parametric';
import type { FalseCeiling, Point2D, Space } from '@lamna/types';
import { useDesignStore } from '../../../stores/design.store';
import { NumberField, ColorField, ToggleField, SectionHeader } from './Field';
import {
  applyCoveToggle,
  ceilingMountZMm,
  insertPolygonVertex,
  mergeFalseCeiling,
  removePolygonVertex,
  traceFalseCeilingPolygon,
  updatePolygonVertex,
} from '../../../lib/falseCeilingOps';

export function FalseCeilingInspector() {
  const roomId = useDesignStore((s) => s.selectedRoomId);
  const room = useDesignStore((s) => s.state.rooms.find((r) => r.id === s.selectedRoomId));
  const setFalseCeiling = useDesignStore((s) => s.setFalseCeiling);
  const setFalseCeilingFinish = useDesignStore((s) => s.setFalseCeilingFinish);

  if (!roomId || !room) {
    return <p className="p-4 text-xs text-[color:var(--muted-foreground)]">Pick a room.</p>;
  }

  const fc = room.falseCeiling;
  const enabled = !!fc?.enabled;
  const drop = fc?.dropMm ?? 200;
  const color = fc?.color ?? '#ffffff';
  const outline = traceFalseCeilingPolygon(room);
  const poly = fc?.polygon && fc.polygon.length >= 3 ? fc.polygon : outline;
  const customPoly = !!(fc?.polygon && fc.polygon.length >= 3);

  const commit = (next: FalseCeiling) => setFalseCeiling(roomId, next);

  const patch = (p: Partial<FalseCeiling>) => {
    commit(mergeFalseCeiling(fc, { enabled: true, ...p }));
  };

  const writePolygon = (nextPoly: Point2D[]) => {
    if (nextPoly.length < 3) return;
    patch({ polygon: nextPoly });
  };

  return (
    <div className="p-3">
      <header className="pb-2 border-b border-[color:var(--border)] mb-2">
        <p className="text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)]">Ceiling</p>
        <h3 className="text-sm font-semibold">False ceiling</h3>
      </header>
      <ToggleField
        label="Enabled"
        value={enabled}
        onChange={enabled => commit(mergeFalseCeiling(fc, { enabled }))}
      />
      {enabled && (
        <>
          <SectionHeader title="Geometry" />
          <NumberField
            label="Drop"
            value={drop}
            onChange={(dropMm) => patch({ dropMm })}
            min={50}
            max={1000}
            step={10}
          />
          <ColorField label="Color" value={color} onChange={(c) => patch({ color: c })} />
          <div className="flex items-center justify-between gap-2 py-1 text-xs">
            <label htmlFor="false-ceiling-finish">Ceiling finish</label>
            <select id="false-ceiling-finish" className="ws-input" value={fc?.finish ?? 'paint'}
              onChange={event => {
                const finish = event.target.value;
                if (finish === 'paint' || finish === 'cast-concrete' || finish === 'panel-formed-concrete') {
                  setFalseCeilingFinish(roomId, finish);
                }
              }}>
              <option value="paint">Paint</option>
              <option value="cast-concrete">Cast concrete</option>
              <option value="panel-formed-concrete">Panel-formed concrete</option>
            </select>
          </div>
          <SectionHeader title="Polygon" />
          <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug -mt-1 mb-1">
            Custom ring overrides the wall outline (bulkhead over part of the room).
          </p>
          <div className="flex flex-wrap gap-1 mb-1">
            <button
              type="button"
              className="text-[10px] rounded border border-[color:var(--border)] px-2 py-1 hover:bg-[color:var(--muted)]"
              onClick={() => writePolygon(outline)}
            >
              Trace walls
            </button>
            <button
              type="button"
              className="text-[10px] rounded border border-[color:var(--border)] px-2 py-1 hover:bg-[color:var(--muted)]"
              disabled={!customPoly}
              onClick={() => {
                const next = mergeFalseCeiling(fc, { enabled: true });
                delete next.polygon;
                commit(next);
              }}
            >
              Use room outline
            </button>
            <button
              type="button"
              className="text-[10px] rounded border border-[color:var(--border)] px-2 py-1 hover:bg-[color:var(--muted)]"
              onClick={() => writePolygon(insertPolygonVertex(poly, poly.length - 1))}
            >
              Add vertex
            </button>
          </div>
          <p className="text-[10px] text-[color:var(--muted-foreground)] mb-1">
            {customPoly ? `${poly.length} custom vertices` : 'Using room outline'}
          </p>
          <div className="space-y-2">
            {poly.map((pt, i) => (
              <fieldset key={i} className="min-w-0 border-0 p-0">
                <legend className="text-xs font-medium">Vertex {i + 1}</legend>
                <NumberField
                  label="X"
                  value={Math.round(pt.x)}
                  onChange={(x) => writePolygon(updatePolygonVertex(poly, i, { ...pt, x }))}
                  step={10}
                />
                <NumberField
                  label="Y"
                  value={Math.round(pt.y)}
                  onChange={(y) => writePolygon(updatePolygonVertex(poly, i, { ...pt, y }))}
                  step={10}
                />
                <button
                  type="button"
                  className="text-[10px] text-red-600 disabled:opacity-40"
                  disabled={poly.length <= 3}
                  onClick={() => writePolygon(removePolygonVertex(poly, i))}
                  aria-label={`Delete vertex ${i + 1}`}
                >
                  Remove vertex
                </button>
              </fieldset>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export function CeilingLighting({ room }: { room: Space }) {
  const setFalseCeiling = useDesignStore(s => s.setFalseCeiling);
  const locked = useDesignStore(s => s.workflowLocked);
  const fc = room.falseCeiling;
  const drop = fc?.dropMm ?? 200;
  const lights = fc?.lights ?? 0;
  const wallH = room.walls.reduce((h, w) => Math.max(h, w.height ?? 0), 0) || 2700;
  const outline = traceFalseCeilingPolygon(room);
  const poly = fc?.polygon && fc.polygon.length >= 3 ? fc.polygon : outline;
  const recessedGrid = resolveCeilingDownlights(room);
  const fittedLights = recessedGrid.positions.length;
  const downlights = fc?.downlights ?? CEILING_DOWNLIGHT_DEFAULTS;
  const coveOn = (fc?.coveHeightMm ?? 0) > 0;
  const concealed = fc?.coveProfile === 'concealed-upward';
  const canConceal = canUseConcealedCove(room);
  const commit = (next: FalseCeiling) => {
    if (!locked) setFalseCeiling(room.id, next);
  };
  const patch = (p: Partial<FalseCeiling>) => {
    commit(mergeFalseCeiling(fc, { enabled: true, ...p }));
  };
  return (
    <fieldset disabled={locked} className="min-w-0 text-xs">
      <NumberField
        label="Recessed count"
        value={lights}
        onChange={(l) => patch({ lights: l })}
        min={0}
        max={64}
        step={1}
        unit=""
      />

      {fittedLights < lights && <p role="status">This ceiling fits {fittedLights} of {lights} recessed lights with clearance from edges and cabinets.</p>}
      {recessedGrid.generated.length > 0 && <>
        <SectionHeader title="Automatic downlights" />
        <NumberField label="Output per downlight" value={downlights.lumens} unit="lm" min={0} max={3000} step={25}
          onChange={lumens => patch({ downlights: { ...downlights, lumens } })} />
        <NumberField label="Colour temperature" value={downlights.kelvin} unit="K" min={2200} max={6500} step={100}
          onChange={kelvin => patch({ downlights: { ...downlights, kelvin } })} />
        <NumberField label="Beam angle" value={downlights.beamDeg} unit="°" min={15} max={120}
          onChange={beamDeg => patch({ downlights: { ...downlights, beamDeg } })} />
        {fc?.downlights && <button type="button" onClick={() => patch({ downlights: undefined })}
          className="ws-btn">Reset downlight settings</button>}
      </>}
      <SectionHeader title="Cove strip" />
      <ToggleField
        label="Cove lights"
        testId="false-ceiling-cove"
        value={coveOn}
        onChange={(v) => {
          const z = ceilingMountZMm(wallH, drop);
          const { ceiling } = applyCoveToggle(fc, v, poly, z);
          commit(ceiling);
        }}
      />
      {coveOn && (
        <>
          <label className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-0.5">
            Cove profile
            <select aria-label="Cove profile" className="ws-input" value={concealed ? 'concealed-upward' : 'exposed'}
              onChange={event => patch({ coveProfile: event.target.value === 'concealed-upward' ? 'concealed-upward' : undefined })}>
              <option value="exposed">Exposed strip</option>
              <option value="concealed-upward" disabled={!canConceal}>Concealed upward</option>
            </select>
          </label>
          {!canConceal && <p className="text-xs text-[color:var(--muted-foreground)]">
            Concealed lighting needs a partial ceiling panel with an open gap above it.
          </p>}
          {!(concealed && canConceal) && <NumberField
            label="Cove height"
            value={fc?.coveHeightMm ?? 80}
            onChange={(coveHeightMm) => patch({ coveHeightMm })}
            min={20}
            max={500}
            step={5}
          />}
          <NumberField
            label="Cove inset"
            value={fc?.coveInsetMm ?? 80}
            onChange={(coveInsetMm) => patch({ coveInsetMm })}
            min={0}
            max={2000}
            step={10}
          />
          <ColorField
            label="Cove color"
            value={fc?.coveColor ?? '#fff8e7'}
            onChange={(coveColor) => patch({ coveColor })}
          />
        </>
      )}
    </fieldset>
  );
}
