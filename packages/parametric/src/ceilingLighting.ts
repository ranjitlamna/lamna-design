import type { LightFixture, Point2D, Space } from '@lamna/types';
import polygonClipping, { type Pair } from 'polygon-clipping';
import { roomPolygon } from './roomPolygon.js';
import { pointInPolygon } from './placementWarnings.js';
import { closedRoomBoundary, falseCeilingHeightMm, falseCeilingPolygon } from './layoutConflicts.js';

export const COVE_LIGHT_ID_PREFIX = 'fc-cove-';
export const CEILING_DOWNLIGHT_DEFAULTS = { lumens: 450, kelvin: 3500, beamDeg: 55 } as const;
export const CONCEALED_COVE_GEOMETRY = { trayThicknessMm: 18, emitterOffsetMm: 23 } as const;

/** An upward fixture needs a ceiling above it and space for the reflected light to leave the tray. */
export function canUseConcealedCove(room: Pick<Space, 'walls' | 'falseCeiling'>): boolean {
  const ceiling = room.falseCeiling;
  const panel = ceiling?.polygon;
  if (!ceiling?.enabled || !panel || panel.length < 3 || ceiling.dropMm <= CONCEALED_COVE_GEOMETRY.emitterOffsetMm) return false;
  const boundary = closedRoomBoundary(room)?.map(([x, y]) => ({ x, y }));
  if (!boundary) return false;
  const area = (ring: Point2D[]) => Math.abs(ring.reduce((sum, a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    return sum + a.x * b.y - b.x * a.y;
  }, 0));
  const panelArea = area(panel);
  const ring = (polygon: Point2D[]) => polygon.map(({ x, y }): Pair => [x, y]);
  return panelArea > 0 && panelArea < area(boundary) &&
    !polygonClipping.difference([ring(panel)], [ring(boundary)]).length;
}

export function hasManagedCeilingCove(room: Pick<Space, 'falseCeiling' | 'lights'>): boolean {
  return room.falseCeiling?.coveFixtureBank === true || (room.lights ?? []).some(light =>
    light?.kind === 'cove' && typeof light.id === 'string' && light.id.startsWith(COVE_LIGHT_ID_PREFIX));
}

/** Keep a grid aperture attached to one recessed fitting, including when switched off. */
export function ceilingFixtureGrid(ring: Point2D[], count: number, heightMm: number, fixtures: LightFixture[]):
Array<Point2D & { fixtureId?: string }> {
  const recessed = fixtures.filter(l => l?.kind === 'recessed' && !l.hidden && typeof l.id === 'string'
    && l.id && Math.abs(l.z - heightMm) <= 1);
  return ceilingDownlights(ring, count).map(pt => {
    const atPoint = recessed.find(l => Math.hypot(l.x - pt.x, l.y - pt.y) <= 1);
    return atPoint ? { ...pt, fixtureId: atPoint.id } : pt;
  });
}

/** Supply fittings at automatic grid positions that do not already have one. */
export function resolveCeilingDownlights(room: Pick<Space, 'walls' | 'lights' | 'falseCeiling'>) {
  const ceiling = room.falseCeiling;
  if (!ceiling?.enabled || !ceiling.lights) return { positions: [], generated: [] };
  const outline = falseCeilingPolygon(room);
  const height = falseCeilingHeightMm(room);
  const settings = ceiling.downlights ?? CEILING_DOWNLIGHT_DEFAULTS;
  const generated: LightFixture[] = [];
  const positions = ceilingFixtureGrid(outline, ceiling.lights, height, room.lights ?? []).map((point, index) => {
    if (point.fixtureId) return point;
    const id = `fc-grid-downlight-${index}`;
    generated.push({
      id, kind: 'recessed', style: 'cob-downlight', x: point.x, y: point.y, z: height,
      ...settings, on: settings.lumens > 0,
    });
    return { ...point, fixtureId: id };
  });
  return { positions, generated };
}

/** Start a fixture within its selected room, including rooms away from the plan origin. */
export function initialFixturePosition(room: Pick<Space, 'walls'>): Point2D {
  return ceilingDownlights(roomPolygon(room), 1)[0] ?? room.walls[0]?.start ?? { x: 0, y: 0 };
}

export function ceilingFixtureHeightAt(room: Pick<Space, 'walls' | 'falseCeiling'>, point: Point2D): number {
  const dropped = room.falseCeiling?.enabled && pointInPolygon(point, falseCeilingPolygon(room));
  return falseCeilingHeightMm(dropped ? room : { walls: room.walls });
}

