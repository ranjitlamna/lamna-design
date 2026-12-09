import { useMemo } from 'react';
import { Group, Line } from 'react-konva';
import { PlanText as Text } from '../PlanText';
import { formatLengthMmCompact } from '../../../lib/lengthDisplay';
import { useDesignStore } from '../../../stores/design.store';
import { useWorkspace } from '../../../stores/workspace.store';

interface AutoDim {
  start: { x: number; y: number };
  end: { x: number; y: number };
  length: number;
  offsetX: number;
  offsetY: number;
}

const OFFSET_MM = 350;

/**
 * Renders a dimension annotation outside each wall — extension lines drop
 * perpendicular to the wall, with a length label centered between them.
 * Hidden when the user explicitly turns off the auto layer (toolbar later).
 */
export function AutoDimensions() {
  const room = useDesignStore((s) => {
    const id = s.selectedRoomId ?? s.state.rooms[0]?.id;
    return s.state.rooms.find((r) => r.id === id);
  });
  const showAuto = useWorkspace((s) => s.showAutoDimensions);
  const displayUnit = useWorkspace((s) => s.displayLengthUnit);

  const dims = useMemo<AutoDim[]>(() => {
    if (!room || !showAuto) return [];
    return room.walls
      .filter((wall) => !wall.hidden)
      .map((wall) => {
      const dx = wall.end.x - wall.start.x;
      const dy = wall.end.y - wall.start.y;
      const len = Math.hypot(dx, dy);
      if (len === 0) {
        return { start: wall.start, end: wall.end, length: 0, offsetX: 0, offsetY: 0 };
      }
      // Outward normal (rotate 90 CCW) — assuming polygon ordering is consistent.
      const nx = -dy / len;
      const ny = dx / len;
      return {
        start: wall.start,
        end: wall.end,
        length: len,
        offsetX: nx * OFFSET_MM,
        offsetY: ny * OFFSET_MM,
      };
    });
  }, [room, showAuto]);

  if (!showAuto || dims.length === 0) return null;

  return (
    <>
      {dims.map((d, i) => {
        const sx = d.start.x + d.offsetX;
        const sy = d.start.y + d.offsetY;
        const ex = d.end.x + d.offsetX;
        const ey = d.end.y + d.offsetY;
        const cx = (sx + ex) / 2;
        const cy = (sy + ey) / 2;
        return (
          <Group key={i} listening={false}>
            <Line points={[d.start.x, d.start.y, sx, sy]} stroke="#94a3b8" strokeWidth={3} />
            <Line points={[d.end.x, d.end.y, ex, ey]} stroke="#94a3b8" strokeWidth={3} />
            <Line points={[sx, sy, ex, ey]} stroke="#475569" strokeWidth={4} />
            <Text
              x={cx - 200}
              y={cy - 80}
              text={formatLengthMmCompact(d.length, displayUnit)}
              fontSize={110}
              fill="#1e293b"
              align="center"
              width={400}
            />
          </Group>
        );
      })}
    </>
  );
}
