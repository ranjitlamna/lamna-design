import { normalizeOutline, type PanelShapeContour } from '@lamna/parametric';
import type { Point2D } from '@lamna/parametric';

/** TASK-ARCH-PANELS — UV sketch loop → cutlist contour outline (mm). */
export function archPanelContourFromUv(pts: Point2D[]): PanelShapeContour | null {
  if (pts.length < 3) return null;
  const outlineMm = normalizeOutline(pts.map((p) => [p.x, p.y] as [number, number]));
  if (outlineMm.length < 3) return null;
  return { kind: 'contour', outlineMm };
}
