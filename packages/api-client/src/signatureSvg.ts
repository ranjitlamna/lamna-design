/** Numeric `x,y` coordinate pair — rejects injected markup in stroke paths. */
const POINT_PAIR = /^-?(?:\d+\.?\d*|\.\d+),-?(?:\d+\.?\d*|\.\d+)$/;

function clampDimension(n: number, fallback: number): number {
  if (!Number.isFinite(n)) return fallback;
  return Math.max(1, Math.min(2000, Math.round(n)));
}

/** Keep only valid numeric coordinate pairs from a stroke or polyline `points` value. */
export function sanitizeStrokePoints(raw: string): string {
  return raw
    .trim()
    .split(/\s+/)
    .filter((token) => POINT_PAIR.test(token))
    .join(' ');
}

function strokeHasPolyline(points: string): boolean {
  return points.split(/\s+/).filter(Boolean).length >= 2;
}

/** Build a minimal signature SVG from stroke path strings (each stroke is space-separated `x,y` pairs). */
export function buildSignatureSvgFromStrokes(
  strokes: string[],
  width: number,
  height: number
): string {
  const w = clampDimension(width, 400);
  const h = clampDimension(height, 200);
  const polylines = strokes
    .map((stroke) => {
      const points = sanitizeStrokePoints(stroke);
      if (!strokeHasPolyline(points)) return '';
      return `<polyline points="${points}" fill="none" stroke="#0f172a" stroke-width="2" />`;
    })
    .filter(Boolean)
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${polylines}</svg>`;
}

/**
 * Rebuild client-supplied SVG from polyline `points` only, stripping scripts, event handlers,
 * and other injected markup.
 */
export function sanitizeSignatureSvg(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed.includes('<svg')) return null;

  const widthMatch = trimmed.match(/\bwidth="(\d+(?:\.\d+)?)"/);
  const heightMatch = trimmed.match(/\bheight="(\d+(?:\.\d+)?)"/);
  const width = widthMatch ? clampDimension(Number(widthMatch[1]), 400) : 400;
  const height = heightMatch ? clampDimension(Number(heightMatch[1]), 200) : 200;

  const strokes: string[] = [];
  const polyRe = /<polyline\b[^>]*\bpoints="([^"]*)"/gi;
  let match: RegExpExecArray | null;
  while ((match = polyRe.exec(trimmed)) !== null) {
    const points = sanitizeStrokePoints(match[1]);
    if (strokeHasPolyline(points)) strokes.push(points);
  }

  if (strokes.length === 0) return null;
  return buildSignatureSvgFromStrokes(strokes, width, height);
}
