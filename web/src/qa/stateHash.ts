import type { DesignState } from '@lamna/types';

/** Stable hash for save/load comparisons (drops volatile keys, sorts rooms/floors). */
export function stableDesignStateHash(state: DesignState): string {
  const normalized = normalizeDesignState(state);
  const json = JSON.stringify(normalized);
  let h = 5381;
  for (let i = 0; i < json.length; i++) h = (h * 33) ^ json.charCodeAt(i);
  return (h >>> 0).toString(16).padStart(8, '0');
}

function normalizeDesignState(state: DesignState): unknown {
  const rooms = [...(state.rooms ?? [])].sort((a, b) => a.id.localeCompare(b.id));
  const floors = [...(state.floors ?? [])]
    .sort((a, b) => a.id.localeCompare(b.id))
  .map((f) => ({
    ...f,
    rooms: [...f.rooms].sort((a, b) => a.id.localeCompare(b.id)),
  }));
  return {
    designName: state.designName,
    rooms,
    floors: floors.length ? floors : undefined,
    activeFloorId: state.activeFloorId,
  };
}

export function designSummaryCounts(state: DesignState): {
  floors: number;
  rooms: number;
  modules: number;
  walls: number;
  openings: number;
} {
  const allRooms = [
    ...(state.rooms ?? []),
    ...(state.floors?.flatMap((f) => f.rooms) ?? []),
  ];
  const modules = allRooms.reduce((n, r) => n + (r.modules?.length ?? 0), 0);
  const walls = allRooms.reduce((n, r) => n + (r.walls?.length ?? 0), 0);
  const openings = allRooms.reduce(
    (n, r) => n + (r.doors?.length ?? 0) + (r.windows?.length ?? 0),
    0
  );
  return {
    floors: state.floors?.length ?? 0,
    rooms: allRooms.length,
    modules,
    walls,
    openings,
  };
}
