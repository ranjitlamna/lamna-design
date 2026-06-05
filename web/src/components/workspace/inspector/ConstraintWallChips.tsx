import type { Constraint } from '@lamna/types';
import { useDesignStore } from '../../../stores/design.store';
import { newId } from '../../../lib/ids';

/**
 * BI-W1 — when exactly two walls in the same room are multi-selected, offer
 * quick constraint chips plus an explicit solver pass.
 */
export function ConstraintWallChips({
  roomId,
  wallA,
  wallB,
}: {
  roomId: string;
  wallA: string;
  wallB: string;
}) {
  const addConstraint = useDesignStore((s) => s.addConstraint);
  const applyConstraints = useDesignStore((s) => s.applyConstraints);
  const wallLen = useDesignStore((s) => {
    const r = s.state.rooms.find((x) => x.id === roomId);
    const w = r?.walls.find((x) => x.id === wallB);
    if (!w) return 0;
    return Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y);
  });

  const push = (c: Constraint) => {
    addConstraint(roomId, c);
  };

  const onLock = () => {
    const raw = window.prompt('Lock selected wall length (mm)', String(Math.round(wallLen || 1000)));
    if (raw == null) return;
    const v = Number(raw);
    if (!Number.isFinite(v) || v <= 0) return;
    push({ id: newId('con'), kind: 'lockDim', refs: [wallB], value: v });
  };

  const chip =
    'inline-flex items-center justify-center min-w-[2rem] rounded-md border border-[color:var(--border)] px-2 py-1 text-sm hover:bg-[color:var(--muted)]';

  return (
    <div className="mt-3 space-y-2 border-t border-[color:var(--border)] pt-3">
      <p className="text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)]">
        Constraints (two walls)
      </p>
      <div className="flex flex-wrap gap-1">
        <button
          type="button"
          className={chip}
          title="Parallel"
          onClick={() => push({ id: newId('con'), kind: 'parallel', refs: [wallA, wallB] })}
        >
          ∥
        </button>
        <button
          type="button"
          className={chip}
          title="Perpendicular"
          onClick={() => push({ id: newId('con'), kind: 'perpendicular', refs: [wallA, wallB] })}
        >
          ⟂
        </button>
        <button
          type="button"
          className={chip}
          title="Equal length"
          onClick={() => push({ id: newId('con'), kind: 'equal', refs: [wallA, wallB] })}
        >
          =
        </button>
        <button type="button" className={chip} title="Lock dimension (second wall)" onClick={onLock}>
          🔒
        </button>
      </div>
      <button
        type="button"
        onClick={() => applyConstraints(roomId)}
        className="w-full rounded-md border border-[color:var(--border)] bg-[color:var(--muted)] px-2 py-1.5 text-[11px] font-medium hover:opacity-90"
      >
        Apply constraints (solver)
      </button>
    </div>
  );
}
