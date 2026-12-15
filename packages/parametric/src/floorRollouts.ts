import type { Building, DesignState, Floor, Space } from '@lamna/types';

export interface FloorRollout {
  buildingCode: string;
  floorCode: string;
  floorId?: string;
  elevationMm?: number;
  floorName: string;
  exportTag: string;
  rooms: Space[];
}

/**
 * Flattens buildings → floors → rooms (or legacy `rooms` / `floors` only).
 * `exportTag` groups sheets for per-floor ZIP packaging (T-W9c).
 */
export function collectFloorRollouts(state: DesignState): FloorRollout[] {
  const buildings = state.buildings?.length ? state.buildings : null;
  if (buildings) {
    const out: FloorRollout[] = [];
    buildings.forEach((b: Building, bi) => {
      const buildingCode = `B${bi + 1}`;
      const floors = b.id === state.activeBuildingId ? state.floors ?? b.floors : b.floors;
      floors.forEach((f: Floor, fi) => {
        const floorCode = `F${fi + 1}`;
        const rooms = roomsForBuildingFloor(state, b.id, f.id, f.rooms);
        out.push({
          buildingCode,
          floorCode,
          floorId: f.id,
          elevationMm: f.elevation ?? 0,
          floorName: f.name,
          exportTag: `${buildingCode}-${floorCode}`,
          rooms,
        });
      });
    });
    return includeLegacyRooms(out, state);
  }

  const floors = state.floors?.length ? state.floors : null;
  if (floors) {
    return includeLegacyRooms(floors.map((f: Floor, fi) => ({
      buildingCode: 'B1',
      floorCode: `F${fi + 1}`,
      floorId: f.id,
      elevationMm: f.elevation ?? 0,
      floorName: f.name,
      exportTag: `B1-F${fi + 1}`,
      rooms: f.id === state.activeFloorId ? state.rooms : f.rooms,
    })), state);
  }

  return [
    {
      buildingCode: 'B1',
      floorCode: 'F1',
      floorName: 'Ground',
      exportTag: 'B1-F1',
      rooms: state.rooms,
    },
  ];
}

/** Migrated designs may retain additional ground-level rooms outside the floor snapshots. */
function includeLegacyRooms(floors: FloorRollout[], state: DesignState): FloorRollout[] {
  const present = new Set(floors.flatMap(floor => floor.rooms.map(room => room.id)));
  const extra = (state.rooms ?? []).filter(room => !present.has(room.id));
  if (!extra.length) return floors;
  const ground = floors.find(floor => !floor.elevationMm);
  if (ground) ground.rooms = [...extra, ...ground.rooms];
  else floors.unshift({ buildingCode: 'B1', floorCode: 'G', floorName: 'Ground', exportTag: 'B1-G', rooms: extra });
  return floors;
}

function roomsForBuildingFloor(
  state: DesignState,
  buildingId: string,
  floorId: string,
  floorRooms: Space[]
): Space[] {
  if (state.activeBuildingId === buildingId && state.activeFloorId === floorId) {
    return state.rooms;
  }
  return floorRooms;
}

export function labelRoomLocations(state: DesignState): Record<string, string> {
  return Object.fromEntries(collectFloorRollouts(state).flatMap(floor =>
    floor.rooms.map(room => [room.id, [floor.exportTag, floor.floorName, room.name].join(' / ').slice(0, 120)])));
}
