/**
 * Compose the LamnaPlus `Space.name` for a (floor, room) pair.
 *
 * LamnaPlus has no native floor concept; we encode the floor in the space name
 * using the convention agreed with the customer:
 *
 *   "<Ordinal> Floor <RoomName>"  (e.g. "2nd Floor Master Bedroom")
 *
 * Where the ordinal is derived from the floor's index when sorted by elevation
 * ascending: index 0 → "Ground", index 1 → "1st", index 2 → "2nd", etc. If the
 * design has only one (implicit) floor, no prefix is added — LP sees just the
 * room name.
 */

import type { DesignState, Floor } from '@lamna/types';

export function ordinal(n: number): string {
  if (n === 0) return 'Ground';
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

export function floorOrdinalLabel(index: number): string {
  if (index === 0) return 'Ground';
  return ordinal(index);
}

export interface FloorContext {
  floorId: string;
  /** Display label e.g. "Ground", "1st", "2nd". */
  ordinalLabel: string;
}

/**
 * Returns a stable map keyed by floorId with the ordinal label that should be
 * used when composing space names. For single-floor designs (no `floors[]`),
 * an empty map is returned and {@link composeSpaceName} omits the prefix.
 */
export function buildFloorContextMap(state: DesignState): Map<string, FloorContext> {
  const map = new Map<string, FloorContext>();
  if (!state.floors || state.floors.length === 0) return map;
  const sorted: Floor[] = [...state.floors].sort((a, b) => a.elevation - b.elevation);
  sorted.forEach((f, idx) => {
    map.set(f.id, { floorId: f.id, ordinalLabel: floorOrdinalLabel(idx) });
  });
  return map;
}

export function composeSpaceName(
  roomName: string,
  floorContext: FloorContext | undefined
): string {
  if (!floorContext) return roomName;
  if (floorContext.ordinalLabel === 'Ground') {
    return `Ground Floor ${roomName}`;
  }
  return `${floorContext.ordinalLabel} Floor ${roomName}`;
}
