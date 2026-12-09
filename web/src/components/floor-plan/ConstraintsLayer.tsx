import type { ReactNode } from 'react';
import { Group, Rect } from 'react-konva';
import { PlanText as Text } from './PlanText';
import { useDesignStore } from '../../stores/design.store';
import { useWorkspace } from '../../stores/workspace.store';

/**
 * WS-D-21 — constraint glyphs on the plan (parallel / perpendicular / equal / lockDim).
 * Extracted from `FloorPlan` so the solver overlay can evolve independently.
 */
export function ConstraintsLayer({ roomId }: { roomId: string }) {
  const show = useWorkspace((s) => s.showConstraintOverlays);
  const room = useDesignStore((s) => s.state.rooms.find((r) => r.id === roomId));
  if (!show || !room) return null;
  const constraints = room.constraints ?? [];
  if (constraints.length === 0) return null;
  const wallById = new Map(room.walls.map((w) => [w.id, w]));
  const glyphs: ReactNode[] = [];
  for (const c of constraints) {
    const symbol =
      c.kind === 'parallel'
        ? '∥'
        : c.kind === 'perpendicular'
          ? '⟂'
          : c.kind === 'equal'
            ? '='
            : '🔒';
    const colour = c.kind === 'lockDim' ? '#ea580c' : c.kind === 'equal' ? '#4f46e5' : '#7c3aed';
    for (const refId of c.refs) {
      const wall = wallById.get(refId);
      if (!wall) continue;
      const mx = (wall.start.x + wall.end.x) / 2;
      const my = (wall.start.y + wall.end.y) / 2;
      glyphs.push(
        <Group key={`${c.id}-${refId}`} x={mx} y={my}>
          <Rect
            x={-110}
            y={-110}
            width={220}
            height={220}
            cornerRadius={40}
            fill="rgba(255,255,255,0.9)"
            stroke={colour}
            strokeWidth={14}
          />
          <Text
            x={-110}
            y={-90}
            width={220}
            align="center"
            text={symbol}
            fontSize={160}
            fill={colour}
            listening={false}
          />
          {c.kind === 'lockDim' && c.value && (
            <Text
              x={-200}
              y={130}
              width={400}
              align="center"
              text={`${c.value}mm`}
              fontSize={90}
              fill={colour}
              listening={false}
            />
          )}
        </Group>
      );
    }
  }
  return <Group listening={false}>{glyphs}</Group>;
}
