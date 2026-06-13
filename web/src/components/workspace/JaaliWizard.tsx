import { useEffect, useMemo, useState } from 'react';
import { XMarkIcon } from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import type { Module } from '@lamna/types';
import { useDesignStore } from '../../stores/design.store';
import { useWorkspaceStore } from '../../stores/workspace.store';
import {
  expectedJaaliInstanceCount,
  previewJaaliCutlist,
  type JaaliMotif,
} from '../../lib/jaaliApply';
import { newId } from '../../lib/ids';

const STEPS = ['Target panel', 'Motif', 'Array', 'Preview', 'Cutlist'] as const;

interface JaaliWizardProps {
  open: boolean;
  onClose: () => void;
}

export function JaaliWizard({ open, onClose }: JaaliWizardProps) {
  const rooms = useDesignStore((s) => s.state.rooms);
  const selectedRoomId = useDesignStore((s) => s.selectedRoomId);
  const selectedModuleId = useDesignStore((s) => s.selectedModuleId);
  const applyJaaliPattern = useDesignStore((s) => s.applyJaaliPattern);
  const selection = useWorkspaceStore((s) => s.selection);
  const setTool = useWorkspaceStore((s) => s.setTool);

  const [step, setStep] = useState(0);
  const [roomId, setRoomId] = useState('');
  const [targetModuleId, setTargetModuleId] = useState('');
  const [motifKind, setMotifKind] = useState<'rect' | 'existing'>('rect');
  const [motifWidth, setMotifWidth] = useState(80);
  const [motifHeight, setMotifHeight] = useState(120);
  const [motifElev, setMotifElev] = useState(200);
  const [arrayMode, setArrayMode] = useState<'grid' | 'radial'>('grid');
  const [countX, setCountX] = useState(4);
  const [countY, setCountY] = useState(3);
  const [dxMm, setDxMm] = useState(120);
  const [dyMm, setDyMm] = useState(120);
  const [radialCount, setRadialCount] = useState(8);

  const activeRoom = rooms.find((r) => r.id === roomId) ?? rooms.find((r) => r.id === selectedRoomId);
  const modules = activeRoom?.modules ?? [];

  const selectedSweepId =
    selection.kind === 'sweep-solid' && selection.id && selection.parentId === activeRoom?.id
      ? selection.id
      : '';

  useEffect(() => {
    if (!open) return;
    setStep(0);
    const rid = selectedRoomId ?? rooms[0]?.id ?? '';
    setRoomId(rid);
    const room = rooms.find((r) => r.id === rid);
    const modId =
      selectedModuleId && room?.modules.some((m) => m.id === selectedModuleId)
        ? selectedModuleId
        : room?.modules[0]?.id ?? '';
    setTargetModuleId(modId);
    if (selectedSweepId) setMotifKind('existing');
  }, [open, rooms, selectedRoomId, selectedModuleId, selectedSweepId]);

  const targetModule = modules.find((m) => m.id === targetModuleId) ?? null;

  const arrayOpts =
    arrayMode === 'grid'
      ? ({ mode: 'grid' as const, countX, countY, dxMm, dyMm })
      : ({ mode: 'radial' as const, count: radialCount, sweepDeg: 360 });

  const motif: JaaliMotif | null = useMemo(() => {
    if (motifKind === 'existing') {
      if (!selectedSweepId) return null;
      return { kind: 'existing', sweepSolidId: selectedSweepId };
    }
    return {
      kind: 'rect',
      widthMm: motifWidth,
      heightMm: motifHeight,
      elevationMm: motifElev,
    };
  }, [motifKind, selectedSweepId, motifWidth, motifHeight, motifElev]);

  const preview = useMemo(() => {
    if (!activeRoom || !targetModule || !motif) return null;
    try {
      return previewJaaliCutlist(targetModule, activeRoom, motif, arrayOpts, {
        sweep: () => newId('sweep-preview'),
        csg: () => newId('csg-preview'),
      });
    } catch {
      return null;
    }
  }, [activeRoom, targetModule, motif, arrayOpts]);

  if (!open) return null;

  const canNext = () => {
    if (step === 0) return Boolean(targetModuleId);
    if (step === 1) return motifKind === 'rect' || Boolean(selectedSweepId);
    if (step === 2) return expectedJaaliInstanceCount(arrayOpts) >= 2;
    return true;
  };

  const onApply = () => {
    if (!activeRoom || !targetModule || !motif) return;
    const ok = applyJaaliPattern({
      roomId: activeRoom.id,
      targetModuleId: targetModule.id,
      motif,
      array: arrayOpts,
    });
    if (ok) onClose();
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
    <div
      className="fixed inset-0 z-[250] flex items-start justify-center overflow-y-auto bg-black/45 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="jaali-wizard-title"
    >
      <div className="my-4 w-full max-w-lg rounded-lg border border-[color:var(--border)] bg-[color:var(--card)] p-4 text-xs shadow-xl">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <h2 id="jaali-wizard-title" className="text-sm font-semibold">
              Jaali wizard
            </h2>
            <p className="text-[11px] text-[color:var(--muted-foreground)]">
              Pooja fretwork — motif → array → subtract → cutlist
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded p-1 hover:bg-[color:var(--muted)]"
          >
            <XMarkIcon className="size-4" />
          </button>
        </div>

        <ol className="mb-4 flex flex-wrap gap-1 text-[10px]">
          {STEPS.map((label, i) => (
            <li
              key={label}
              className={`rounded-full px-2 py-0.5 ${
                i === step
                  ? 'bg-[color:var(--primary)]/15 font-semibold text-[color:var(--primary)]'
                  : i < step
                    ? 'bg-[color:var(--muted)] text-[color:var(--foreground)]'
                    : 'text-[color:var(--muted-foreground)]'
              }`}
            >
              {i + 1}. {label}
            </li>
          ))}
        </ol>

        {step === 0 ? (
          <div className="space-y-3">
            <label className="block space-y-1">
              <span className="text-[color:var(--muted-foreground)]">Room</span>
              <select
                value={roomId}
                onChange={(e) => {
                  setRoomId(e.target.value);
                  const r = rooms.find((x) => x.id === e.target.value);
                  setTargetModuleId(r?.modules[0]?.id ?? '');
                }}
                className="w-full rounded border border-[color:var(--border)] bg-[color:var(--background)] px-2 py-1.5"
              >
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-[color:var(--muted-foreground)]">Target cabinet / panel host</span>
              <select
                value={targetModuleId}
                onChange={(e) => setTargetModuleId(e.target.value)}
                className="w-full rounded border border-[color:var(--border)] bg-[color:var(--background)] px-2 py-1.5"
              >
                {modules.map((m) => (
                  <option key={m.id} value={m.id}>
                    {moduleLabel(m)}
                  </option>
                ))}
              </select>
            </label>
            <p className="text-[11px] text-[color:var(--muted-foreground)]">
              Cuts apply to the module back panel and flow to cutlist / nesting automatically.
            </p>
          </div>
        ) : null}

        {step === 1 ? (
          <div className="space-y-3">
            <div className="flex gap-1 rounded-md bg-[color:var(--muted)] p-0.5">
              {(['rect', 'existing'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setMotifKind(k)}
                  className={`flex-1 rounded px-2 py-1 text-[11px] ${
                    motifKind === k ? 'bg-[color:var(--card)] font-semibold shadow-sm' : ''
                  }`}
                >
                  {k === 'rect' ? 'Rectangle motif' : 'Selected solid'}
                </button>
              ))}
            </div>
            {motifKind === 'rect' ? (
              <div className="grid grid-cols-2 gap-2">
                {numField('Hole width (mm)', motifWidth, setMotifWidth, 10)}
                {numField('Hole height (mm)', motifHeight, setMotifHeight, 10)}
                {numField('Bottom elevation (mm)', motifElev, setMotifElev, 0)}
              </div>
            ) : (
              <div className="space-y-2 rounded border border-[color:var(--border)] p-2">
                {selectedSweepId ? (
                  <p className="text-[11px]">
                    Using sweep solid <code className="font-mono">{selectedSweepId.slice(0, 10)}…</code>
                  </p>
                ) : (
                  <p className="text-[11px] text-amber-600">
                    Select a sweep solid on the plan, or draw a closed spline → extrude, then return here.
                  </p>
                )}
                <button
                  type="button"
                  className="rounded border border-[color:var(--border)] px-2 py-1 text-[11px] hover:bg-[color:var(--muted)]"
                  onClick={() => {
                    setTool('draft-spline');
                    toast.message('Draw a closed motif spline on plan. Extrude it, then re-open Jaali wizard.');
                    onClose();
                  }}
                >
                  Draw spline motif…
                </button>
              </div>
            )}
          </div>
        ) : null}

        {step === 2 ? (
          <div className="space-y-3">
            <div className="flex gap-1 rounded-md bg-[color:var(--muted)] p-0.5">
              {(['grid', 'radial'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setArrayMode(m)}
                  className={`flex-1 rounded px-2 py-1 capitalize ${
                    arrayMode === m ? 'bg-[color:var(--card)] font-semibold shadow-sm' : ''
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
            {arrayMode === 'grid' ? (
              <div className="grid grid-cols-2 gap-2">
                {numField('Columns (total)', countX, setCountX)}
                {numField('Rows (total)', countY, setCountY)}
                {numField('Spacing X (mm)', dxMm, setDxMm, 10)}
                {numField('Spacing Y (mm)', dyMm, setDyMm, 10)}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">{numField('Instances (total)', radialCount, setRadialCount, 2)}</div>
            )}
            <p className="text-[11px] text-[color:var(--muted-foreground)]">
              {expectedJaaliInstanceCount(arrayOpts)} motif instance
              {expectedJaaliInstanceCount(arrayOpts) === 1 ? '' : 's'} → batch subtract in one step.
            </p>
          </div>
        ) : null}

        {step === 3 ? (
          <div className="space-y-2 rounded border border-[color:var(--border)] bg-[color:var(--muted)]/20 p-3">
            <p>
              <span className="text-[color:var(--muted-foreground)]">Target:</span>{' '}
              {targetModule ? moduleLabel(targetModule) : '—'}
            </p>
            <p>
              <span className="text-[color:var(--muted-foreground)]">Cutters:</span>{' '}
              {preview?.cutterCount ?? expectedJaaliInstanceCount(arrayOpts)}
            </p>
            <p>
              <span className="text-[color:var(--muted-foreground)]">Back-panel holes (est.):</span>{' '}
              {preview?.holeCount ?? '—'}
            </p>
            <p className="text-[11px] text-[color:var(--muted-foreground)]">
              Applies all motif copies + CSG subtracts as a single undo step.
            </p>
          </div>
        ) : null}

        {step === 4 ? (
          <div className="space-y-2">
            {preview?.backPanel ? (
              <>
                <p className="font-medium">{preview.backPanel.panel}</p>
                <p className="text-[11px] text-[color:var(--muted-foreground)]">
                  {preview.backPanel.width} × {preview.backPanel.length} × {preview.backPanel.thick} mm ·{' '}
                  {preview.holeCount} inner contour{preview.holeCount === 1 ? '' : 's'}
                </p>
                {preview.backPanel.info ? (
                  <p className="text-[11px] text-[color:var(--primary)]">{preview.backPanel.info}</p>
                ) : null}
                <ul className="max-h-32 overflow-y-auto rounded border border-[color:var(--border)] p-2 font-mono text-[10px]">
                  {(preview.backPanel.shape?.holesMm ?? []).map((hole, i) => (
                    <li key={i}>
                      hole {i + 1}: {hole.length} verts, bbox ~{holeBBox(hole)}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="text-[11px] text-amber-600">
                No back-panel holes projected yet — check motif size / elevation overlap with the cabinet.
              </p>
            )}
          </div>
        ) : null}

        <div className="mt-4 flex justify-between gap-2">
          <button
            type="button"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            className="rounded border border-[color:var(--border)] px-3 py-1.5 disabled:opacity-40"
          >
            Back
          </button>
          <div className="flex gap-2">
            {step < STEPS.length - 1 ? (
              <button
                type="button"
                disabled={!canNext()}
                onClick={() => setStep((s) => s + 1)}
                className="rounded bg-[color:var(--primary)] px-3 py-1.5 font-semibold text-[color:var(--primary-foreground)] disabled:opacity-40"
              >
                Next
              </button>
            ) : (
              <button
                type="button"
                disabled={!preview?.holeCount}
                onClick={onApply}
                className="rounded bg-[color:var(--primary)] px-3 py-1.5 font-semibold text-[color:var(--primary-foreground)] disabled:opacity-40"
              >
                Apply jaali
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function moduleLabel(m: Module): string {
  const name = m.displayName?.trim();
  if (name) return `${name} (${m.type})`;
  return `${m.type} ${m.width}×${m.height}×${m.depth}`;
}

function holeBBox(hole: [number, number][]): string {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of hole) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  if (!Number.isFinite(minX)) return '—';
  return `${Math.round(maxX - minX)}×${Math.round(maxY - minY)} mm`;
}
