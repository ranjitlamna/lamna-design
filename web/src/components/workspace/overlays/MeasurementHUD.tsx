import { formatLengthMm } from '../../../lib/lengthDisplay';
import { SNAP_CYCLE_MODE_COUNT } from '../../../lib/planSnaps';
import { useWorkspace } from '../../../stores/workspace.store';

/**
 * Floating pill anchored to the bottom-left of the canvas. Shows live
 * cursor position in mm, plus optional length / angle / snap-target hints
 * provided by the active tool.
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

  // Hide when the cursor hasn't been over the canvas yet.
  if (
    x === 0 &&
    y === 0 &&
    length === null &&
    angle === null &&
    snap === null &&
    planSnapModeIndex === 0
  )
    return null;

  return (
    <div className="ws-hud" style={{ left: 12, bottom: 12 }}>
      <div className="flex items-center gap-3">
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
        {length !== null && <Stat label="L" value={formatLengthMm(length, displayUnit)} />}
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
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <span className="inline-flex items-baseline gap-1">
      <span className="text-[color:var(--muted-foreground)] text-[9px]">{label}</span>
      <span className="font-medium tabular-nums">{value}</span>
    </span>
  );
}
