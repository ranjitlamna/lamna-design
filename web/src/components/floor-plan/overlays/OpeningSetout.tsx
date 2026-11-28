import { isArcWall, wallPointAtDistance, wallSetout, type OpeningKind } from '@lamna/parametric';
import type { Point2D, Space } from '@lamna/types';
import { useLayerVisibility } from '../../../hooks/useLayerVisibility';
import { useDesignStore } from '../../../stores/design.store';
import { OpeningOffsetField } from '../../workspace/inspector/OpeningGeometryFields';

/** Screen-sized controls, anchored to the same wall stations used on the issued schedule. */
export function OpeningSetout({ room, id, kind, worldToScreen, width, height }: {
  room: Space; id: string; kind: OpeningKind; worldToScreen: (p: Point2D) => Point2D; width: number; height: number;
}) {
  const updateDoor = useDesignStore(s => s.updateDoor);
  const updateWindow = useDesignStore(s => s.updateWindow);
  const layers = useLayerVisibility();
  const opening = (kind === 'door' ? room.doors : room.windows)?.find(o => o.id === id);
  const wall = room.walls.find(w => w.id === opening?.wallId);
  if (!wall || !opening || wall.hidden || opening.hidden || !layers.visible(wall.layerId) || !layers.visible(opening.layerId)
    || layers.locked(opening.layerId) || layers.locked(wall.layerId) || !layers.visible('layer-dims')) return null;

  const span = wallSetout(wall, room.walls);
  const update = (patch: { position?: number }) => kind === 'door' ? updateDoor(room.id, id, patch) : updateWindow(room.id, id, patch);
  const at = (station: number, offset: number) => {
    const p = wallPointAtDistance(wall, station);
    const screen = worldToScreen(p);
    return { x: screen.x - Math.sin(p.tangent) * offset, y: screen.y + Math.cos(p.tangent) * offset };
  };
  const mid = (span.start + span.end) / 2;
  const centre = at(mid, 0), normal = at(mid, 1);
  const direction = (width / 2 - centre.x) * (normal.x - centre.x) + (height / 2 - centre.y) * (normal.y - centre.y) >= 0 ? 1 : -1;
  const begin = [span.start, opening.position + opening.width];
  const finish = [opening.position, span.end];
  const midpoint = (i: number) => (begin[i]! + finish[i]!) / 2;
  const left = at(midpoint(0), direction * 32), right = at(midpoint(1), direction * 32);
  const crowded = Math.abs(left.x - right.x) < 92 && Math.abs(left.y - right.y) < 28;
  return <div className="pointer-events-none absolute inset-0 overflow-hidden">
    {(['start', 'end'] as const).map((side, i) => {
      const offset = direction * (i === 1 && crowded ? 64 : 32);
      const a = begin[i]!, b = finish[i]!;
      const segments = isArcWall(wall) ? 32 : 1;
      const points = [at(a, 0), ...Array.from({ length: segments + 1 }, (_, j) => at(a + (b - a) * j / segments, offset)), at(b, 0)];
      const label = at(midpoint(i), offset);
      const inView = label.x >= 0 && label.x <= width && label.y >= 0 && label.y <= height;
      return <div key={side}>
        <svg className="absolute inset-0 h-full w-full" aria-hidden="true">
          <polyline points={points.map(p => p.x + ',' + p.y).join(' ')} fill="none" stroke="#0e7490" strokeWidth="1.25" />
        </svg>
        {inView && <div style={{ left: Math.max(44, Math.min(width - 44, label.x)), top: Math.max(14, Math.min(height - 14, label.y)), transform: 'translate(-50%, -50%)', width: 86 }}
          className="pointer-events-auto absolute z-10 rounded border border-cyan-700 bg-white px-1 text-slate-900 shadow-sm">
          <OpeningOffsetField compact {...{ room, opening, kind, update, span, side }} />
        </div>}
      </div>;
    })}
  </div>;
}
