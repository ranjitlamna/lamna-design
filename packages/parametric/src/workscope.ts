import type { CutlistRow, DesignState, Module, Space, SweepSolid, Wall, Workscope } from '@lamna/types';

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
  const out: Space[] = [...(state.rooms ?? [])];
  for (const f of state.floors ?? []) out.push(...(f.rooms ?? []));
  const seen = new Set<string>();
  return out.filter((r) => {
    if (seen.has(r.id)) return false;
    seen.add(r.id);
    return true;
  });
}

/** Rooms for `workscopeId`, or the active workscope when id omitted. */
export function resolveWorkscopeRooms(state: DesignState, workscopeId?: string | null): Space[] {
  const id = workscopeId ?? state.activeWorkscopeId;
  const scope = id ? state.workscopes?.find((w) => w.id === id) : undefined;
  return roomsInWorkscope(state, scope);
}

export function roomsInWorkscope(state: DesignState, scope?: Workscope | null): Space[] {
  const all = collectRooms(state);
  if (workscopeIsAll(scope)) return all;
  const roomSet = new Set(scope!.roomIds ?? []);
  const floorSet = new Set(scope!.floorIds ?? []);
  if (floorSet.size) {
    for (const f of state.floors ?? []) {
      if (floorSet.has(f.id)) for (const r of f.rooms ?? []) roomSet.add(r.id);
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
  if (workscopeIsAll(scope)) return state;
  const rooms = roomsInWorkscope(state, scope);
  return { ...state, rooms, floors: undefined, activeWorkscopeId: scope?.id };
}

/** Design cutlist keeps `qty`; Plus nest / labels still read `copies`. */
export function expandCutlistQtyForFactory(rows: CutlistRow[]): CutlistRow[] {
  return rows.map((r) => {
    const qty = r.qty ?? 1;
    if (qty === 1) return r;
    return { ...r, copies: r.copies * qty };
  });
}
