import type { CutlistRow, DesignState, Module, Space, SweepSolid, Wall, Workscope } from '@lamna/types';

import { drawingUnitNumbers } from './drawingRegister.js';
import { collectFloorRollouts } from './floorRollouts.js';

export function resolveActiveWorkscope(state: DesignState): Workscope | undefined {
  const id = state.activeWorkscopeId;
  if (!id) return undefined;
  return state.workscopes?.find((w) => w.id === id);
}

export function workscopeIsAll(scope?: Workscope | null): boolean {
  if (!scope || scope.all === true) return true;
  return !scope.roomIds?.length && !scope.floorIds?.length;
}

export function collectRooms(state: DesignState): Space[] {
  const out = [...(state.rooms ?? []), ...collectFloorRollouts(state).flatMap(roll => roll.rooms)];
  const seen = new Set<string>();
  return out.filter((r) => {
    if (seen.has(r.id)) return false;
    seen.add(r.id);
    return true;
  });
}

/** Resolve option ownership for drawings, renders and legacy saved snapshots. */
export function productionSelection(modules: ReadonlyArray<{ id?: string; excludedFromProduction?: boolean }>) {
  const excluded = new Set(modules.filter(m => m.excludedFromProduction && m.id).map(m => m.id));
  const includes = (id?: string) => !excluded.has(id);
  return { excludesAny: excluded.size > 0, includes,
    includesWorktop: (top: { sourceModuleIds?: string[] }) =>
      !top.sourceModuleIds?.length || top.sourceModuleIds.some(includes) };
}

/** Project a saved room into an order without removing alternatives from the editable design. */
export function productionRoom(room: Space): Space {
  const selection = productionSelection(room.modules);
  if (!selection.excludesAny) return room;
  const included = (item: { moduleId: string }) => selection.includes(item.moduleId);
  return { ...room, drawingUnitNumbers: Object.fromEntries(drawingUnitNumbers(room)),
    modules: room.modules.filter(mod => selection.includes(mod.id)),
    moduleStyles: room.moduleStyles?.filter(included), moduleFinishes: room.moduleFinishes?.filter(included),
    wardrobeInternals: room.wardrobeInternals?.filter(included),
    sweepSolids: room.sweepSolids?.filter(sweep => sweep.bindTo?.kind !== 'panel' || selection.includes(sweep.bindTo.moduleId)),
    worktops: room.worktops?.filter(selection.includesWorktop),
  };
}

/** Rooms for `workscopeId`, or the active workscope when id omitted. */
export function resolveWorkscopeRooms(state: DesignState, workscopeId?: string | null): Space[] {
  const id = workscopeId ?? state.activeWorkscopeId;
  const scope = id ? state.workscopes?.find((w) => w.id === id) : undefined;
  return roomsInWorkscope(state, scope);
}

export function roomsInWorkscope(state: DesignState, scope?: Workscope | null): Space[] {
  const all = collectRooms(state).map(productionRoom);
  if (workscopeIsAll(scope)) return all;
  const roomSet = new Set(scope!.roomIds ?? []);
  const floorSet = new Set(scope!.floorIds ?? []);
  if (floorSet.size) {
    const floors = state.buildings?.length
      ? state.buildings.flatMap(b => b.floors)
      : state.floors ?? [];
    for (const floor of floors) {
      if (!floorSet.has(floor.id)) continue;
      const rooms = floor.id === state.activeFloorId ? state.rooms : floor.rooms;
      for (const room of rooms) roomSet.add(room.id);
    }
  }
  return all.filter((r) => roomSet.has(r.id));
}

export function modulesInWorkscope(state: DesignState, scope?: Workscope | null): Module[] {
  return roomsInWorkscope(state, scope).flatMap((r) => r.modules ?? []);
}

export function sweepsInWorkscope(state: DesignState, scope?: Workscope | null): SweepSolid[] {
  return roomsInWorkscope(state, scope).flatMap((r) => r.sweepSolids ?? []);
}

export function wallsInWorkscope(state: DesignState, scope?: Workscope | null): Wall[] {
  return roomsInWorkscope(state, scope).flatMap((r) => r.walls ?? []);
}

export function filterStateByWorkscope(state: DesignState, scope?: Workscope | null): DesignState {
  if (workscopeIsAll(scope) && !collectRooms(state).some(room => room.modules.some(mod => mod.excludedFromProduction))) return state;
  const rooms = roomsInWorkscope(state, scope);
  const allowed = new Set(rooms.map(room => room.id));
  const selectRooms = (list: Space[]) => list.filter(room => allowed.has(room.id)).map(productionRoom);
  return { ...state, rooms: selectRooms(state.rooms),
    floors: state.floors?.map(floor => ({ ...floor, rooms: selectRooms(floor.rooms) })),
    buildings: state.buildings?.map(building => ({ ...building,
      floors: building.floors.map(floor => ({ ...floor, rooms: selectRooms(floor.rooms) })) })),
    activeWorkscopeId: scope?.id };
}

/** Design cutlist keeps `qty`; Plus nest / labels still read `copies`. */
export function expandCutlistQtyForFactory(rows: CutlistRow[]): CutlistRow[] {
  return rows.map((r) => {
    const qty = r.qty ?? 1;
    if (qty === 1) return r;
    return { ...r, qty: 1, copies: r.copies * qty };
  });
}
