import { formatLengthMm } from '../../../lib/lengthDisplay';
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
  const tool = useWorkspace((s) => s.activeTool);
  const displayUnit = useWorkspace((s) => s.displayLengthUnit);

  // Hide when the cursor hasn't been over the canvas yet.
  if (x === 0 && y === 0 && length === null && angle === null && snap === null) return null;

  return (
    <div className="ws-hud" style={{ left: 12, bottom: 12 }}>
      <div className="flex items-center gap-3">
        <span className="text-[color:var(--muted-foreground)] uppercase tracking-wider text-[9px]">
          {tool}
        </span>
        <Stat label="X" value={formatLengthMm(x, displayUnit)} />
        <Stat label="Y" value={formatLengthMm(y, displayUnit)} />
        {length !== null && <Stat label="L" value={formatLengthMm(length, displayUnit)} />}
        {angle !== null && <Stat label="∠" value={`${Math.round(angle)}°`} />}
        {snap && <span className="text-[color:var(--primary)] font-medium">⌖ {snap}</span>}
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
