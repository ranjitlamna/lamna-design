import { draftHatchSegments, draftArcSweep, draftPlanPoints } from '@lamna/parametric';
import { Arc, Circle, Group, Line, Shape } from 'react-konva';
import type { DraftEntity, Space } from '@lamna/types';
import { useLayerVisibility } from '../../hooks/useLayerVisibility';

interface DraftLayerProps {
  room: Space;
}

/**
 * Renders the per-room CAD draft primitives (lines, polylines, arcs,
 * circles, hatches) introduced in Batch 4. Drafts respect the active
 * layer set's visibility just like walls/dimensions do — anything on a
 * hidden layer drops out of the canvas (and out of hit-testing).
 */
export function DraftLayer({ room }: DraftLayerProps) {
  const { visible } = useLayerVisibility();
  const drafts = room.drafts;
  if (!drafts || drafts.length === 0) return null;
  return (
    <>
      {drafts
        .filter((d) => !d.hidden && visible(d.layerId))
        .map((d) => renderDraft(d))}
    </>
  );
}

function renderDraft(d: DraftEntity) {
  const stroke = d.color ?? defaultStroke(d.kind);
  const strokeWidth = Math.max(1, (d.lineWidth ?? 0.6) * 50); // mm → konva px (we draw in mm world)
  const dash = parseDash(d.dash);
  switch (d.kind) {
    case 'line':
      return (
        <Line
          key={d.id}
          points={[d.start.x, d.start.y, d.end.x, d.end.y]}
          stroke={stroke}
          strokeWidth={strokeWidth}
          dash={dash}
          listening={false}
        />
      );
    case 'polyline': {
      const pts: number[] = [];
      d.points.forEach((p) => pts.push(p.x, p.y));
      const fill = d.hatch?.pattern === 'solid' && d.closed ? hexWithAlpha(d.hatch.color ?? stroke, d.hatch.opacity ?? 0.3) : undefined;
      const strokes = draftHatchSegments(d);
      return (
        <Group key={d.id} listening={false}>
        <Line
          key={d.id}
          points={pts}
          stroke={stroke}
          strokeWidth={strokeWidth}
          dash={dash}
          listening={false}
          closed={!!d.closed}
          fill={fill}
        />
        {strokes.length > 0 && <Shape stroke={d.hatch?.color ?? stroke} opacity={d.hatch?.opacity ?? 0.7}
          strokeWidth={Math.max(1, strokeWidth / 3)} sceneFunc={(ctx, shape) => {
            ctx.beginPath();
            for (const [a,b] of strokes) { ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y); }
            ctx.strokeShape(shape);
          }} />}
        </Group>
      );
    }
    case 'spline':
      return <Line key={d.id} points={draftPlanPoints(d).flatMap(p => [p.x, p.y])} closed={d.closed} stroke={stroke} strokeWidth={strokeWidth} dash={dash} listening={false} />;
    case 'arc':
      return (
        <Arc
          key={d.id}
          x={d.center.x}
          y={d.center.y}
          innerRadius={d.radius}
          outerRadius={d.radius}
          angle={draftArcSweep(d)}
          rotation={d.startAngle}
          stroke={stroke}
          strokeWidth={strokeWidth}
          dash={dash}
          listening={false}
        />
      );
    case 'circle':
      return (
        <Circle
          key={d.id}
          x={d.center.x}
          y={d.center.y}
          radius={d.radius}
          stroke={stroke}
          strokeWidth={strokeWidth}
          fill={d.fill}
          dash={dash}
          listening={false}
        />
      );
    default:
      return null;
  }
}

function defaultStroke(kind: DraftEntity['kind']): string {
  switch (kind) {
    case 'line':
      return '#0ea5e9';
    case 'polyline':
      return '#a855f7';
    case 'arc':
      return '#f59e0b';
    case 'circle':
      return '#ef4444';
    default:
      return '#64748b';
  }
}

function parseDash(spec: string | undefined): number[] | undefined {
  if (!spec) return undefined;
  const parts = spec.split(/[\s,]+/).map(Number).filter((n) => Number.isFinite(n) && n > 0);
  return parts.length > 0 ? parts.map((n) => n * 10) : undefined;
}

function hexWithAlpha(hex: string, alpha: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return `rgba(148,163,184,${alpha})`;
  const r = parseInt(m[1]!.slice(0, 2), 16);
  const g = parseInt(m[1]!.slice(2, 4), 16);
  const b = parseInt(m[1]!.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}
