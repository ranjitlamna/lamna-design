import type { DesignState, FloorTiling, Point2D, Stair } from '@lamna/types';
import polygonClipping, { type Pair } from 'polygon-clipping';
import earcut, { flatten } from 'earcut';
import { tileJointOrigin } from './floorTileSetout.js';
import { computeStair } from './stairs.js';

export function stairsOpeningOntoRoom(design: DesignState, roomId: string): Stair[] {
  const activeFloors = design.floors ?? design.buildings?.find(building => building.id === design.activeBuildingId)?.floors;
  const floorSets = [activeFloors, ...(design.buildings ?? [])
    .filter(building => building.id !== design.activeBuildingId).map(building => building.floors)];
  const activeRooms = design.rooms ?? [];
  const active = activeRooms.some(room => room.id === roomId);
  const floors = active ? activeFloors : floorSets.find(group => group?.some(floor => floor.rooms.some(room => room.id === roomId)));
  const floorId = active ? design.activeFloorId ?? floors?.[0]?.id : floors?.find(floor => floor.rooms.some(room => room.id === roomId))?.id;
  if (!floors || !floorId) return [];
  const rooms = floors.filter(floor => floors !== activeFloors || floor.id !== design.activeFloorId).flatMap(floor => floor.rooms);
  const sources = active || floors === activeFloors ? [...rooms, ...activeRooms] : rooms;
  return [...new Map(sources.flatMap(room => room.stairs ?? []).filter(stair => !stair.hidden && stair.toFloorId === floorId)
    .map(stair => [stair.id, stair])).values()];
}

/** The full tread run is reserved on the destination floor for headroom. */
export function floorRegionsAroundStairs(
  boundary: Point2D[], stairs: Stair[], cutouts: Point2D[][] = [],
): { polygon: Point2D[]; cutouts: Point2D[][] }[] {
  if (boundary.length < 3) return [];
  const ring = (points: Point2D[]): Pair[] => points.map(({ x, y }) => [x, y]);
  const points = (pairs: Pair[]): Point2D[] => pairs.slice(0, -1).map(([x, y]) => ({ x, y }));
  const treads = stairs.flatMap(stair => computeStair(stair).treads.map(tread => [ring(tread.polygon)]));
  if (!treads.length) return [{ polygon: boundary, cutouts }];
  return polygonClipping.difference([ring(boundary), ...cutouts.map(ring)], ...treads).map(([outer, ...holes]) => ({
    polygon: points(outer!), cutouts: holes.map(points),
  }));
}

export type FloorTileRegion = FloorTiling & { cutouts?: Point2D[][] };

/** Floor finishes are drawn in order. The most recently drawn visible region wins. */
export function visibleFloorTileRegions<T extends FloorTiling>(tiles: T[]): (T & { cutouts?: Point2D[][] })[] {
  const asRing = (polygon: Point2D[]): Pair[] => polygon.map(({ x, y }) => [x, y]);
  const asPoints = (ring: Pair[]): Point2D[] => ring.slice(0, -1).map(([x, y]) => ({ x, y }));
  const rings = tiles.map(tile => asRing(tile.polygon));
  return tiles.flatMap((tile, index) => {
    const ring = rings[index]!;
    const covers = rings.slice(index + 1).filter(other => polygonClipping.intersection([ring], [other]).length);
    if (!covers.length) return [tile];
    return polygonClipping.difference([ring], ...covers.map(cover => [cover])).map(([outer, ...holes]) => ({
      ...tile, origin: tileJointOrigin(tile), polygon: asPoints(outer!),
      ...(holes.length && { cutouts: holes.map(asPoints) }),
    }));
  });
}

/** Triangulate a visible region with holes. Coordinates and winding use floor-plan axes. */
export function floorTileCoverageMesh(region: Pick<FloorTileRegion, 'polygon' | 'cutouts'>) {
  const rings = [region.polygon, ...(region.cutouts ?? [])].map(ring => ring.map(({ x, y }) => [x, y]));
  const { vertices, holes } = flatten(rings);
  const triangles = earcut(vertices, holes);
  return { indices: triangles.reverse(), positions: vertices };
}

export function isLegacyFullRoomBoardLayout(
  tile: Pick<FloorTiling, 'surfaceMaterial' | 'pattern' | 'polygon' | 'tileWidth' | 'tileHeight'>,
  outline: Point2D[],
): boolean {
  if (tile.surfaceMaterial || (tile.pattern !== 'running-bond' && tile.pattern !== 'herringbone') ||
      Math.min(tile.tileWidth, tile.tileHeight) <= 0 ||
      Math.max(tile.tileWidth, tile.tileHeight) < 3 * Math.min(tile.tileWidth, tile.tileHeight) ||
      tile.polygon.length < 3 || outline.length < 3) return false;
  const ring = (pts: Point2D[]): Pair[] => pts.map(p => [p.x,p.y]);
  const area = (pts: Pair[]) => {
    const [x0, y0] = pts[0] ?? [0, 0];
    return Math.abs(pts.reduce((sum, [x,y], i) => {
      const [u,v] = pts[(i+1)%pts.length]!;
      return sum + (x-x0)*(v-y0) - (y-y0)*(u-x0);
    },0))/2;
  };
  const floor = ring(outline), boards = ring(tile.polygon);
  if (area(floor) <= 1 || area(boards) <= 1) return false;
  try {
    // A split wall or a different first vertex does not alter coverage.
    const difference = polygonClipping.xor([floor], [boards]);
    return difference.reduce((sum, [outer, ...holes]) =>
      sum + area(outer!) - holes.reduce((s, hole) => s + area(hole), 0), 0) <= 1;
  } catch {
    return false;
  }
}
