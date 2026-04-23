import { useDesignStore } from '../../../stores/design.store';
import { newId } from '../../../lib/ids';
import type { ToolHandler } from './types';

/**
 * Single-click filler / scribe-panel placement. Drops a 50mm-wide,
 * 600mm-deep filler strip at the snap point so designers can scribe a
 * cabinet run to a wall. Width / depth / height are editable from the
 * Inspector once placed.
 *
 * Default elevation matches a base-cabinet body (0–800 mm) which is the
 * most common case; talls can be edited up via the Inspector.
 */
export const fillerTool: ToolHandler = {
  cursor: 'crosshair',
  onPointerDown: (world, ctx) => {
    const ds = useDesignStore.getState();
    const p = ctx.snap(world);
    ds.addFiller(ctx.roomId, {
      id: newId('fil'),
      position: { x: p.x - 25, y: p.y - 300 },
      width: 50,
      depth: 600,
      bottom: 0,
      top: 800,
      orientation: 0,
      material: 'finish',
    });
  },
};
