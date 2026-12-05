import { ceilingCoveEdges, COVE_LIGHT_ID_PREFIX } from '@lamna/parametric';
import type { FalseCeiling, LightFixture, Point2D, Space } from '@lamna/types';
import { roomPolygon } from './geometry';

export { COVE_LIGHT_ID_PREFIX };
export const DEFAULT_COVE_HEIGHT_MM = 80;
export const DEFAULT_COVE_INSET_MM = 80;
export const DEFAULT_COVE_COLOR = '#fff8e7';
export const DEFAULT_DROP_MM = 200;

const MIN_COVE_EDGE_MM = 50;

export function mergeFalseCeiling(
  current: FalseCeiling | undefined,
  patch: Partial<FalseCeiling>
): FalseCeiling {
  return {
    enabled: true,
    dropMm: DEFAULT_DROP_MM,
    ...current,
    ...patch,
  };
}

export function ceilingMountZMm(wallHeightMm: number, dropMm: number): number {
  return Math.max(0, wallHeightMm - dropMm);
}

export function traceFalseCeilingPolygon(room: Space): Point2D[] {
  return roomPolygon(room);
}

export function isCoveLightId(id: string): boolean {
  return id.startsWith(COVE_LIGHT_ID_PREFIX);
}

export function coveLightsFromPolygon(polygon: Point2D[], zMm: number, insetMm = 0): LightFixture[] {
  if (polygon.length < 3) return [];
  const out: LightFixture[] = [];
  for (const [i, edge] of ceilingCoveEdges(polygon, insetMm).entries()) {
    const { x, y, length } = edge;
    if (length < MIN_COVE_EDGE_MM) continue;
    out.push({
      id: `${COVE_LIGHT_ID_PREFIX}${i}`,
      kind: 'cove',
      x,
      y,
      z: zMm,
      length,
      iesPreset: 'cove-strip',
      lumens: 420,
      kelvin: 2700,
      beamDeg: 95,
      on: true,
    });
  }
  return out;
}

export function syncCoveLights(
  existing: LightFixture[] | undefined,
  nextCove: LightFixture[],
  previousCove: LightFixture[] = [],
): LightFixture[] {
  const current = existing ?? [];
  const kept = current.filter((l) => !isCoveLightId(l.id));
  const prior = new Map(current.map(l => [l.id, l]));
  const previous = new Map(previousCove.map(edge => [edge.id, edge]));
  const sameRun = (a: LightFixture, b?: LightFixture) =>
    b?.kind === 'cove' && a.x === b.x && a.y === b.y && a.length === b.length;
  const next = nextCove.filter(edge => prior.has(edge.id) || !sameRun(edge, previous.get(edge.id)));
  return [...kept, ...next.map(edge => {
    const saved = prior.get(edge.id);
    // Changing a finish or the ceiling drop should not reset a lamp.
    // Do not transfer photometry to a different edge after a plan edit.
    return saved && sameRun(edge, saved)
      ? { ...saved, z: edge.z } : edge;
  })];
}

export function applyCoveToggle(
  fc: FalseCeiling | undefined,
  on: boolean,
  polygon: Point2D[],
  zMm: number
): { ceiling: FalseCeiling; coveLights: LightFixture[] } {
  const base = mergeFalseCeiling(fc, { enabled: true });
  if (!on) {
    const ceiling: FalseCeiling = { ...base };
    delete ceiling.coveHeightMm;
    delete ceiling.coveInsetMm;
    delete ceiling.coveColor;
    return { ceiling, coveLights: [] };
  }
  return {
    ceiling: {
      ...base,
      coveHeightMm: base.coveHeightMm && base.coveHeightMm > 0 ? base.coveHeightMm : DEFAULT_COVE_HEIGHT_MM,
      coveInsetMm: base.coveInsetMm && base.coveInsetMm > 0 ? base.coveInsetMm : DEFAULT_COVE_INSET_MM,
      coveColor: base.coveColor ?? DEFAULT_COVE_COLOR,
    },
    coveLights: coveLightsFromPolygon(polygon, zMm),
  };
}

export function insertPolygonVertex(polygon: Point2D[], afterIndex: number): Point2D[] {
  if (polygon.length < 2) return polygon.slice();
  const i = ((afterIndex % polygon.length) + polygon.length) % polygon.length;
  const a = polygon[i]!;
  const b = polygon[(i + 1) % polygon.length]!;
  const mid: Point2D = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const next = polygon.slice();
  next.splice(i + 1, 0, mid);
  return next;
}

export function updatePolygonVertex(polygon: Point2D[], index: number, pt: Point2D): Point2D[] {
  if (index < 0 || index >= polygon.length) return polygon.slice();
  const next = polygon.slice();
  next[index] = { x: pt.x, y: pt.y };
  return next;
}

export function removePolygonVertex(polygon: Point2D[], index: number): Point2D[] {
  if (polygon.length <= 3) return polygon.slice();
  if (index < 0 || index >= polygon.length) return polygon.slice();
  return polygon.filter((_, i) => i !== index);
}