export function ceilingCoveEdges(ring: Point2D[], inset: number) {
  if (ring.length < 3) return [];
  const signedArea = ring.reduce((sum,a,i) => {
    const b = ring[(i+1)%ring.length]!;
    return sum + a.x*b.y - b.x*a.y;
  }, 0);
  const sign = Math.sign(signedArea);
  const normals = ring.map((a,i) => {
    const b = ring[(i+1)%ring.length]!, dx = b.x-a.x, dy = b.y-a.y, length = Math.hypot(dx,dy) || 1;
    return { x: -sign*dy/length, y: sign*dx/length };
  });
  const corners = ring.map((p,i) => {
    const a = normals[(i+ring.length-1)%ring.length]!, b = normals[i]!;
    const divisor = 1+a.x*b.x+a.y*b.y;
    const scale = divisor > 0.001 ? inset/divisor : 0;
    return { x:p.x+scale*(a.x+b.x), y:p.y+scale*(a.y+b.y) };
  });
  return corners.flatMap((start,i) => {
    const end = corners[(i+1)%corners.length]!, a = ring[i]!, b = ring[(i+1)%ring.length]!;
    if ((end.x-start.x)*(b.x-a.x)+(end.y-start.y)*(b.y-a.y) <= 0) return [];
    const x = (start.x+end.x)/2, y = (start.y+end.y)/2;
    if (inset && !pointInPolygon({x,y},ring)) return [];
    return [{x,y,length:Math.hypot(end.x-start.x,end.y-start.y), angle:Math.atan2(end.y-start.y,end.x-start.x)}];
  });
}

/** Distribute 100 mm downlights inside the actual ceiling, including concave outlines. */
export function ceilingDownlights(ring: Point2D[], count: number): Point2D[] {
  if (ring.length < 3 || !count) return [];
  const xs = ring.map(p => p.x), ys = ring.map(p => p.y);
  const left = Math.min(...xs), top = Math.min(...ys);
  const width = Math.max(...xs) - left, depth = Math.max(...ys) - top;
  if (width < 100 || depth < 100) return [];
  const rectangle = new Set(xs).size === 2 && new Set(ys).size === 2 &&
    ring.length === 4 && ring.every((p,i) => p.x === ring[(i+1)%4]!.x || p.y === ring[(i+1)%4]!.y);
  if (rectangle) {
    const across = Math.max(1, Math.min(Math.floor(width / 100), Math.ceil(Math.sqrt(count * width / depth)), count));
    const n = Math.min(count, across * Math.floor(depth / 100));
    const rows = Math.ceil(n / across);
    const lights: Point2D[] = [];
    for (let row = 0; row < rows; row++) {
      const cols = Math.floor(n / rows) + Number(row < n % rows);
      for (let col = 0; col < cols; col++) lights.push({
        x: left + width * (col + 0.5) / cols, y: top + depth * (row + 0.5) / rows,
      });
    }
    return lights;
  }
  const columns = Math.min(128, Math.max(1, Math.ceil(Math.sqrt(count * width / depth) * 4)));
  const rows = Math.min(128, Math.max(1, Math.ceil(Math.sqrt(count * depth / width) * 4)));
  const candidates = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      const point = { x: left + (col + 0.5) * width / columns, y: top + (row + 0.5) * depth / rows };
      if (!pointInPolygon(point, ring)) continue;
      let clearance = Infinity;
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i]!, b = ring[(i+1) % ring.length]!, dx = b.x-a.x, dy = b.y-a.y;
        const t = Math.max(0, Math.min(1, ((point.x-a.x)*dx + (point.y-a.y)*dy) / (dx*dx+dy*dy || 1)));
        clearance = Math.min(clearance, Math.hypot(point.x-a.x-t*dx, point.y-a.y-t*dy));
      }
      if (clearance >= 50) candidates.push({ point, spacing: 2 * clearance });
    }
  }
  const result: Point2D[] = [];
  while (result.length < count && candidates.length) {
    const best = candidates.reduce((a,b) => a.spacing >= b.spacing ? a : b);
    if (best.spacing < 100) break;
    result.push(best.point);
    for (const c of candidates) {
      c.spacing = Math.min(c.spacing, Math.hypot(c.point.x-best.point.x, c.point.y-best.point.y));
    }
  }
  return result;
}
