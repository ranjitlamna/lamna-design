import { useEffect, useState } from 'react';
import { Rect } from 'react-konva';
import { useDesignStore } from '../../../stores/design.store';
import { newId } from '../../../lib/ids';
import type { ToolHandler, WorldPoint } from './types';
import { snapToWalls } from './geometry';

interface DoorPreview {
  wallId: string;
  point: WorldPoint;
  angle: number;
  width: number;
  thickness: number;
}

let preview: DoorPreview | null = null;
const listeners = new Set<() => void>();
function emit() {
  listeners.forEach((l) => l());
}

const SNAP_TOLERANCE = 800; // mm
const DOOR_WIDTH = 900;
const DOOR_HEIGHT = 2100;
const DOOR_THICK = 40;

export const doorTool: ToolHandler = {
  cursor: 'copy',
  onPointerMove: (world, ctx) => {
    const ds = useDesignStore.getState();
    const room = ds.state.rooms.find((r) => r.id === ctx.roomId);
    if (!room) {
      preview = null;
      emit();
      return;
    }
    const hit = snapToWalls(world, room.walls, SNAP_TOLERANCE);
    if (hit) {
      const w = hit.wall;
      const angle = (Math.atan2(w.end.y - w.start.y, w.end.x - w.start.x) * 180) / Math.PI;
      preview = { wallId: w.id, point: hit.point, angle, width: DOOR_WIDTH, thickness: DOOR_THICK };
      ctx.setHud({ length: hit.offsetAlong, angle, snap: 'wall' });
    } else {
      preview = null;
      ctx.setHud({ length: null, angle: null, snap: null, snapBadge: null });
    }
    emit();
  },
  onPointerDown: (_world, ctx) => {
    const ds = useDesignStore.getState();
    if (!preview) return;
    const room = ds.state.rooms.find((r) => r.id === ctx.roomId);
    if (!room) return;
    const wall = room.walls.find((w) => w.id === preview!.wallId);
    if (!wall) return;
    const lenWall = Math.hypot(wall.end.x - wall.start.x, wall.end.y - wall.start.y);
    const t = Math.hypot(preview.point.x - wall.start.x, preview.point.y - wall.start.y);
    const position = Math.max(0, Math.min(lenWall - DOOR_WIDTH, t - DOOR_WIDTH / 2));
    ds.addDoor(ctx.roomId, {
      id: newId('door'),
      wallId: wall.id,
      position,
      width: DOOR_WIDTH,
      height: DOOR_HEIGHT,
      thickness: DOOR_THICK,
      swingDirection: 'in',
    });
  },
  renderOverlay: () => <DoorToolOverlay />,
};

function DoorToolOverlay() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const fn = () => setTick((t) => t + 1);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  if (!preview) return null;
  return (
    <Rect
      x={preview.point.x - preview.width / 2}
      y={preview.point.y - preview.thickness / 2}
      width={preview.width}
      height={preview.thickness}
      offsetX={0}
      offsetY={0}
      rotation={preview.angle}
      fill="#0ea5e9"
      opacity={0.55}
      listening={false}
    />
  );
}
