import type { DesignState, Sheet, Space } from '@lamna/types';
import { collectFloorRollouts } from './floorRollouts.js';
import { recordOpeningTypeNumbers } from './openingTypes.js';

type CabinetRoom = Pick<Space, 'modules' | 'drawingUnitNumbers'>;

/** Published numbers remain reserved even if a cabinet is temporarily absent. */
export function drawingUnitNumbers(room: CabinetRoom): Map<string, number> {
  const numbers = new Map(Object.entries(room.drawingUnitNumbers ?? {}));
  let last = 0;
  for (const number of numbers.values()) last = Math.max(last, number);
  for (const module of room.modules) {
    if (!numbers.has(module.id)) numbers.set(module.id, ++last);
  }
  return numbers;
}

/** Model identity survives a rename and a change in sheet order. */
export function drawingSourceKey(sheet: Sheet, scopeId?: string): string | undefined {
  if (sheet.drawingSourceKey) return sheet.drawingSourceKey;
  const floor = sheet.exportTag;
  if (!floor) return undefined;
  if (sheet.sheetKind === 'exceptions') return JSON.stringify([floor, 'exceptions', scopeId ?? '']);
  if (sheet.viewports.length !== 1) return undefined;
  const v = sheet.viewports[0]!;
  if (v.kind === 'schedule') return JSON.stringify([floor, v.kind, scopeId ?? '', v.scheduleKind, v.scheduleRowOffset ?? 0]);
  if (!v.sourceId || !['plan', 'elevation', 'section', 'assembly'].includes(v.kind)) return undefined;
  return JSON.stringify([floor, v.kind, v.sourceId, v.lightingPlan ? 'lighting' : v.wallId ?? v.sectionPlaneId ?? v.moduleId ?? '']);
}

/** Preserve historical marks when editing, restoring or receiving an older client's snapshot. */
export function recordLightReferences(state: DesignState, previous?: DesignState): DesignState {
  return recordPlacedReferences(state, previous, 'lights');
}

export function recordApplianceReferences(state: DesignState, previous?: DesignState): DesignState {
  return recordPlacedReferences(state, previous, 'decor');
}

function recordPlacedReferences(state: DesignState, previous: DesignState | undefined, kind: 'lights' | 'decor'): DesignState {
  const field = kind === 'lights' ? 'drawingLightNumbers' : 'drawingApplianceNumbers';
  const numbers = new Map<string, number>();
  const used = new Set<number>();
  let highest = 0;
  function reserve(key: string, proposed?: number) {
    if (numbers.has(key)) return;
    const number = proposed && !used.has(proposed) ? proposed : highest + 1;
    numbers.set(key, number);
    used.add(number);
    highest = Math.max(highest, number);
  }
  const keyOf = (roomId: string, instanceId: string) => JSON.stringify([roomId, instanceId]);
  // The saved head owns every mark it has issued. A concurrent addition may
  // propose the same next number and must receive a fresh one instead.
  for (const source of [previous, state]) {
    if (!source) continue;
    for (const [key, number] of Object.entries(source[field] ?? {})) reserve(key, number);
    const instances = collectFloorRollouts(source).flatMap(floor => floor.rooms.flatMap(room =>
      (room[kind] ?? []).map(item => ({ key: keyOf(room.id, item.id), item }))));
    for (const { key, item } of instances) if (item.drawingNumber) reserve(key, item.drawingNumber);
    for (const { key } of instances) reserve(key);
  }
  if (!numbers.size) return state;
  let changed = numbers.size !== Object.keys(state[field] ?? {}).length ||
    [...numbers].some(([key, value]) => state[field]?.[key] !== value);
  function apply(room: Space) {
    if (!room[kind]?.some(item => {
      const number = numbers.get(keyOf(room.id, item.id));
      return number !== undefined && item.drawingNumber !== number;
    })) return room;
    changed = true;
    return { ...room, [kind]: room[kind].map(item => {
      const number = numbers.get(keyOf(room.id, item.id));
      return number && number !== item.drawingNumber ? { ...item, drawingNumber: number } : item;
    }) };
  }
  const rooms = state.rooms.map(apply);
  const floors = state.floors?.map(f => ({ ...f, rooms: f.rooms.map(apply) }));
  const buildings = state.buildings?.map(b => ({ ...b, floors: b.floors.map(f => ({ ...f, rooms: f.rooms.map(apply) })) }));
  return changed ? { ...state, rooms, floors, buildings, [field]: Object.fromEntries(numbers) } : state;
}

const issuedSheet = /^B\d+-(?:F\d+|G)-A(\d+)$/;

/** Keep removed openings reserved, with separate series for doors and windows in each room. */
export function recordRoomOpeningNumbers(room: Space, prior?: Space): Space {
  let result = room;
  for (const kind of ['doors', 'windows'] as const) {
    const field = kind === 'doors' ? 'drawingDoorNumbers' : 'drawingWindowNumbers';
    const numbers = new Map<string, number>();
    const used = new Set<number>();
    let highest = 0;
    const reserve = (id: string, proposed?: number) => {
      if (numbers.has(id)) return;
      const number = proposed && !used.has(proposed) ? proposed : highest + 1;
      numbers.set(id, number);
      used.add(number);
      highest = Math.max(highest, number);
    };
    for (const source of [prior, room]) {
      if (!source) continue;
      for (const [id, number] of Object.entries(source[field] ?? {})) reserve(id, number);
      for (const opening of source[kind] ?? []) reserve(opening.id);
    }
    if ([...numbers].some(([id, number]) => room[field]?.[id] !== number)) {
      result = { ...result, [field]: Object.fromEntries(numbers) };
    }
  }
  return result;
}

