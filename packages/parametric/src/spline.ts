import type { Point2D } from '@lamna/types';

/** Catmull-Rom spline through control points (plan mm). Returns `resolution` samples per span. */
export function sampleSpline(control: Point2D[], resolution = 8): Point2D[] {
  if (control.length < 2) return control.map((p) => ({ ...p }));
  const res = Math.max(2, resolution | 0);
  const out: Point2D[] = [];
  const pts =
    control.length === 2
      ? control
      : [control[0]!, ...control, control[control.length - 1]!];
  for (let i = 0; i < control.length - 1; i++) {
    const p0 = pts[i]!;
    const p1 = pts[i + 1]!;
    const p2 = pts[i + 2]!;
    const p3 = pts[i + 3]!;
    const steps = i === control.length - 2 ? res : res;
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      out.push(catmullRom(p0, p1, p2, p3, t));
    }
  }
  out.push({ ...control[control.length - 1]! });
  return out;
}

function catmullRom(p0: Point2D, p1: Point2D, p2: Point2D, p3: Point2D, t: number): Point2D {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x:
      0.5 *
      (2 * p1.x +
        (-p0.x + p2.x) * t +
        (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
        (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y:
      0.5 *
      (2 * p1.y +
        (-p0.y + p2.y) * t +
        (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
        (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

/** Ruled-surface extrusion: sample spline at floor + extrude to height (mm). */
export function extrudeSplinePath(control: Point2D[], heightMm: number, resolution = 8): {
  floor: Point2D[];
  top: Point2D[];
  height: number;
} {
  const floor = sampleSpline(control, resolution);
  return { floor, top: floor.map((p) => ({ ...p })), height: heightMm };
}
