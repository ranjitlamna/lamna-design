import { useMemo } from 'react';
import { Circle, Group, Line, Rect } from 'react-konva';
import { PlanText as Text } from '../PlanText';
import { useDesignStore } from '../../../stores/design.store';
import { useFloorPlanCamera } from '../hooks';
import { useWorkspace } from '../../../stores/workspace.store';
import { snap as snapEngine, type SnapKind } from '@lamna/parametric';

/**
 * Visual snap guides driven by the parametric snap engine. We re-run the
 * engine here (cheap — it's a few small loops over walls/modules) so the
 * overlay can paint per-kind guide lines and a glyph at the snapped point.
 *
 * The plan canvas's tools also call the engine to compute their pointer
 * snap, so what the user sees here matches what gets committed when they
 * click. The overlay is render-only; no input handling.
 */
export function SnapGuides() {
  const cursorX = useWorkspace((s) => s.cursorWorldX);
  const cursorY = useWorkspace((s) => s.cursorWorldY);
  const tool = useWorkspace((s) => s.activeTool);
  const room = useDesignStore((s) => {
    const id = s.selectedRoomId ?? s.state.rooms[0]?.id;
    return s.state.rooms.find((r) => r.id === id);
  });
  const { camera } = useFloorPlanCamera();

  const result = useMemo(() => {
    if (!room) return null;
    return snapEngine(
      { x: cursorX, y: cursorY },
      { walls: room.walls, modules: room.modules },
      { gridMm: 50, pullPx: 12, scale: camera.scale }
    );
  }, [room?.walls, room?.modules, cursorX, cursorY, camera.scale]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!room || tool === 'select' || tool === 'pan' || tool === 'zoom' || !result) return null;
  if (result.kind === 'free' || result.kind === 'grid') return null;

  const colour = colourFor(result.kind);
  const px = (n: number) => Math.max(2, n / Math.max(0.001, camera.scale));

  return (
    <Group listening={false}>
      {result.guide && (
        <Line
          points={[result.guide.a.x, result.guide.a.y, result.guide.b.x, result.guide.b.y]}
          stroke={colour}
          strokeWidth={px(2)}
          dash={[px(20), px(14)]}
          opacity={0.85}
          listening={false}
        />
      )}
      {/* Crosshair glyph at the snap point */}
      <Glyph kind={result.kind} x={result.point.x} y={result.point.y} colour={colour} px={px} />
      {/* Tiny kind label, offset so it doesn't sit under the cursor */}
      <Rect
        x={result.point.x + px(18)}
        y={result.point.y - px(28)}
        width={px(8 * (result.kind.length + 2))}
        height={px(20)}
        cornerRadius={px(4)}
        fill={colour}
        opacity={0.85}
        listening={false}
      />
      <Text
        x={result.point.x + px(22)}
        y={result.point.y - px(24)}
        text={result.kind}
        fontSize={px(12)}
        fill="#ffffff"
        listening={false}
      />
    </Group>
  );
}

function Glyph({
  kind,
  x,
  y,
  colour,
  px,
}: {
  kind: SnapKind;
  x: number;
  y: number;
  colour: string;
  px: (n: number) => number;
}) {
  switch (kind) {
    case 'endpoint':
      return (
        <>
          <Rect x={x - px(8)} y={y - px(8)} width={px(16)} height={px(16)} stroke={colour} strokeWidth={px(2)} />
        </>
      );
    case 'midpoint':
      return (
        <Line
          points={[x - px(10), y + px(8), x, y - px(10), x + px(10), y + px(8)]}
          closed
          stroke={colour}
          strokeWidth={px(2)}
        />
      );
    case 'intersection':
      return (
        <>
          <Line points={[x - px(10), y - px(10), x + px(10), y + px(10)]} stroke={colour} strokeWidth={px(2)} />
          <Line points={[x - px(10), y + px(10), x + px(10), y - px(10)]} stroke={colour} strokeWidth={px(2)} />
        </>
      );
    case 'perpendicular':
      return (
        <>
          <Line points={[x - px(10), y, x + px(10), y]} stroke={colour} strokeWidth={px(2)} />
          <Line points={[x, y - px(10), x, y + px(2)]} stroke={colour} strokeWidth={px(2)} />
        </>
      );
    case 'parallel':
      return (
        <>
          <Line points={[x - px(10), y - px(4), x + px(10), y - px(4)]} stroke={colour} strokeWidth={px(2)} />
          <Line points={[x - px(10), y + px(4), x + px(10), y + px(4)]} stroke={colour} strokeWidth={px(2)} />
        </>
      );
    case 'angle':
      return <Circle x={x} y={y} radius={px(8)} stroke={colour} strokeWidth={px(2)} />;
    case 'extension':
      return (
        <Line
          points={[x - px(10), y, x + px(10), y]}
          stroke={colour}
          strokeWidth={px(2)}
          dash={[px(4), px(4)]}
        />
      );
    default:
      return <Circle x={x} y={y} radius={px(4)} fill={colour} />;
  }
}

function colourFor(kind: SnapKind): string {
  switch (kind) {
    case 'endpoint':
      return '#10b981';
    case 'midpoint':
      return '#22c55e';
    case 'intersection':
      return '#06b6d4';
    case 'perpendicular':
      return '#a855f7';
    case 'parallel':
      return '#ec4899';
    case 'angle':
      return '#f59e0b';
    case 'extension':
      return '#8b5cf6';
    default:
      return '#94a3b8';
  }
}
