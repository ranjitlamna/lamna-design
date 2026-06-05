import { useEffect, useState } from 'react';
import { Rect } from 'react-konva';
import { useDesignStore } from '../../../stores/design.store';
import { newId } from '../../../lib/ids';
import type { ToolHandler, WorldPoint } from './types';
import { snapToWalls } from './geometry';

interface WinPreview {
  wallId: string;
  point: WorldPoint;
  angle: number;
  width: number;
  thickness: number;
}

let preview: WinPreview | null = null;
const listeners = new Set<() => void>();
function emit() {
  listeners.forEach((l) => l());
}

const SNAP_TOLERANCE = 800;
const WIN_WIDTH = 1200;
const WIN_HEIGHT = 1200;
const WIN_THICK = 60;
const WIN_SILL = 900;

export const windowTool: ToolHandler = {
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
      preview = { wallId: w.id, point: hit.point, angle, width: WIN_WIDTH, thickness: WIN_THICK };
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
    const position = Math.max(0, Math.min(lenWall - WIN_WIDTH, t - WIN_WIDTH / 2));
    ds.addWindow(ctx.roomId, {
      id: newId('win'),
      wallId: wall.id,
      position,
      width: WIN_WIDTH,
      height: WIN_HEIGHT,
      sillHeight: WIN_SILL,
    });
  },
  renderOverlay: () => <WindowToolOverlay />,
};

function WindowToolOverlay() {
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
      rotation={preview.angle}
      fill="#a855f7"
      opacity={0.55}
      listening={false}
    />
  );
}
