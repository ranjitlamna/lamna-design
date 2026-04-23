/**
 * Hatch pattern catalogue + canvas-texture builders.
 *
 * Hatches are described as a small list of strokes inside a unit tile
 * (`tilePx` square). The builder rasterises each pattern to a tileable
 * `OffscreenCanvas`-compatible 2D context which the consumer (Three.js
 * `CanvasTexture` or Konva `Image`) can wrap onto any surface.
 *
 * Patterns are resolved by slug so designs can carry just a `'brick'`
 * string in their schema and the renderer picks up the right stroke list.
 */

export interface HatchStroke {
  /** Move-to + line-to pairs in tile-relative 0..1 coordinates. */
  pts: Array<[number, number]>;
  width?: number;
}

export interface HatchPattern {
  slug: string;
  label: string;
  strokes: HatchStroke[];
  /** Foreground stroke colour (hex). */
  fg: string;
  /** Background fill colour (hex). */
  bg: string;
  /** Typical world tile size, mm. */
  tileMm: number;
}

const PATTERNS: Record<string, HatchPattern> = {
  diagonal: {
    slug: 'diagonal',
    label: 'Diagonal',
    fg: '#7f1d1d',
    bg: '#ffffff',
    tileMm: 80,
    strokes: [{ pts: [[-0.1, 1.1], [1.1, -0.1]] }],
  },
  brick: {
    slug: 'brick',
    label: 'Brick',
    fg: '#7c2d12',
    bg: '#fef3c7',
    tileMm: 240,
    strokes: [
      { pts: [[0, 0.5], [1, 0.5]] },
      { pts: [[0, 0], [0, 0.5]] },
      { pts: [[0.5, 0.5], [0.5, 1]] },
      { pts: [[1, 0], [1, 0.5]] },
    ],
  },
  concrete: {
    slug: 'concrete',
    label: 'Concrete',
    fg: '#475569',
    bg: '#e5e7eb',
    tileMm: 60,
    strokes: [
      { pts: [[0.15, 0.2]] }, // dot
      { pts: [[0.7, 0.4]] },
      { pts: [[0.3, 0.7]] },
      { pts: [[0.85, 0.85]] },
    ],
  },
  insulation: {
    slug: 'insulation',
    label: 'Insulation (batt)',
    fg: '#6b7280',
    bg: '#fffbeb',
    tileMm: 120,
    strokes: [
      // simple sinusoidal squiggle approximated by polyline
      {
        pts: [
          [0, 0.5], [0.1, 0.2], [0.2, 0.5], [0.3, 0.8],
          [0.4, 0.5], [0.5, 0.2], [0.6, 0.5], [0.7, 0.8],
          [0.8, 0.5], [0.9, 0.2], [1, 0.5],
        ],
      },
    ],
  },
  tile: {
    slug: 'tile',
    label: 'Tile',
    fg: '#6b7280',
    bg: '#f8fafc',
    tileMm: 300,
    strokes: [
      { pts: [[0, 0], [1, 0]] },
      { pts: [[0, 0], [0, 1]] },
    ],
  },
  wood: {
    slug: 'wood',
    label: 'Wood plank',
    fg: '#92400e',
    bg: '#fde68a',
    tileMm: 200,
    strokes: [
      { pts: [[0, 0.2], [1, 0.18]] },
      { pts: [[0, 0.5], [1, 0.52]] },
      { pts: [[0, 0.8], [1, 0.78]] },
    ],
  },
  carpet: {
    slug: 'carpet',
    label: 'Carpet',
    fg: '#4b5563',
    bg: '#fef2f2',
    tileMm: 50,
    strokes: [
      { pts: [[0.2, 0.2], [0.4, 0.3]] },
      { pts: [[0.6, 0.1], [0.8, 0.4]] },
      { pts: [[0.1, 0.7], [0.3, 0.9]] },
      { pts: [[0.5, 0.6], [0.9, 0.8]] },
    ],
  },
};

export const HATCH_SLUGS = Object.keys(PATTERNS) as HatchPatternSlug[];
export type HatchPatternSlug =
  | 'diagonal'
  | 'brick'
  | 'concrete'
  | 'insulation'
  | 'tile'
  | 'wood'
  | 'carpet';

export function getHatchPattern(slug?: string): HatchPattern {
  if (!slug) return PATTERNS.diagonal!;
  return PATTERNS[slug] ?? PATTERNS.diagonal!;
}

/**
 * Rasterise a hatch into a square 2D canvas. Returns the canvas so the
 * caller can wrap it (Three: `new CanvasTexture(canvas)`; Konva: feed
 * directly into `Konva.Image`).
 */
export function rasteriseHatch(
  pattern: HatchPattern,
  pxPerTile = 64
): unknown | null {
  // We intentionally avoid DOM types here so this module compiles in
  // node-only contexts (the parametric tsconfig targets ES, no `dom` lib).
  // Callers that pass the result to Three.js / Konva know the canvas type.
  const globalRef = globalThis as Record<string, any>;
  let c: any = null;
  if (typeof globalRef.document !== 'undefined' && globalRef.document.createElement) {
    c = globalRef.document.createElement('canvas');
    c.width = c.height = pxPerTile;
  } else if (typeof globalRef.OffscreenCanvas !== 'undefined') {
    c = new globalRef.OffscreenCanvas(pxPerTile, pxPerTile);
  }
  if (!c) return null;
  const g: any = c.getContext('2d');
  if (!g) return null;
  g.fillStyle = pattern.bg;
  g.fillRect(0, 0, pxPerTile, pxPerTile);
  g.strokeStyle = pattern.fg;
  g.fillStyle = pattern.fg;
  g.lineWidth = Math.max(1, pxPerTile / 32);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const stroke of pattern.strokes) {
    if (stroke.pts.length === 1) {
      const p = stroke.pts[0]!;
      g.beginPath();
      g.arc(p[0] * pxPerTile, p[1] * pxPerTile, g.lineWidth * 1.2, 0, Math.PI * 2);
      g.fill();
      continue;
    }
    if (stroke.width) g.lineWidth = stroke.width * pxPerTile;
    g.beginPath();
    const first = stroke.pts[0]!;
    g.moveTo(first[0] * pxPerTile, first[1] * pxPerTile);
    for (let i = 1; i < stroke.pts.length; i++) {
      const p = stroke.pts[i]!;
      g.lineTo(p[0] * pxPerTile, p[1] * pxPerTile);
    }
    g.stroke();
  }
  return c;
}