/** Reconcile generated sheets, including sets saved before the register existed. */
export function recordDrawingReferences(state: DesignState, sheets = state.sheets, previous?: DesignState): DesignState {
  state = recordOpeningTypeNumbers(state, previous);
  state = recordLightReferences(state, previous);
  state = recordApplianceReferences(state, previous);
  const sheetNumbers = new Map(Object.entries(state.drawingSheetNumbers ?? {}));
  const unitsByRoom = new Map<string, Map<string, number>>();
  const priorUnits = new Map<string, NonNullable<Space['drawingUnitNumbers']>>();
  const priorRooms = new Map<string, Space>();
  let changed = false;
  for (const [key, number] of Object.entries(previous?.drawingSheetNumbers ?? {})) {
    if (sheetNumbers.get(key) !== number) { sheetNumbers.set(key, number); changed = true; }
  }
  if (previous) {
    for (const floor of collectFloorRollouts(previous)) {
      for (const room of floor.rooms) {
        priorRooms.set(room.id, room);
        if (room.drawingUnitNumbers) priorUnits.set(room.id, room.drawingUnitNumbers);
      }
    }
  }
  for (const sheet of sheets ?? []) {
    const sheetNumber = sheet.titleBlock?.sheetNumber;
    if (!sheetNumber || !issuedSheet.test(sheetNumber)) continue;
    const key = drawingSourceKey(sheet, state.activeWorkscopeId);
    if (key && !sheetNumbers.has(key)) { sheetNumbers.set(key, sheetNumber); changed = true; }
    const vp = sheet.viewports[0];
    if (vp?.kind !== 'assembly' || !vp.sourceId || !vp.moduleId) continue;
    const number = vp.drawingUnitNumber ?? Number(/ - Unit (\d+)$/.exec(sheet.name)?.[1]);
    if (!Number.isSafeInteger(number) || number <= 0) continue;
    const numbers = unitsByRoom.get(vp.sourceId) ?? new Map<string, number>();
    if (!numbers.has(vp.moduleId)) numbers.set(vp.moduleId, number);
    unitsByRoom.set(vp.sourceId, numbers);
  }
  function apply(room: Space): Space {
    const registered = recordRoomOpeningNumbers(room, priorRooms.get(room.id));
    if (registered !== room) { changed = true; room = registered; }
    const issued = unitsByRoom.get(room.id);
    const prior = priorUnits.get(room.id);
    if (!issued && !prior) return room;
    const numbers = { ...Object.fromEntries(issued ?? []), ...room.drawingUnitNumbers, ...prior };
    const additions = Object.entries(numbers).filter(([id, number]) => room.drawingUnitNumbers?.[id] !== number);
    if (!additions.length) return room;
    changed = true;
    return { ...room, drawingUnitNumbers: numbers };
  }
  const rooms = state.rooms.map(apply);
  const floors = state.floors?.map(f => ({ ...f, rooms: f.rooms.map(apply) }));
  const buildings = state.buildings?.map(b => ({ ...b, floors: b.floors.map(f => ({ ...f, rooms: f.rooms.map(apply) })) }));
  return changed ? { ...state, rooms, floors, buildings, drawingSheetNumbers: Object.fromEntries(sheetNumbers) } : state;
}

export function numberDrawingSheets(sheets: Sheet[], state: DesignState): void {
  const previous = new Map(Object.entries(state.drawingSheetNumbers ?? {}));
  if (new Set(previous.values()).size !== previous.size) throw new Error('Two drawing sources share an issued sheet number. Review the saved sheet register before reissuing.');
  let last = 0;
  for (const value of previous.values()) last = Math.max(last, Number(issuedSheet.exec(value)?.[1] ?? 0));
  const activeKeys = new Set<string>();
  const usedUnits = new Set<string>();
  for (const sheet of sheets) {
    const key = drawingSourceKey(sheet, state.activeWorkscopeId);
    if (!key || !sheet.titleBlock) continue;
    if (activeKeys.has(key)) throw new Error(`Two sheets refer to the same drawing source: ${sheet.name}.`);
    activeKeys.add(key);
    const v = sheet.viewports[0];
    if (v?.kind === 'assembly' && v.drawingUnitNumber != null) {
      const unitKey = JSON.stringify([v.sourceId, v.drawingUnitNumber]);
      if (usedUnits.has(unitKey)) throw new Error(`Two cabinets share an issued mark on ${sheet.name}. Review the saved assembly sheets.`);
      usedUnits.add(unitKey);
    }
    sheet.drawingSourceKey = key;
    const number = previous.get(key) ?? `${sheet.exportTag}-A${String(++last).padStart(3, '0')}`;
    sheet.titleBlock.sheetNumber = number;
  }
}
