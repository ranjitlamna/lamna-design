import type { FalseCeiling, LightFixture, Point2D, Space } from '@lamna/types';
import { roomPolygon } from './geometry';

export const COVE_LIGHT_ID_PREFIX = 'fc-cove-';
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

export function coveLightsFromPolygon(polygon: Point2D[], zMm: number): LightFixture[] {
  if (polygon.length < 3) return [];
  const out: LightFixture[] = [];
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i]!;
    const b = polygon[(i + 1) % polygon.length]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    if (length < MIN_COVE_EDGE_MM) continue;
    out.push({
      id: `${COVE_LIGHT_ID_PREFIX}${i}`,
      kind: 'cove',
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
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
  nextCove: LightFixture[]
): LightFixture[] {
  const kept = (existing ?? []).filter((l) => !isCoveLightId(l.id));
  return [...kept, ...nextCove];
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
