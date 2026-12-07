import type { LightFixture, Point2D, Space } from '@lamna/types';
import polygonClipping, { type Pair } from 'polygon-clipping';
import { roomPolygon } from './roomPolygon.js';
import { pointInPolygon } from './placementWarnings.js';
import { closedRoomBoundary, falseCeilingHeightMm, falseCeilingPolygon } from './layoutConflicts.js';
import { modulePlanOutline } from './planDrawScale.js';
import { moduleCarcassCenterYMm } from './cabinetStack.js';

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

function polygonEdgeClearance(point: Point2D, polygon: Point2D[]) {
  let clearance = Infinity;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i]!, b = polygon[(i + 1) % polygon.length]!;
    const dx = b.x - a.x, dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    clearance = Math.min(clearance, Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy));
  }
  return clearance;
}

const DOWNLIGHT_RADIUS_MM = 50;
const RECESSED_EMITTER_DEPTH_MM = 25;

/** Keep the grid unless an aperture sits next to a cabinet at emitter height. */
export function planRecessedGrid(
  room: Pick<Space, 'lights'> & Partial<Pick<Space, 'modules' | 'moduleStyles'>>,
  outline: Point2D[], count: number, height: number,
  beamDeg: number | null = CEILING_DOWNLIGHT_DEFAULTS.beamDeg,
) {
  const grid = ceilingFixtureGrid(outline, count, height, room.lights ?? []);
  const beamSlope = beamDeg === null ? 0 : Math.tan(beamDeg * Math.PI / 360);
  const blockers = (room.modules ?? []).flatMap(module => {
    if (module.hidden || module.excludedFromProduction) return [];
    const style = room.moduleStyles?.find(candidate => candidate.moduleId === module.id);
    const center = moduleCarcassCenterYMm(module, style);
    const emitterHeight = height - RECESSED_EMITTER_DEPTH_MM;
    const bottom = center - module.height / 2;
    if (center + module.height / 2 < emitterHeight || bottom > height) return [];
    // Limit the check to the near beam, one cabinet depth below the emitter
    // or the bottom of the obstruction if it ends sooner.
    const nearThrow = Math.min(module.depth, Math.max(0, emitterHeight - bottom));
    return [{ polygon: modulePlanOutline(module), setback: Math.max(DOWNLIGHT_RADIUS_MM, nearThrow * beamSlope) }];
  });
  const setbackFrom = (point: Point2D, polygon: Point2D[]) =>
    pointInPolygon(point, polygon) ? 0 : polygonEdgeClearance(point, polygon);
  const blocked = (point: Point2D) => blockers.some(({ polygon }) => setbackFrom(point, polygon) < DOWNLIGHT_RADIUS_MM);
  const occupied = [...grid.filter(point => point.fixtureId || !blocked(point)), ...(room.lights ?? [])
    .filter(light => light.kind === 'recessed' && !light.hidden && Math.abs(light.z - height) <= 1)];
  const offsets = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
  return grid.flatMap((point, index) => {
    if (point.fixtureId) return [{ ...point, index }];
    let position: Point2D | undefined = point;
    if (blocked(point)) {
      position = undefined;
      let bestClearance = 0;
      for (let distance = DOWNLIGHT_RADIUS_MM; bestClearance < 1 && distance <= 400; distance += DOWNLIGHT_RADIUS_MM) {
        const candidates = offsets.map(([x, y]) => ({
          x: point.x + x! * distance / Math.hypot(x!, y!),
          y: point.y + y! * distance / Math.hypot(x!, y!),
        })).filter(candidate => pointInPolygon(candidate, outline) &&
          polygonEdgeClearance(candidate, outline) >= DOWNLIGHT_RADIUS_MM && !blocked(candidate) &&
          occupied.every(other => Math.hypot(candidate.x - other.x, candidate.y - other.y) >= 2 * DOWNLIGHT_RADIUS_MM));
        for (const candidate of candidates) {
          const clearance = Math.min(1, ...blockers.map(({ polygon, setback }) => setbackFrom(candidate, polygon) / setback));
          if (clearance > bestClearance) {
            position = candidate;
            bestClearance = clearance;
          }
        }
      }
      if (!position) return [];
      occupied.push(position);
    }
    return [{ ...position, index }];
  });
}

/** Supply fittings at automatic grid positions that do not already have one. */
export function resolveCeilingDownlights(
  room: Pick<Space, 'walls' | 'lights' | 'falseCeiling'> & Partial<Pick<Space, 'modules' | 'moduleStyles'>>,
  beamClearance = true,
) {
  const ceiling = room.falseCeiling;
  if (!ceiling?.enabled || !ceiling.lights) return { positions: [], generated: [] };
  const outline = falseCeilingPolygon(room);
  const height = falseCeilingHeightMm(room);
  const settings = ceiling.downlights ?? CEILING_DOWNLIGHT_DEFAULTS;
  const generated: LightFixture[] = [];
  const positions = planRecessedGrid(room, outline, ceiling.lights, height, beamClearance ? settings.beamDeg : null)
    .map(({ index, ...position }) => {
      if (position.fixtureId) return position;
      const id = `fc-grid-downlight-${index}`;
      generated.push({
        id, kind: 'recessed', style: 'cob-downlight', x: position.x, y: position.y, z: height,
        ...settings, on: settings.lumens > 0,
      });
      return { ...position, fixtureId: id };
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
      const clearance = polygonEdgeClearance(point, ring);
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
