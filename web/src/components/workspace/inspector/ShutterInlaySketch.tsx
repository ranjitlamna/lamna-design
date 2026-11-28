import { useState } from 'react';
import type { Point2D, ShutterFaceDesign } from '@lamna/types';
import { polygonAreaMm2, segmentSegmentIntersection } from '@lamna/parametric';

function outlineError(pts: Point2D[]): string | undefined {
  if (pts.length < 3) return 'Place at least three corners.';
  const edges = pts.map((start, i) => ({ start, end: pts[(i + 1) % pts.length]! }));
  for (const [i, a] of edges.entries()) {
    for (let j = i + 2; j < edges.length; j++) {
      if (i === 0 && j === edges.length - 1) continue;
      if (segmentSegmentIntersection(a, edges[j]!)) return 'The outline crosses itself.';
    }
    const b = edges[(i + 1) % edges.length]!;
    const dx = a.end.x - a.start.x, dy = a.end.y - a.start.y;
    const ex = b.end.x - b.start.x, ey = b.end.y - b.start.y;
    if (Math.abs(dx * ey - dy * ex) < 1e-8 && dx * ex + dy * ey < 0) return 'Two adjacent edges overlap.';
  }
  if (polygonAreaMm2(pts.map(p => [p.x, p.y])) < 0.01) return 'The outline needs an enclosed area.';
}

export function ShutterInlaySketch({ width, height, face, onAdd }: {
  width: number; height: number; face?: ShutterFaceDesign; onAdd: (poly: Point2D[]) => boolean;
}) {
  const [active, setActive] = useState(false);
  const [points, setPoints] = useState<Point2D[]>([]);
  const [x, setX] = useState('');
  const [y, setY] = useState('');
  const [error, setError] = useState('');
  const reset = () => { setActive(false); setPoints([]); setX(''); setY(''); setError(''); };
  const addPoint = (p: Point2D) => {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || p.x < 0 || p.x > width || p.y < 0 || p.y > height) {
      setError('Enter a point inside the shutter.'); return;
    }
    if (points.some(q => Math.hypot(q.x - p.x, q.y - p.y) < 0.01)) {
      setError('That corner already exists. Use Finish inlay to close the outline.'); return;
    }
    if (points.length >= 64) { setError('An outline can contain up to 64 corners.'); return; }
    setError(''); setPoints([...points, p]);
  };
  if (!active) return <button type="button" className="ws-button" onClick={() => setActive(true)}>Draw shutter inlay</button>;
  return <fieldset className="space-y-2 border p-2 text-xs">
    <legend>Shutter inlay</legend>
    <p>Click corners or enter millimetres from the bottom left. Shared fronts scale this outline to each shutter.</p>
    <svg role="img" aria-label="Shutter face drawing area" viewBox={`0 0 ${width} ${height}`}
      className="block w-full cursor-crosshair" style={{ aspectRatio: String(width / height), maxHeight: 300 }}
      onClick={event => {
        const matrix = event.currentTarget.getScreenCTM();
        if (!matrix) return;
        const pos = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
        addPoint({ x: Math.round(pos.x * 10) / 10, y: Math.round((height - pos.y) * 10) / 10 });
      }}>
      <rect width={width} height={height} fill="#f4eee2" stroke="#685746" />
      {face?.regions.map(r => {
        const coords = r.poly.map(p => `${p.x * width},${(1 - p.y) * height}`).join(' ');
        return r.kind === 'groove'
          ? <polyline key={r.id} points={coords} fill="none" stroke="#7e7267" strokeWidth={face.grooveWidthMm ?? 6} />
          : <polygon key={r.id} points={coords} fill={r.kind === 'inlay' ? '#b8aa91' : 'none'} stroke="#998d7b" />;
      })}
      <polyline points={points.map(p => `${p.x},${height - p.y}`).join(' ')} fill="none" stroke="#176a69" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      {points.map((p,i) => <circle key={i} cx={p.x} cy={height - p.y} r={Math.min(width,height) * 0.009} fill="#176a69" />)}
    </svg>
    <p>{width} × {height} mm · {points.length} corners</p>
    <div className="flex gap-1">
      <label>X (mm)<input type="number" step="any" className="ws-input w-full" value={x} onChange={e => setX(e.target.value)} /></label>
      <label>Y (mm)<input type="number" step="any" className="ws-input w-full" value={y} onChange={e => setY(e.target.value)} /></label>
    </div>
    {error && <p role="alert">{error}</p>}
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={!x || !y} onClick={() => addPoint({ x: Number(x), y: Number(y) })}>Add corner</button>
      <button type="button" disabled={!points.length} onClick={() => { setPoints(points.slice(0, -1)); setError(''); }}>Undo corner</button>
      <button type="button" onClick={() => {
        const reason = outlineError(points);
        if (reason) { setError(reason); return; }
        if (onAdd(points.map(p => ({ x: p.x / width, y: p.y / height })))) reset();
      }}>Finish inlay</button>
      <button type="button" onClick={reset}>Cancel inlay</button>
    </div>
  </fieldset>;
}
