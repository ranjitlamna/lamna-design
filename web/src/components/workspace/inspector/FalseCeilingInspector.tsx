import type { FalseCeiling, Point2D } from '@lamna/types';
import { useDesignStore } from '../../../stores/design.store';
import { NumberField, ColorField, ToggleField, SectionHeader } from './Field';
import {
  applyCoveToggle,
  ceilingMountZMm,
  insertPolygonVertex,
  mergeFalseCeiling,
  removePolygonVertex,
  syncCoveLights,
  traceFalseCeilingPolygon,
  updatePolygonVertex,
} from '../../../lib/falseCeilingOps';

export function FalseCeilingInspector() {
  const roomId = useDesignStore((s) => s.selectedRoomId);
  const room = useDesignStore((s) => s.state.rooms.find((r) => r.id === s.selectedRoomId));
  const setFalseCeiling = useDesignStore((s) => s.setFalseCeiling);
  const setLights = useDesignStore((s) => s.setLights);

  if (!roomId || !room) {
    return <p className="p-4 text-xs text-[color:var(--muted-foreground)]">Pick a room.</p>;
  }

  const fc = room.falseCeiling;
  const enabled = !!fc?.enabled;
  const drop = fc?.dropMm ?? 200;
  const color = fc?.color ?? '#ffffff';
  const lights = fc?.lights ?? 0;
  const wallH = room.walls.reduce((h, w) => Math.max(h, w.height ?? 0), 0) || 2700;
  const outline = traceFalseCeilingPolygon(room);
  const poly = fc?.polygon && fc.polygon.length >= 3 ? fc.polygon : outline;
  const customPoly = !!(fc?.polygon && fc.polygon.length >= 3);
  const coveOn = (fc?.coveHeightMm ?? 0) > 0;

  const commit = (next: FalseCeiling, coveLights?: ReturnType<typeof applyCoveToggle>['coveLights']) => {
    setFalseCeiling(roomId, next);
    if (coveLights) {
      setLights(roomId, syncCoveLights(room.lights, coveLights));
    } else if ((next.coveHeightMm ?? 0) > 0) {
      const ring = next.polygon && next.polygon.length >= 3 ? next.polygon : outline;
      const z = ceilingMountZMm(wallH, next.dropMm);
      const { coveLights: synced } = applyCoveToggle(next, true, ring, z);
      setLights(roomId, syncCoveLights(room.lights, synced));
    }
  };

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
        onChange={(v) => {
          if (!v) {
            setFalseCeiling(roomId, null);
            setLights(roomId, syncCoveLights(room.lights, []));
            return;
          }
          commit(mergeFalseCeiling(fc, { enabled: true }));
        }}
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
          <NumberField
            label="Recessed count"
            value={lights}
            onChange={(l) => patch({ lights: l })}
            min={0}
            max={64}
            step={1}
            unit=""
          />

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
          <div className="max-h-40 overflow-auto space-y-1">
            {poly.map((pt, i) => (
              <div key={i} className="flex items-center gap-1">
                <span className="text-[10px] tabular-nums text-[color:var(--muted-foreground)] w-4">{i + 1}</span>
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
                  ×
                </button>
              </div>
            ))}
          </div>

          <SectionHeader title="Cove strip" />
          <ToggleField
            label="Cove lights"
            testId="false-ceiling-cove"
            value={coveOn}
            onChange={(v) => {
              const z = ceilingMountZMm(wallH, drop);
              const { ceiling, coveLights } = applyCoveToggle(fc, v, poly, z);
              commit(ceiling, coveLights);
            }}
          />
          {coveOn && (
            <>
              <NumberField
                label="Cove height"
                value={fc?.coveHeightMm ?? 80}
                onChange={(coveHeightMm) => patch({ coveHeightMm })}
                min={20}
                max={500}
                step={5}
              />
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
        </>
      )}
    </div>
  );
}
