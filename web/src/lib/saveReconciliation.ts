import type { DesignState } from '@lamna/types';

/** Compare physical floor contents with a consistent viewport floor. */
export function projectSavedFloors(state: DesignState, floorId = state.activeFloorId): DesignState {
  const active = state.floors?.find(floor => floor.id === state.activeFloorId);
  if (!active) return state;
  const floors = state.floors!.map(floor => floor === active ? { ...floor, rooms: state.rooms } : floor);
  const display = floors.find(floor => floor.id === floorId) ?? active;
  return { ...state, floors, activeFloorId: display.id, rooms: display.id === active.id ? state.rooms : display.rooms };
}

/** True only when applying the proposed document preserves every edit since the base. */
export function includesSavedChanges(base: unknown, saved: unknown, proposed: unknown): boolean {
  if (base === saved || saved === proposed) return true;
  if (JSON.stringify(base) === JSON.stringify(saved) || JSON.stringify(saved) === JSON.stringify(proposed)) return true;
  if (!base || !saved || !proposed || typeof base !== 'object' || typeof saved !== 'object' || typeof proposed !== 'object') return false;
  if ([base, saved, proposed].some(Array.isArray)) {
    if (!Array.isArray(base) || !Array.isArray(saved) || !Array.isArray(proposed)) return false;
    // A concurrent reorder or removal must already be represented in the submitted
    // sequence. Comparing array positions alone could transfer an edit to another unit.
    const ids = (rows: unknown[]) => rows.map(row =>
      row && typeof row === 'object' && 'id' in row && typeof row.id === 'string' ? row.id : undefined);
    const actualIds = ids(saved);
    if (actualIds.some(id => id === undefined) || new Set(actualIds).size !== actualIds.length ||
        JSON.stringify(actualIds) !== JSON.stringify(ids(proposed))) return false;
    const originalIds = ids(base);
    if (originalIds.some(id => id === undefined) || new Set(originalIds).size !== originalIds.length) return false;
    const original = new Map(originalIds.map((id, i) => [id, base[i]]));
    return saved.every((row, i) => includesSavedChanges(original.get(actualIds[i]), row, proposed[i]));
  }
  const before = base as Record<string, unknown>, after = saved as Record<string, unknown>, next = proposed as Record<string, unknown>;
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].every(key => includesSavedChanges(before[key], after[key], next[key]));
}
