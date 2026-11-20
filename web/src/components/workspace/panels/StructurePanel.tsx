import { useMemo, useState } from 'react';
import { ArrowsUpDownIcon, PlusIcon, TrashIcon } from '@heroicons/react/24/outline';
import { useDesignStore } from '../../../stores/design.store';
import { newId } from '../../../lib/ids';
import { autoDimensionRoom, computeStair, checkStair, STAIR_CODE_REGIONS, type CodeRegion } from '@lamna/parametric';
import type { Constraint } from '@lamna/types';

/**
 * Structure panel — surfaces three design primitives that previously had no UI
 * affordance: stairs (kind/run/rise), section planes (vertical cuts) and the
 * constraint solver (parallel/perpendicular/equal/lockDim plus coincident, lockX, lockY, collinear).
 *
 * The panel is intentionally compact: each primitive has a single Add row and
 * a list with delete + key fields. Heavier editors (drag handles, parametric
 * tweaks) live on the inspector for the selected entity.
 */
export function StructurePanel() {
  const room = useDesignStore((s) => s.state.rooms.find((r) => r.id === s.selectedRoomId) ?? s.state.rooms[0]);
  const addStair = useDesignStore((s) => s.addStair);
  const removeStair = useDesignStore((s) => s.removeStair);
  const updateStair = useDesignStore((s) => s.updateStair);
  const addSection = useDesignStore((s) => s.addSectionPlane);
  const removeSection = useDesignStore((s) => s.removeSectionPlane);
  const updateSectionPlane = useDesignStore((s) => s.updateSectionPlane);
  const replaceRoomLinearDimensions = useDesignStore((s) => s.replaceRoomLinearDimensions);
  const addConstraint = useDesignStore((s) => s.addConstraint);
  const removeConstraint = useDesignStore((s) => s.removeConstraint);
  const applyConstraints = useDesignStore((s) => s.applyConstraints);
  const [constraintKind, setConstraintKind] = useState<Constraint['kind']>('parallel');
  const [refA, setRefA] = useState<string>('');
  const [refB, setRefB] = useState<string>('');
  const [lockMm, setLockMm] = useState<number>(2400);

  const wallsList = useMemo(() => (room?.walls ?? []).map((w, i) => ({ id: w.id, label: `Wall ${i + 1}` })), [room?.walls]);

  if (!room) {
    return (
      <p className="p-4 text-xs text-[color:var(--muted-foreground)]">
        No room selected.
      </p>
    );
  }

  const onAddStair = () => {
    addStair(room.id, {
      id: newId('stair'),
      kind: 'straight',
      position: { x: 0, y: 0 },
      orientation: 0,
      width: 1000,
      steps: 14,
      treadDepth: 280,
      riserHeight: 175,
    });
  };

  const onAddSection = () => {
    // Default plane: 4m horizontal cut at y=0 - users will drag end-points later.
    const n = (room.sectionPlanes?.length ?? 0) + 1;
    const label = `Section ${n}`;
    addSection(room.id, {
      id: newId('sec'),
      start: { x: 0, y: 0 },
      end: { x: 4000, y: 0 },
      viewDirection: 'right',
      name: label,
      label,
    });
  };

  const onAddConstraint = () => {
    const singleWall = constraintKind === 'lockDim' || constraintKind === 'lockX' || constraintKind === 'lockY';
    if (singleWall) {
      if (!refA) return;
      addConstraint(room.id, {
        id: newId('cons'),
        kind: constraintKind,
        refs: [refA],
        ...(constraintKind === 'lockDim' ? { value: lockMm } : {}),
      });
    } else {
      if (!refA || !refB || refA === refB) return;
      addConstraint(room.id, {
        id: newId('cons'),
        kind: constraintKind,
        refs: [refA, refB],
      });
    }
  };

  return (
    <div className="h-full flex flex-col text-xs">
      <header className="border-b border-[color:var(--border)] px-3 py-2 flex items-center gap-2">
        <ArrowsUpDownIcon className="size-3.5" />
        <span className="font-semibold">Structure</span>
      </header>

      <div className="flex-1 overflow-auto divide-y divide-[color:var(--border)]">
        {/* -- Auto-dimension -- */}
        <section className="p-3 space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)]">
              Dimensions
            </h4>
            <button
              type="button"
              onClick={() => {
                const dims = autoDimensionRoom(room.walls, room.doors ?? [], room.windows ?? []);
                const next = dims.map((d) => ({ ...d, id: newId('dim') }));
                replaceRoomLinearDimensions(room.id, next);
                if (next.length === 0) {
                  alert('No walls available to dimension.');
                }
              }}
              className="inline-flex items-center gap-1 rounded-md border border-[color:var(--border)] px-1.5 py-0.5 text-[10px] hover:bg-[color:var(--muted)]"
            >
              <PlusIcon className="size-3" />
              Auto-dim all walls
            </button>
          </div>
          <p className="text-[10px] text-[color:var(--muted-foreground)]">
            Replaces all linear dimensions in the active room with fresh overall +
            opening + per-opening chains for every wall. Re-run after layout changes
            to refresh.
          </p>
        </section>

        {/* -- Stairs -- */}
        <section className="p-3 space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)]">
              Stairs
            </h4>
            <button
              type="button"
              onClick={onAddStair}
              className="inline-flex items-center gap-1 rounded-md border border-[color:var(--border)] px-1.5 py-0.5 text-[10px] hover:bg-[color:var(--muted)]"
            >
              <PlusIcon className="size-3" />
              Add stair
            </button>
          </div>
          {(room.stairs ?? []).length === 0 ? (
            <p className="text-[10px] text-[color:var(--muted-foreground)]">
              No stairs. Add one to connect floors.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {(room.stairs ?? []).map((st) => {
                const g = computeStair(st);
                return (
                  <li key={st.id} className="rounded border border-[color:var(--border)] p-2">
                    <div className="flex items-center gap-2">
                      <select
                        value={st.kind}
                        onChange={(e) =>
                          updateStair(room.id, st.id, {
                            kind: e.target.value as 'straight' | 'L' | 'U' | 'spiral',
                          })
                        }
                        className="ws-input h-6 text-[11px]"
                      >
                        <option value="straight">Straight</option>
                        <option value="L">L-shape</option>
                        <option value="U">U-shape</option>
                        <option value="spiral">Spiral</option>
                      </select>
                      <span className="text-[10px] text-[color:var(--muted-foreground)] tabular-nums">
                        run {Math.round(g.totalRun)}mm · rise {Math.round(g.totalRise)}mm
                      </span>
                      <button
                        type="button"
                        onClick={() => removeStair(room.id, st.id)}
                        className="ml-auto text-[color:var(--muted-foreground)] hover:text-red-600"
                        title="Delete stair"
                      >
                        <TrashIcon className="size-3.5" />
                      </button>
                    </div>
                    <div className="mt-1.5 grid grid-cols-3 gap-1">
                      <NumField
                        label="Steps"
                        value={st.steps}
                        onChange={(n) => updateStair(room.id, st.id, { steps: Math.max(2, Math.round(n)) })}
                      />
                      <NumField
                        label="Tread"
                        value={st.treadDepth}
                        onChange={(n) => updateStair(room.id, st.id, { treadDepth: n })}
                      />
                      <NumField
                        label="Rise"
                        value={st.riserHeight}
                        onChange={(n) => updateStair(room.id, st.id, { riserHeight: n })}
                      />
                    </div>
                    <StairCodeBadge stair={st} />
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* -- Section planes -- */}
        <section className="p-3 space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)]">
              Section planes
            </h4>
            <button
              type="button"
              onClick={onAddSection}
              className="inline-flex items-center gap-1 rounded-md border border-[color:var(--border)] px-1.5 py-0.5 text-[10px] hover:bg-[color:var(--muted)]"
            >
              <PlusIcon className="size-3" />
              Add section
            </button>
          </div>
          {(room.sectionPlanes ?? []).length === 0 ? (
            <p className="text-[10px] text-[color:var(--muted-foreground)]">
              No section planes. Sections drive the elevation pane.
            </p>
          ) : (
            <ul className="space-y-1">
              {(room.sectionPlanes ?? []).map((p) => (
                <li
                  key={p.id}
                  className="flex flex-col gap-1 rounded border border-[color:var(--border)] px-2 py-1"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] flex-1 truncate">{p.name ?? p.label ?? p.id.slice(0, 6)}</span>
                    <span className="text-[10px] text-[color:var(--muted-foreground)] tabular-nums">
                      {Math.round(Math.hypot(p.end.x - p.start.x, p.end.y - p.start.y))}mm
                    </span>
                    <button
                      type="button"
                      onClick={() => removeSection(room.id, p.id)}
                      className="text-[color:var(--muted-foreground)] hover:text-red-600"
                      title="Delete section plane"
                    >
                      <TrashIcon className="size-3.5" />
                    </button>
                  </div>
                  <label className="flex items-center gap-1.5 text-[9px] text-[color:var(--muted-foreground)]">
                    clip
                    <input
                      type="number"
                      className="w-16 rounded border border-[color:var(--border)] bg-[color:var(--background)] px-0.5 py-0.5"
                      value={p.clipDistanceMm ?? ''}
                      min={500}
                      max={100000}
                      placeholder="5000"
                      onChange={(e) => {
                        const v = e.target.value === '' ? undefined : Number(e.target.value);
                        if (v !== undefined && (!Number.isFinite(v) || v < 500)) return;
                        updateSectionPlane(room.id, p.id, { clipDistanceMm: v });
                      }}
                    />
                    <span>mm 3D</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* -- Constraints -- */}
        <section className="p-3 space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)]">
              Constraints
            </h4>
            <button
              type="button"
              onClick={() => applyConstraints(room.id)}
              className="rounded-md bg-emerald-600 text-white px-2 py-0.5 text-[10px] hover:bg-emerald-500 disabled:opacity-50"
              disabled={(room.constraints ?? []).length === 0}
              title="Run the solver across all constraints"
            >
              Solve
            </button>
          </div>
          <div className="grid grid-cols-[auto_1fr_1fr_auto] gap-1 items-center">
            <select
              value={constraintKind}
              onChange={(e) => setConstraintKind(e.target.value as Constraint['kind'])}
              className="ws-input h-6 text-[11px] col-span-1"
            >
              <option value="parallel">parallel</option>
              <option value="perpendicular">perpendicular</option>
              <option value="equal">equal-len</option>
              <option value="lockDim">lockDim</option>
              <option value="coincident">coincident</option>
              <option value="lockX">lockX</option>
              <option value="lockY">lockY</option>
              <option value="collinear">collinear</option>
            </select>
            <select
              value={refA}
              onChange={(e) => setRefA(e.target.value)}
              className="ws-input h-6 text-[11px]"
            >
              <option value="">wall A…</option>
              {wallsList.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.label}
                </option>
              ))}
            </select>
            {constraintKind === 'lockDim' ? (
              <input
                type="number"
                value={lockMm}
                onChange={(e) => setLockMm(Number(e.target.value))}
                className="ws-input h-6 text-[11px] tabular-nums"
                placeholder="mm"
              />
            ) : constraintKind === 'lockX' || constraintKind === 'lockY' ? (
              <span className="text-[10px] text-[color:var(--muted-foreground)]">one wall</span>
            ) : (
              <select
                value={refB}
                onChange={(e) => setRefB(e.target.value)}
                className="ws-input h-6 text-[11px]"
              >
                <option value="">wall B…</option>
                {wallsList.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.label}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={onAddConstraint}
              aria-label="Add constraint"
              className="rounded-md border border-[color:var(--border)] px-1.5 py-0.5 text-[10px] hover:bg-[color:var(--muted)]"
            >
              <PlusIcon className="size-3" />
            </button>
          </div>
          {(room.constraints ?? []).length === 0 ? (
            <p className="text-[10px] text-[color:var(--muted-foreground)]">
              No constraints yet. Use the solver to enforce parallel walls,
              equal lengths, or fixed dimensions.
            </p>
          ) : (
            <ul className="space-y-1">
              {(room.constraints ?? []).map((c) => (
                <li
                  key={c.id}
                  className="flex items-center gap-2 rounded border border-[color:var(--border)] px-2 py-1"
                >
                  <span className="text-[11px] uppercase tracking-wider w-20 text-[color:var(--muted-foreground)]">
                    {c.kind}
                  </span>
                  <span className="text-[11px] truncate flex-1">
                    {c.kind === 'lockDim'
                      ? `${c.refs[0]?.slice(0, 6)} = ${c.value}mm`
                      : c.kind === 'lockX' || c.kind === 'lockY'
                        ? `${c.refs[0]?.slice(0, 6)} ${c.kind}`
                        : `${c.refs[0]?.slice(0, 6)} ↔ ${c.refs[1]?.slice(0, 6)}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeConstraint(room.id, c.id)}
                    className="text-[color:var(--muted-foreground)] hover:text-red-600"
                    title="Remove constraint"
                  >
                    <TrashIcon className="size-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

/**
 * Inline building-code validator. Shows a chip for each issue returned by
 * `checkStair()` against the user's chosen code preset (defaulting to IRC
 * — US residential — but selectable per stair so an Indian project can
 * choose IS without affecting other stairs).
 */
function StairCodeBadge({ stair }: { stair: import('@lamna/types').Stair }) {
  const [region, setRegion] = useState<CodeRegion>('IRC');
  const issues = checkStair(stair, region);
  return (
    <div className="mt-2 space-y-1">
      <div className="flex items-center gap-1">
        <span className="text-[9px] uppercase tracking-wider text-[color:var(--muted-foreground)]">
          Code
        </span>
        <select
          value={region}
          onChange={(e) => setRegion(e.target.value as CodeRegion)}
          className="ws-input h-5 text-[10px]"
        >
          {STAIR_CODE_REGIONS.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
        {issues.length === 0 && (
          <span className="text-[10px] text-emerald-600">All checks pass</span>
        )}
      </div>
      {issues.length > 0 && (
        <ul className="space-y-0.5">
          {issues.map((iss) => (
            <li
              key={iss.code}
              className={
                'text-[10px] leading-tight ' +
                (iss.severity === 'error'
                  ? 'text-red-600'
                  : iss.severity === 'warning'
                    ? 'text-amber-600'
                    : 'text-[color:var(--muted-foreground)]')
              }
            >
              <span className="font-mono mr-1">{iss.severity[0]?.toUpperCase()}</span>
              {iss.message}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function NumField({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  return (
    <label className="flex flex-col gap-0.5">
      <span className="text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)]">
        {label}
      </span>
      <input
        type="number"
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="ws-input h-6 text-[11px] tabular-nums"
      />
    </label>
  );
}
