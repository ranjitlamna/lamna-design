import type { Point2D } from '@lamna/parametric';

export type Sketch3dPolylineClose = 'continue' | 'close';

/** Double-click / Enter after 3+ points closes the freehand loop (D9). */
export function sketch3dPolylineAction(
  pts: Array<{ u: number; v: number }>,
  event: 'click' | 'dblclick' | 'enter'
): Sketch3dPolylineClose {
  if ((event === 'dblclick' || event === 'enter') && pts.length >= 3) return 'close';
  return 'continue';
}

export function sketch3dPolylineToProfile(pts: Array<{ u: number; v: number }>): Point2D[] | null {
  if (pts.length < 3) return null;
  const out: Point2D[] = pts.map((p) => ({ x: p.u, y: p.v }));
  const a = out[0]!;
  const b = out[out.length - 1]!;
  if (a.x !== b.x || a.y !== b.y) out.push({ x: a.x, y: a.y });
  return out;
}
