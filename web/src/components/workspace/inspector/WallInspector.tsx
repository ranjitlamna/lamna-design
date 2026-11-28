import { useState } from 'react';
import { setoutMm, wallSetout, wallLength, drawingUnitNumbers, drawingUnitLabel } from '@lamna/parametric';
import { formatLengthMm } from '../../../lib/lengthDisplay';
import { newId } from '../../../lib/ids';
import { useDesignStore } from '../../../stores/design.store';
import { useWorkspace } from '../../../stores/workspace.store';
import { NumberField, ColorField, SectionHeader, ToggleField } from './Field';
import { TrashIcon } from '@heroicons/react/24/outline';

export function WallInspector({ wallId }: { wallId: string }) {
  const displayUnit = useWorkspace((s) => s.displayLengthUnit);
  const roomId = useDesignStore((s) => s.selectedRoomId);
  const room = useDesignStore(s => s.state.rooms.find(r => r.id === s.selectedRoomId));
  const walls = room?.walls;
  const wall = walls?.find(w => w.id === wallId);
  const treatment = useDesignStore((s) =>
    s.state.rooms.find((r) => r.id === s.selectedRoomId)?.wallTreatments?.find((t) => t.wallId === wallId)
  );
  const addConstraint = useDesignStore((s) => s.addConstraint);
  const removeWall = useDesignStore((s) => s.removeWall);
  const updateWall = useDesignStore((s) => s.updateWall);
  const splitWall = useDesignStore(s => s.splitWall);
  const translateWall = useDesignStore(s => s.translateWall);
  const [splitAt, setSplitAt] = useState('');
  const setWallPaint = useDesignStore((s) => s.setWallPaint);
  const setWallSidePaint = useDesignStore((s) => s.setWallSidePaint);
  const setWallShapeMask = useDesignStore((s) => s.setWallShapeMask);
  const [anchor, setAnchor] = useState<'start' | 'end'>('end');

  if (!roomId || !wall) {
    return <p className="p-4 text-xs text-[color:var(--muted-foreground)]">Wall not found.</p>;
  }
  const dx = wall.end.x - wall.start.x;
  const dy = wall.end.y - wall.start.y;
  const length = Math.hypot(dx, dy);
  const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
  const ph = wall.partialHeight;
  const units = drawingUnitNumbers(room!);
  const span = wallSetout(wall, walls!);

  return (
    <div className="p-3">
      <header className="flex items-center justify-between gap-2 pb-2 border-b border-[color:var(--border)] mb-2">
        <div>
          <p className="text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)]">Wall</p>
          <h3 className="text-sm font-semibold">{wall.id.slice(0, 6)}</h3>
        </div>
        <button
          type="button"
          onClick={() => removeWall(roomId, wallId)}
          className="rounded-md p-1.5 text-red-600 hover:bg-red-500/10"
          title="Remove wall and its openings, finishes, mouldings, constraints and automatic dimensions"
          aria-label="Remove wall"
        >
          <TrashIcon className="size-4" />
        </button>
      </header>

      <SectionHeader title="Geometry" />
      <NumberField
        label={span.datum === 'Arc length' ? 'Chord (mm)' : 'Centreline (mm)'}
        value={Math.round(length)}
        min={50}
        max={50000}
        step={10}
        onChange={(next) => {
          if (next < 50) return;
          addConstraint(roomId, { id: newId('con'), kind: 'lockDim', refs: [wall.id], value: next, anchor });
        }}
      />
      <label className="mb-1 flex items-center justify-between gap-2 text-[11px] text-[color:var(--muted-foreground)]">
        <span>Fixed end</span>
        <select
          aria-label="Wall length anchor"
          className="ws-input h-7 text-[11px]"
          value={anchor}
          onChange={(e) => setAnchor(e.target.value === 'start' ? 'start' : 'end')}
        >
          <option value="end">A stays, B moves</option>
          <option value="start">B stays, A moves</option>
        </select>
      </label>
      <p className="text-[10px] text-[color:var(--muted-foreground)] -mt-1 mb-1 tabular-nums">
        {formatLengthMm(wallLength(wall), displayUnit)} along the wall axis.
        {span.datum === 'Inside faces' && ` Inside ${setoutMm(span.end - span.start)} mm. Outside ${setoutMm(2 * length - (span.end - span.start))} mm.`}
      </p>
      <NumberField label="Angle" value={Math.round(angleDeg)} onChange={() => undefined} disabled unit="°" />
      <form className="grid gap-1 py-1" onSubmit={e => {
        e.preventDefault();
        splitWall(roomId, wallId, Number(splitAt));
      }}>
        <label className="flex-1 text-xs">{wall.shape === 'arc' ? 'Split along arc from start (mm)' : 'Split from start (mm)'}
          <input className="ws-input w-full" type="number" min={50} max={wallLength(wall) - 50} step="any" required value={splitAt} onChange={e => setSplitAt(e.target.value)} />
        </label>
        <button type="submit" className="ws-button justify-self-end text-xs">Split wall</button>
      </form>
      <NumberField
        label="Height (mm)"
        reviewSharedChanges
        value={wall.height}
        onChange={(height) => updateWall(roomId, wallId, { height })}
        min={500}
        max={6000}
        step={10}
      />
      <NumberField
        label="Thickness (mm)"
        reviewSharedChanges
        value={wall.thickness}
        onChange={(thickness) => updateWall(roomId, wallId, { thickness })}
        min={50}
        max={600}
        step={5}
      />

      <SectionHeader title="Partial height (knee / half wall)" />
      <p className="text-[10px] text-[color:var(--muted-foreground)] mb-1 leading-snug">
        When set, renderers clip the wall between bottom and top (mm above slab). Leave cleared for full-height.
      </p>
      <NumberField
        label="Bottom (mm)"
        value={ph?.bottom ?? 0}
        onChange={(bottom) =>
          updateWall(roomId, wallId, {
            partialHeight: { bottom, top: ph?.top ?? Math.min(wall.height, wall.height) },
          })
        }
        min={0}
        max={wall.height - 50}
        step={10}
      />
      <NumberField
        label="Top (mm)"
        value={ph?.top ?? wall.height}
        onChange={(top) =>
          updateWall(roomId, wallId, {
            partialHeight: { bottom: ph?.bottom ?? 0, top },
          })
        }
        min={100}
        max={wall.height}
        step={10}
      />
      {ph && (
        <button
          type="button"
          onClick={() => updateWall(roomId, wallId, { partialHeight: undefined })}
          className="mt-1 text-[11px] text-[color:var(--muted-foreground)] hover:text-[color:var(--foreground)]"
        >
          Clear partial height (full wall)
        </button>
      )}

      <SectionHeader title="Endpoints" />
      <form key={wallId} className="space-y-1 pb-2" onSubmit={e => {
        e.preventDefault();
        const form = e.currentTarget;
        const data = new FormData(form);
        if (translateWall(roomId, wallId, Number(data.get('dx')), Number(data.get('dy')), data.getAll('moduleId').map(String))) form.reset();
      }}>
        <p className="text-xs">Move wall along the plan axes (mm)</p>
        <div className="grid">
          <label className="min-w-0 flex-1 text-xs">Move X (mm)
            <input name="dx" className="ws-input w-full" type="number" step="any" required defaultValue="0" />
          </label>
          <label className="min-w-0 flex-1 text-xs">Move Y (mm)
            <input name="dy" className="ws-input w-full" type="number" step="any" required defaultValue="0" />
          </label>
        </div>
        {room!.modules.length > 0 && <details>
          <summary className="cursor-pointer text-xs">Move cabinets with wall</summary>
          <p className="text-xs">Select the units to move with this wall. Linked worktops follow their supports.</p>
          {room!.modules.filter(m => m.type !== 'massing').map(m =>
            <label key={m.id} className="flex items-center gap-2 text-xs">
              <input type="checkbox" name="moduleId" value={m.id} />
              {drawingUnitLabel(units.get(m.id)!)} · {m.catalogItemId || m.type} · {m.width} mm
            </label>)}
        </details>}
        <button type="submit" className="ws-button text-xs">Move wall</button>
      </form>
      <NumberField label="Start X" value={Math.round(wall.start.x)} onChange={() => undefined} disabled />
      <NumberField label="Start Y" value={Math.round(wall.start.y)} onChange={() => undefined} disabled />
      <NumberField label="End X" value={Math.round(wall.end.x)} onChange={() => undefined} disabled />
      <NumberField label="End Y" value={Math.round(wall.end.y)} onChange={() => undefined} disabled />

      <SectionHeader title="Finish" />
      <ColorField
        label="Paint"
        value={treatment?.paintColor ?? '#ffffff'}
        onChange={(v) => setWallPaint(roomId, wallId, v)}
      />
      {treatment?.paintColor && (
        <button
          type="button"
          onClick={() => setWallPaint(roomId, wallId, null)}
          className="mt-1 text-[11px] text-[color:var(--muted-foreground)] hover:text-[color:var(--foreground)]"
        >
          Clear paint
        </button>
      )}

      <SectionHeader title="Per-side overrides" />
      <ColorField
        label="Inside"
        value={treatment?.inside?.paintColor ?? treatment?.paintColor ?? '#ffffff'}
        onChange={(v) => setWallSidePaint(roomId, wallId, 'inside', v)}
      />
      {treatment?.inside?.paintColor && (
        <button
          type="button"
          onClick={() => setWallSidePaint(roomId, wallId, 'inside', null)}
          className="mt-1 text-[11px] text-[color:var(--muted-foreground)] hover:text-[color:var(--foreground)]"
        >
          Clear inside
        </button>
      )}
      <ColorField
        label="Outside"
        value={treatment?.outside?.paintColor ?? treatment?.paintColor ?? '#ffffff'}
        onChange={(v) => setWallSidePaint(roomId, wallId, 'outside', v)}
      />
      {treatment?.outside?.paintColor && (
        <button
          type="button"
          onClick={() => setWallSidePaint(roomId, wallId, 'outside', null)}
          className="mt-1 text-[11px] text-[color:var(--muted-foreground)] hover:text-[color:var(--foreground)]"
        >
          Clear outside
        </button>
      )}

      <SectionHeader title="Shape mask" />
      <p className="text-[10px] text-[color:var(--muted-foreground)] mb-1 leading-snug">
        0–1 window on the wall face. Along = length (u), up = slab to head (v). Empty = full wall.
      </p>
      <ToggleField
        label="Custom region"
        value={!!treatment?.shapeMask}
        onChange={(v) =>
          setWallShapeMask(
            roomId,
            wallId,
            v ? { u0: 0.25, u1: 0.75, v0: 0, v1: 1 } : null
          )
        }
      />
      {treatment?.shapeMask && (
        <>
          <NumberField
            label="Along start (u0)"
            value={treatment.shapeMask.u0}
            onChange={(u0) =>
              setWallShapeMask(roomId, wallId, { ...treatment.shapeMask!, u0 })
            }
            min={0}
            max={1}
            step={0.05}
            unit=""
          />
          <NumberField
            label="Along end (u1)"
            value={treatment.shapeMask.u1}
            onChange={(u1) =>
              setWallShapeMask(roomId, wallId, { ...treatment.shapeMask!, u1 })
            }
            min={0}
            max={1}
            step={0.05}
            unit=""
          />
          <NumberField
            label="Height start (v0)"
            value={treatment.shapeMask.v0}
            onChange={(v0) =>
              setWallShapeMask(roomId, wallId, { ...treatment.shapeMask!, v0 })
            }
            min={0}
            max={1}
            step={0.05}
            unit=""
          />
          <NumberField
            label="Height end (v1)"
            value={treatment.shapeMask.v1}
            onChange={(v1) =>
              setWallShapeMask(roomId, wallId, { ...treatment.shapeMask!, v1 })
            }
            min={0}
            max={1}
            step={0.05}
            unit=""
          />
        </>
      )}
    </div>
  );
}
