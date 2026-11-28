import { floorTileSetout } from '@lamna/parametric';
import { useMemo } from 'react';
import { Group, Line, Rect, Shape } from 'react-konva';
import type Konva from 'konva';
import type { FloorTiling, Point2D, Wall, WallTreatment } from '@lamna/types';
import { wallOverlayLocalRect } from '../../lib/wallTreatmentMask';

/**
 * Phase-5 visual layer: paints `wallTreatments`, `floorTilings` and the
 * `falseCeiling` indicator on the 2D plan. Pure presentation — no input
 * handling — so it lives in its own `Layer listening={false}` in `FloorPlan`.
 */

export function FalseCeilingShape({
  polygon,
  color,
  cove,
}: {
  polygon: Point2D[];
  color?: string;
  cove?: boolean;
}) {
  const points = useMemo(() => {
    const arr: number[] = [];
    for (const p of polygon) arr.push(p.x, p.y);
    return arr;
  }, [polygon]);
  if (polygon.length < 3) return null;
  const stroke = cove ? '#f59e0b' : color ?? '#38bdf8';
  return (
    <Line
      points={points}
      closed
      listening={false}
      fill={withAlpha(color ?? '#38bdf8', 0.12)}
      stroke={stroke}
      strokeWidth={cove ? 18 : 12}
      dash={cove ? [40, 24] : [28, 18]}
    />
  );
}

export function FloorTilingShape({ tiling }: { tiling: FloorTiling }) {
  const points = useMemo(() => {
    const arr: number[] = [];
    for (const p of tiling.polygon) arr.push(p.x, p.y);
    return arr;
  }, [tiling.polygon]);
  if (tiling.polygon.length < 3) return null;

  return (
    <Group listening={false}>
      {/* Base fill — uses the tile colour at 35% opacity so the room polygon
       *  underneath still reads. */}
      <Line points={points} closed fill={withAlpha(tiling.color, 0.35)} />
      {/* Tile grid lines, clipped to the polygon. */}
      <TileGrid tiling={tiling} />
    </Group>
  );
}

function TileGrid({ tiling }: { tiling: FloorTiling }) {
  const bbox = useMemo(() => bboxOf(tiling.polygon), [tiling.polygon]);
  const geometry = useMemo(() => floorTileSetout(tiling), [tiling]);
  if (!tiling.pattern || tiling.pattern === 'grid' || tiling.pattern === 'running-bond') {
    return <Shape listening={false} sceneFunc={ctx => {
      ctx.beginPath();
      for (const [a,b] of geometry.lines) { ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y); }
      ctx.strokeStyle = withAlpha(tiling.color, 0.75);
      ctx.lineWidth = Math.max(5, tiling.grout);
      ctx.stroke();
    }} />;
  }
  if (!bbox) return null;
  const angle = ((tiling.rotation ?? 0) * Math.PI) / 180;
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  const w = tiling.tileWidth + tiling.grout;
  const h = tiling.tileHeight + tiling.grout;
  const diag = Math.hypot(bbox.w, bbox.h) / 2;
  const pattern = tiling.pattern ?? 'grid';

  // World-space transform helper — rotates `(u, v)` (pattern-local
  // coordinates) into Konva canvas coordinates centred on the tile bbox.
  const tx = (u: number, v: number): [number, number] => [
    bbox.cx + cosA * u - sinA * v,
    bbox.cy + sinA * u + cosA * v,
  ];

  const sceneFunc = (ctx: Konva.Context) => {
    ctx.beginPath();

    if (pattern === 'herringbone') {
      // Alternating ±45° short tile strokes, spaced by tile diagonal.
      const step = Math.min(w, h);
      const half = Math.SQRT1_2 * (tiling.tileWidth || step);
      for (let v = -diag; v <= diag; v += step) {
        for (let u = -diag; u <= diag; u += step) {
          const flip = (Math.floor(u / step) + Math.floor(v / step)) % 2 === 0;
          const dx = half;
          const dy = flip ? half : -half;
          const [x1, y1] = tx(u - dx, v - dy);
          const [x2, y2] = tx(u + dx, v + dy);
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
        }
      }
    } else {
      // Vertical (tile-width) lines
      for (let off = -diag; off <= diag; off += w) {
        const [x1, y1] = tx(off, -diag);
        const [x2, y2] = tx(off, diag);
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
      }
      // Horizontal (tile-height) lines, with row-stagger for running-bond
      // and basket-weave (basket-weave staggers every 2 rows by half).
      let row = 0;
      for (let off = -diag; off <= diag; off += h) {
        let stagger = 0;
        if (pattern === 'basket-weave') stagger = (Math.floor(row / 2) % 2) * (w / 2);
        const [x1, y1] = tx(-diag + stagger, off);
        const [x2, y2] = tx(diag + stagger, off);
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        row += 1;
      }
      // TODO: 'hexagon' pattern — needs a true hex tessellation pass; falls
      // back to grid for now so designers still see the SKU dimensions.
    }

    ctx.strokeStyle = withAlpha(tiling.color, 0.6);
    ctx.lineWidth = Math.max(8, tiling.grout * 2);
    ctx.stroke();
  };
  return <Shape sceneFunc={sceneFunc} listening={false} />;
}

/**
 * Paint a thin coloured/striped overlay on top of a wall to indicate paint
 * colour or a tile pattern was assigned to it.
 */
export function WallTreatmentShape({
  wall,
  treatment,
}: {
  wall: Wall;
  treatment: WallTreatment;
}) {
  const dx = wall.end.x - wall.start.x;
  const dy = wall.end.y - wall.start.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return null;
  const cx = (wall.start.x + wall.end.x) / 2;
  const cy = (wall.start.y + wall.end.y) / 2;
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  const overlay = treatment.tilePattern?.color ?? treatment.paintColor ?? '#f59e0b';
  const stripeH = Math.max(40, wall.thickness * 0.45);
  const rect = wallOverlayLocalRect(len, stripeH, treatment.shapeMask);
  if (rect.width < 1 || rect.height < 1) return null;
  return (
    <Group x={cx} y={cy} rotation={angle} listening={false}>
      <Rect
        x={rect.x}
        y={rect.y}
        width={rect.width}
        height={rect.height}
        fill={withAlpha(overlay, treatment.tilePattern ? 0.55 : 0.85)}
      />
      {treatment.tilePattern && (
        // Thin vertical ticks every tileWidth to hint at tile spacing in plan
        <TilePatternTicks
          length={rect.width}
          tileWidth={treatment.tilePattern.tileWidth}
          y0={rect.y}
          y1={rect.y + rect.height}
          originX={rect.x}
        />
      )}
    </Group>
  );
}

function TilePatternTicks({
  length,
  tileWidth,
  y0,
  y1,
  originX = 0,
}: {
  length: number;
  tileWidth: number;
  y0: number;
  y1: number;
  originX?: number;
}) {
  const ticks: number[] = [];
  for (let off = originX + tileWidth; off < originX + length; off += tileWidth) {
    ticks.push(off);
  }
  return (
    <>
      {ticks.map((x, i) => (
        <Line
          key={i}
          points={[x, y0, x, y1]}
          stroke="#0f172a"
          strokeWidth={4}
          opacity={0.5}
        />
      ))}
    </>
  );
}

function bboxOf(points: { x: number; y: number }[]) {
  if (points.length === 0) return null;
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    w: maxX - minX,
    h: maxY - minY,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
  };
}

function withAlpha(hex: string, a: number): string {
  // #rrggbb -> rgba(r,g,b,a); leaves arbitrary CSS strings untouched.
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return hex;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${a})`;
}
