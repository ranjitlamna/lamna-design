import { useDesignStore } from '../../../stores/design.store';
import { useWorkspace } from '../../../stores/workspace.store';
import { Field, NumberField, SectionHeader } from './Field';
import { TrashIcon } from '@heroicons/react/24/outline';
import type { Stair } from '@lamna/types';

/**
 * T-B1 — Parametric stair editing (straight / L / U / spiral fields from schema).
 */
export function StairInspector({ stairId }: { stairId: string }) {
  const displayUnit = useWorkspace((s) => s.displayLengthUnit);
  const roomId = useDesignStore((s) => s.selectedRoomId);
  const floors = useDesignStore(s => s.state.floors
    ?? s.state.buildings?.find(building => building.id === s.state.activeBuildingId)?.floors);
  const activeFloorId = useDesignStore(s => s.state.activeFloorId);
  const stair = useDesignStore((s) =>
    s.state.rooms.find((r) => r.id === s.selectedRoomId)?.stairs?.find((t) => t.id === stairId)
  );
  const updateStair = useDesignStore((s) => s.updateStair);
  const removeStair = useDesignStore((s) => s.removeStair);

  if (!roomId || !stair) {
    return <p className="p-4 text-xs text-[color:var(--muted-foreground)]">Stair not found.</p>;
  }

  const set = (patch: Partial<Stair>) => updateStair(roomId, stairId, patch);
  const lower = floors?.find(floor => floor.id === (stair.fromFloorId ?? activeFloorId ?? floors[0]?.id));
  const upper = floors?.find(floor => floor.id === stair.toFloorId);
  const rise = stair.steps * stair.riserHeight;
  const floorRise = lower && upper ? upper.elevation - lower.elevation : undefined;

  return (
    <div className="p-3">
      <header className="flex items-center justify-between gap-2 pb-2 border-b border-[color:var(--border)] mb-2">
        <div>
          <p className="text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)]">Stair</p>
          <h3 className="text-sm font-semibold capitalize">{stair.kind} flight</h3>
        </div>
        <button
          type="button"
          onClick={() => removeStair(roomId, stairId)}
          className="rounded-md p-1.5 text-red-600 hover:bg-red-500/10"
          title="Remove stair"
          aria-label="Remove stair"
        >
          <TrashIcon className="size-4" />
        </button>
      </header>

      <SectionHeader title="Flight" />
      <Field label="Kind">
        <select
          className="ws-input"
          value={stair.kind}
          onChange={(e) => set({ kind: e.target.value as Stair['kind'] })}
        >
          <option value="straight">Straight</option>
          <option value="L">L</option>
          <option value="U">U</option>
          <option value="spiral">Spiral</option>
        </select>
      </Field>
      {stair.kind === 'L' && (
        <div className="mb-2">
          <Field label="Turn">
            <select
              className="ws-input"
              value={stair.turn ?? 'left'}
              onChange={(e) => set({ turn: e.target.value as 'left' | 'right' })}
            >
              <option value="left">Left</option>
              <option value="right">Right</option>
            </select>
          </Field>
        </div>
      )}
      <NumberField
        label="Orientation (°)"
        value={Math.round(stair.orientation ?? 0)}
        onChange={(orientation) => set({ orientation })}
        min={-360}
        max={360}
        step={1}
        unit="°"
      />
      <NumberField
        label="Tread width (mm)"
        value={stair.width}
        onChange={(width) => set({ width })}
        min={200}
        max={2000}
        step={10}
      />
      <NumberField
        label="Tread depth (mm)"
        value={stair.treadDepth}
        onChange={(treadDepth) => set({ treadDepth })}
        min={150}
        max={400}
        step={5}
      />
      <NumberField
        label="Riser height (mm)"
        value={stair.riserHeight}
        onChange={(riserHeight) => set({ riserHeight })}
        min={150}
        max={250}
        step={1}
      />
      <NumberField
        label="Steps (risers)"
        value={stair.steps}
        onChange={(steps) => set({ steps: Math.round(Math.min(60, Math.max(2, steps))) })}
        min={2}
        max={60}
        step={1}
      />
      {stair.kind === 'spiral' && (
        <>
          <NumberField
            label="Centre radius (mm)"
            value={stair.centerRadius ?? 900}
            onChange={(centerRadius) => set({ centerRadius })}
            min={400}
            max={3000}
            step={20}
          />
          <NumberField
            label="Tread sweep (°)"
            value={stair.treadAngleDeg ?? 30}
            onChange={(treadAngleDeg) => set({ treadAngleDeg })}
            min={5}
            max={60}
            step={1}
            unit="°"
          />
        </>
      )}

      <SectionHeader title="Stringer" />
      <Field label="Stringer style">
        <select
          className="ws-input"
          value={stair.stringerStyle ?? 'closed'}
          onChange={(e) =>
            set({ stringerStyle: e.target.value as NonNullable<Stair['stringerStyle']> })
          }
        >
          <option value="closed">Closed</option>
          <option value="open">Open (sawtooth)</option>
          <option value="mono">Mono beam</option>
          <option value="none">None</option>
        </select>
      </Field>

      <SectionHeader title="Railing" />
      <label className="flex items-center gap-2 text-[11px] mb-1">
        <input
          type="checkbox"
          checked={!!stair.railing}
          onChange={(e) =>
            e.target.checked
              ? set({ railing: { sides: 'both', height: 900, style: 'vertical-bar', postSpacing: 900 } })
              : set({ railing: undefined })
          }
        />
        Enable railing
      </label>
      {stair.railing && (
        <>
          <Field label="Railing sides">
            <select
              className="ws-input"
              value={stair.railing.sides ?? 'both'}
              onChange={(e) =>
                set({ railing: { ...stair.railing!, sides: e.target.value as 'left' | 'right' | 'both' } })
              }
            >
              <option value="both">Both sides</option>
              <option value="left">Left</option>
              <option value="right">Right</option>
            </select>
          </Field>
          <NumberField
            label="Rail height (mm)"
            value={stair.railing.height ?? 900}
            onChange={(height) => set({ railing: { ...stair.railing!, height } })}
            min={600}
            max={1200}
            step={10}
          />
          <Field label="Railing style">
            <select
              className="ws-input"
              value={stair.railing.style ?? 'vertical-bar'}
              onChange={(e) =>
                set({
                  railing: {
                    ...stair.railing!,
                    style: e.target.value as NonNullable<Stair['railing']>['style'],
                  },
                })
              }
            >
              <option value="vertical-bar">Vertical bar</option>
              <option value="horizontal-cable">Horizontal cable</option>
              <option value="glass-panel">Glass panel</option>
            </select>
          </Field>
        </>
      )}

      <SectionHeader title="Floors (optional)" />
      {(['fromFloorId', 'toFloorId'] as const).map(field => <Field key={field} label={field === 'fromFloorId' ? 'Start floor' : 'Landing floor'}>
        <select className="ws-input" value={stair[field] ?? ''} onChange={event => set({ [field]: event.target.value || undefined })}>
          <option value="">{field === 'fromFloorId' ? 'Current floor' : 'Unlinked'}</option>
          {stair[field] && !floors?.some(floor => floor.id === stair[field]) && <option value={stair[field]}>Missing floor</option>}
          {floors?.map(floor => <option key={floor.id} value={floor.id}>{floor.name}</option>)}
        </select>
      </Field>)}
      {stair.toFloorId && (floorRise === undefined || floorRise <= 0 || Math.abs(floorRise - rise) > 1) &&
        <p role="alert" className="mt-2 text-xs text-amber-700">
          {floorRise === undefined || floorRise <= 0 ? 'Choose a landing floor above the start floor.'
            : `The stair rises ${Math.round(rise)} mm. The floor levels differ by ${Math.round(floorRise)} mm.`}
        </p>}
      <p className="text-[10px] text-[color:var(--muted-foreground)] mt-2">
        Vertical run ≈ {Math.round(stair.steps * stair.riserHeight)} mm · Plan units ({displayUnit}) follow
        workspace display prefs.
      </p>
    </div>
  );
}
