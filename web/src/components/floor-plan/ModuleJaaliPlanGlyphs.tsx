import { Rect } from 'react-konva';
import type { Module, Space } from '@lamna/types';
import { holePlanRect, moduleJaaliHoles } from '../../lib/jaaliGlyphs';

/** Plan-view jaali markers along the module back edge. */
export function ModuleJaaliPlanGlyphs({ mod, room }: { mod: Module; room: Space }) {
  const holes = moduleJaaliHoles(mod, room);
  if (!holes.length) return null;

  return (
    <>
      {holes.map((hole, i) => {
        const r = holePlanRect(hole, mod.depth);
        return (
          <Rect
            key={`${mod.id}-jaali-plan-${i}`}
            x={r.x}
            y={r.y}
            width={r.width}
            height={r.height}
            fill="rgba(14, 165, 233, 0.55)"
            stroke="#0369a1"
            strokeWidth={12}
            dash={[30, 20]}
            listening={false}
            name={`jaali-hole-plan-${mod.id}-${i}`}
          />
        );
      })}
    </>
  );
}
