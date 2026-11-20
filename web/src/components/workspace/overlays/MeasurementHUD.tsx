import { formatLengthMm } from '../../../lib/lengthDisplay';
import type { HTMLAttributes } from 'react';
import { SNAP_CYCLE_MODE_COUNT } from '../../../lib/planSnaps';
import { useWorkspace, useWorkspaceStore } from '../../../stores/workspace.store';
import { applyVcbEnter } from '../../../hooks/useKeyboardShortcuts';

/**
 * Floating pill anchored to the bottom-left of the canvas. Shows live
 * cursor position in mm, plus optional length / angle / snap-target hints
 * provided by the active tool. SketchUp-style VCB input on the right.
 */
export function MeasurementHUD() {
  const x = useWorkspace((s) => s.cursorWorldX);
  const y = useWorkspace((s) => s.cursorWorldY);
  const length = useWorkspace((s) => s.hudLength);
  const angle = useWorkspace((s) => s.hudAngle);
  const snap = useWorkspace((s) => s.hudSnapTarget);
  const planSnapModeIndex = useWorkspace((s) => s.planSnapModeIndex);
  const tool = useWorkspace((s) => s.activeTool);
  const displayUnit = useWorkspace((s) => s.displayLengthUnit);
  const vcbDraft = useWorkspace((s) => s.vcbDraft);
  const setVcbDraft = useWorkspaceStore((s) => s.setVcbDraft);
  const keymap = useWorkspace((s) => s.keymap);

  if (
    x === 0 &&
    y === 0 &&
    length === null &&
    angle === null &&
    snap === null &&
    planSnapModeIndex === 0 &&
    !vcbDraft
  )
    return null;

  const vcbLabel =
    tool === 'rotate' ? 'Angle' : tool === 'arc-wall' ? 'Radius' : tool === 'move' || tool === 'wall' || tool === 'measure' ? 'Length' : 'Value';

  return (
    <div className="ws-hud flex items-end gap-3" style={{ left: 12, bottom: 12, right: 12 }}>
      <div className="flex items-center gap-3 flex-wrap">
        <span className="text-[color:var(--muted-foreground)] uppercase tracking-wider text-[9px]">
          {tool}
          {tool === 'measure' && (
            <span className="block normal-case text-[9px] text-amber-700 dark:text-amber-300 font-normal mt-0.5">
              Two-click distance → saved dimension
            </span>
          )}
        </span>
        <Stat label="X" value={formatLengthMm(x, displayUnit)} />
        <Stat label="Y" value={formatLengthMm(y, displayUnit)} />
        {length !== null && (
          <Stat label="L" value={formatLengthMm(length, displayUnit)} data-testid="measurement-hud-length" />
        )}
        {angle !== null && <Stat label="∠" value={`${Math.round(angle)}°`} />}
        {snap && <span className="text-[color:var(--primary)] font-medium">⌖ {snap}</span>}
        {planSnapModeIndex > 0 && (
          <span
            className="text-[9px] text-[color:var(--muted-foreground)] max-w-[140px] leading-tight"
            title="S cycles snap kinds; Tab resets (wall / beam / section / angular on plan)"
          >
            Snap mode {planSnapModeIndex}/{SNAP_CYCLE_MODE_COUNT - 1} · S cycle · Tab reset
          </span>
        )}
      </div>
      {(keymap === 'sketchup' || ['move', 'rotate', 'wall', 'measure'].includes(tool)) && (
        <div className="ml-auto flex items-center gap-1.5">
          <span className="text-[9px] uppercase text-[color:var(--muted-foreground)]">{vcbLabel}</span>
          <input
            type="text"
            inputMode="decimal"
            value={vcbDraft}
            onChange={(e) => setVcbDraft(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') {
                e.preventDefault();
                applyVcbEnter();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                setVcbDraft('');
                (e.target as HTMLInputElement).blur();
              }
            }}
            placeholder={tool === 'rotate' ? 'deg' : 'mm'}
            className="w-24 rounded border border-[color:var(--border)] bg-[color:var(--background)] px-2 py-0.5 text-xs font-mono tabular-nums"
            aria-label="Measurements input"
          />
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, ...rest }: { label: string; value: string } & HTMLAttributes<HTMLSpanElement>) {
  return (
    <span className="inline-flex items-baseline gap-1" {...rest}>
      <span className="text-[color:var(--muted-foreground)] text-[9px]">{label}</span>
      <span className="font-medium tabular-nums">{value}</span>
    </span>
  );
}
