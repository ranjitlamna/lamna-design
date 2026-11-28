import type { DraftPolyline, Point2D } from '@lamna/types';

/** Pattern strokes in plan millimetres, clipped to the closed boundary by the even-odd rule. */
export function draftHatchSegments(draft: DraftPolyline): Array<[Point2D, Point2D]> {
  const hatch = draft.hatch;
  const points = draft.points;
  const strokes: Array<[Point2D, Point2D]> = [];
  if (!hatch || !draft.closed || points.length < 3 || hatch.pattern === 'solid') return strokes;
  const xs = points.map(p => p.x), ys = points.map(p => p.y);
  const span = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  const tile = hatch.pattern === 'tile';
  const spacing = Math.max((tile ? 300 : 100) * (hatch.scale ?? 1), span / 160);
  const degrees = hatch.angle ?? (tile || hatch.pattern === 'dot' ? 0 : 45);
  function family(angle: number, dashFraction = 0, stagger = false) {
    const t = angle * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
    const uv = points.map(p => ({ x: c * p.x + s * p.y, y: -s * p.x + c * p.y }));
    const levels = uv.map(p => p.y);
    const first = Math.ceil(Math.min(...levels) / spacing), last = Math.floor(Math.max(...levels) / spacing);
    for (let row = first; row <= last; row++) {
      const v = row * spacing;
      const hits: number[] = [];
      for (let i = 0; i < uv.length; i++) {
        const a = uv[i]!, b = uv[(i + 1) % uv.length]!;
        if ((a.y > v) !== (b.y > v)) hits.push(a.x + (v - a.y) * (b.x - a.x) / (b.y - a.y));
      }
      hits.sort((a,b) => a-b);
      function stroke(lo: number, hi: number) {
        if (hi - lo > 0.001) strokes.push([{ x: c*lo - s*v, y: s*lo + c*v }, { x: c*hi - s*v, y: s*hi + c*v }]);
      }
      for (let i = 1; i < hits.length; i += 2) {
        const lo = hits[i-1]!, hi = hits[i]!;
        if (!dashFraction) { stroke(lo, hi); continue; }
        const phase = stagger && row % 2 ? spacing / 2 : 0;
        for (let u = Math.floor((lo-phase)/spacing)*spacing+phase; u < hi; u += spacing) {
          stroke(Math.max(lo,u), Math.min(hi,u+spacing*dashFraction));
        }
      }
    }
  }
  switch (hatch.pattern) {
    case 'tile':
    case 'cross_hatch': family(degrees); family(degrees+90); break;
    case 'concrete': family(degrees, 0.35, true); family(degrees+70, 0.18, true); break;
    case 'dot': family(degrees, 0.06); break;
    case 'sand': family(degrees, 0.12, true); break;
    case 'hatch_45': family(degrees); break;
  }
  return strokes;
}
