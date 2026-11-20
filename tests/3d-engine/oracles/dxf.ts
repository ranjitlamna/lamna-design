/**
 * DXF oracle — parse with `dxf-parser` (independent of `@lamna/dwg`'s own
 * tag iterator) and measure plan geometry.
 */
import DxfParser from 'dxf-parser';

export interface DxfPoint {
  x: number;
  y: number;
}

export interface DxfEntity {
  type: string;
  layer?: string;
  vertices?: Array<DxfPoint & { bulge?: number }>;
  center?: DxfPoint;
  radius?: number;
  /** dxf-parser reports ARC angles in radians. */
  startAngle?: number;
  endAngle?: number;
  shape?: boolean;
  text?: string;
}

export interface ParsedDxf {
  entities: DxfEntity[];
  layers: string[];
}

export function parseDxf(text: string): ParsedDxf {
  const parsed = new DxfParser().parseSync(text) as unknown as {
    entities: DxfEntity[];
    tables?: { layer?: { layers?: Record<string, unknown> } };
  } | null;
  if (!parsed) throw new Error('dxf-parser returned null');
  return {
    entities: parsed.entities ?? [],
    layers: Object.keys(parsed.tables?.layer?.layers ?? {}),
  };
}

export function entityCounts(d: ParsedDxf): Record<string, number> {
  const out: Record<string, number> = {};
  for (const e of d.entities) {
    const k = `${e.layer ?? '?'}:${e.type}`;
    out[k] = (out[k] ?? 0) + 1;
  }
  return out;
}

function bulgeSegmentLength(a: DxfPoint, b: DxfPoint, bulge: number): number {
  const chord = Math.hypot(b.x - a.x, b.y - a.y);
  if (!bulge) return chord;
  const theta = 4 * Math.atan(Math.abs(bulge));
  const r = chord / (2 * Math.sin(theta / 2));
  return r * theta;
}

/** Plan length of a curve-like entity (LINE / ARC / LWPOLYLINE / POLYLINE / CIRCLE). */
export function entityLength(e: DxfEntity): number {
  switch (e.type) {
    case 'LINE': {
      const [a, b] = e.vertices ?? [];
      return a && b ? Math.hypot(b.x - a.x, b.y - a.y) : 0;
    }
    case 'ARC': {
      let sweep = (e.endAngle ?? 0) - (e.startAngle ?? 0);
      while (sweep <= 0) sweep += 2 * Math.PI;
      return (e.radius ?? 0) * sweep;
    }
    case 'CIRCLE':
      return 2 * Math.PI * (e.radius ?? 0);
    case 'LWPOLYLINE':
    case 'POLYLINE': {
      const v = e.vertices ?? [];
      let len = 0;
      const n = e.shape ? v.length : v.length - 1;
      for (let i = 0; i < n; i++) {
        const a = v[i]!;
        const b = v[(i + 1) % v.length]!;
        len += bulgeSegmentLength(a, b, a.bulge ?? 0);
      }
      return len;
    }
    default:
      return 0;
  }
}

/** Sample points along a curve-like entity (endpoints + arc interior). */
export function entitySamplePoints(e: DxfEntity, perArc = 8): DxfPoint[] {
  switch (e.type) {
    case 'LINE':
      return (e.vertices ?? []).map((p) => ({ x: p.x, y: p.y }));
    case 'ARC': {
      const c = e.center!;
      const r = e.radius ?? 0;
      let a0 = e.startAngle ?? 0;
      let a1 = e.endAngle ?? 0;
      while (a1 <= a0) a1 += 2 * Math.PI;
      const out: DxfPoint[] = [];
      for (let i = 0; i <= perArc; i++) {
        const a = a0 + ((a1 - a0) * i) / perArc;
        out.push({ x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) });
      }
      return out;
    }
    case 'LWPOLYLINE':
    case 'POLYLINE':
      return (e.vertices ?? []).map((p) => ({ x: p.x, y: p.y }));
    default:
      return [];
  }
}
