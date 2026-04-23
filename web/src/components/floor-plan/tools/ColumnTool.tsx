import { useDesignStore } from '../../../stores/design.store';
import { newId } from '../../../lib/ids';
import type { ToolHandler } from './types';

/**
 * Single-click column placement. Drops a 230×230mm structural column
 * (typical for residential RC frames) at the snap point. Edit dimensions
 * later via the Inspector.
 */
export const columnTool: ToolHandler = {
  cursor: 'crosshair',
  onPointerDown: (world, ctx) => {
    const ds = useDesignStore.getState();
    const p = ctx.snap(world);
    ds.addColumn(ctx.roomId, {
      id: newId('col'),
      x: p.x - 115,
      y: p.y - 115,
      width: 230,
      depth: 230,
      height: 2700,
    });
  },
};
