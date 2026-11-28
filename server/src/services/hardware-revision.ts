import { type SavedMethodSettings, drawingUnitLabel, drawingUnitNumbers, forEachHardwareRequirement } from '@lamna/parametric';
import type { HardwareSheetRef, Space } from '@lamna/types';

interface Pick {
  room: string;
  unit: string;
  sku: string;
  role: string;
  qty: number;
  sheets: HardwareSheetRef[];
}

function requirements(rooms: Space[], settings?: SavedMethodSettings) {
  const result = new Map<string, Pick>();
  for (const room of rooms) {
    const units = drawingUnitNumbers(room);
    forEachHardwareRequirement([room], (sku, role, qty, roomName, moduleId, roomId, sheets = []) => {
      const key = JSON.stringify([roomId, moduleId, sku, role]);
      const pick = result.get(key) ?? { room: roomName, unit: drawingUnitLabel(units.get(moduleId)!), sku, role, qty: 0, sheets: [] };
      pick.qty += qty;
      for (const sheet of sheets) {
        if (!pick.sheets.some(doc => doc.url === sheet.url && doc.fileName === sheet.fileName)) pick.sheets.push(sheet);
      }
      result.set(key, pick);
    }, settings);
  }
  return result;
}

export function compareHardwareRevisions(issuedRooms: Space[], liveRooms: Space[], issuedSettings?: SavedMethodSettings, liveSettings?: SavedMethodSettings) {
  const before = requirements(issuedRooms, issuedSettings);
  const after = requirements(liveRooms, liveSettings);
  const changes: Array<{ key: string; issued?: Pick; live?: Pick }> = [];
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const issued = before.get(key);
    const live = after.get(key);
    if (issued && live && issued.qty === live.qty && issued.unit === live.unit && issued.room === live.room &&
        issued.sheets.length === live.sheets.length && issued.sheets.every(s =>
          live.sheets.some(doc => s.url === doc.url && s.fileName === doc.fileName))) continue;
    changes.push({ key, issued, live });
  }
  return changes;
}
