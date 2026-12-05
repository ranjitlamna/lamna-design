import { hardwareDrillDecision } from './parityPilot.js';
import type { Door, HardwareSheetRef, LightFixture, Module, ProjectSheet, Space, WindowOpening } from '@lamna/types';
import { doorTypeKey, recordOpeningTypeNumbers, windowTypeKey } from './openingTypes.js';
import { drawingUnitNumbers } from './drawingRegister.js';
import { drawingSetoutDatum, lightSetout } from './lightingSetout.js';
import { LIGHTING_CATALOG } from './lightingCatalog.js';
import { placedFurnitureModel, furnitureInstallationNote } from './furniture.js';
import { drawingWallIndices, wallOpeningLevels, setoutMm, wallSetout, wallLetter } from './openingSetout.js';
import { polygonArea } from './draftOps.js';
import { openingFrameDimensions, windowLevelsAndProjection } from './wallSolids.js';
import { applySavedConstructionMethods, type SavedMethodSettings } from './constructionMethods.js';
import { generateCutlistForRooms } from './engine.js';
import { panelsOf } from './panelsOf.js';
import { slidingWardrobeLayout } from './carcassConstruction.js';
import { accessoryHardwareSku, slidingKitSku } from './issueEnvelope.js';
import {
  FALLBACK_BOARD_SIZE,
  estimateSheetCount,
  issuedStockName,
  namedBoardCore,
  applySheetSchedule,
  sheetScheduleKey,
  type BoardCatalogEntry,
} from './boardStock.js';

/**
 * Pure data extractors for door, window, light, module, hardware, and appliance schedules.
 * Typed builders (`buildDoorSchedule`, …) return structured rows for UI deep-links;
 * `ScheduleRow` remains the flat cell grid used by PDF/CSV.
 */

export interface ScheduleRow {
  tag: string;
  cells: Array<{ key: string; value: string | number }>;
}

// --- Typed schedule rows (BI-Doc1) ----------------------------------------

export interface DoorScheduleTypedRow {
  tag: string;
  qty: number;
  roomNames: string;
  widthMm: number;
  heightMm: number;
  thicknessMm: number;
  swing: string;
  frameThicknessMm: number;
  headerMm: number;
  jambDepthMm: number | null;
  sourceDoorId: string;
  sourceRoomId: string;
}

export interface WindowScheduleTypedRow {
  tag: string;
  qty: number;
  roomNames: string;
  widthMm: number;
  heightMm: number;
  sillMm: number;
  headerMm: number;
  frameMm: number;
  jambDepthMm: number | null;
  sillProjectionMm: number;
  sourceWindowId: string;
  sourceRoomId: string;
}

export interface HardwareScheduleTypedRow {
  tag: string;
  sku: string;
  role: string;
  qty: number;
  roomNames: string;
  sourceModuleIds: string[];
  assembly?: string;
  orderedUnits?: number;
  sheetBinding?: string;
  /** Room containing the first module contributing this SKU (for selection). */
  sourceRoomId: string;
}

export interface ApplianceScheduleTypedRow {
  tag: string;
  section: 'Furniture' | 'Appliance';
  finishReference: string;
  finishColour: string;
  upholstery?: string;
  modelSize: string;
  supplierSku: string;
  nominalSize: string;
  sizeCheck: string;
  description: string;
  datumName: string;
  dx: number;
  dy: number;
  zMm: number;
  cutoutNote: string;
  catalogItemId: string;
  roomId: string;
  roomName: string;
  xMm: number;
  yMm: number;
  orientationDeg: number;
  decorId: string;
}

function pad(n: number): string {
  return n.toString().padStart(2, '0');
}

function scheduleTypeNumbers(rooms: Space[], keys: Iterable<string>, prefix: 'D' | 'W') {
  const numbers = new Map<string, number>();
  let last = 0;
  for (const room of rooms) for (const [key, n] of Object.entries(room.openingTypeNumbers ?? {})) {
    if (key.startsWith(prefix + '|')) {
      numbers.set(key, n);
      last = Math.max(last, n);
    }
  }
  for (const key of keys) if (!numbers.has(key)) numbers.set(key, ++last);
  return numbers;
}

export function buildDoorSchedule(rooms: Space[]): DoorScheduleTypedRow[] {
  const groups = new Map<
    string,
    {
      d: Door;
      trim: ReturnType<typeof openingFrameDimensions>;
      rooms: string[];
      qty: number;
      doorIds: string[];
      roomIds: string[];
    }
  >();
  for (const r of rooms) {
    const hosts = new Map(r.walls.map(wall => [wall.id, wall]));
    for (const d of r.doors ?? []) {
      if (d.hidden) continue;
      const trim = openingFrameDimensions(d, hosts.get(d.wallId), false);
      const key = doorTypeKey(d, hosts.get(d.wallId));
      const entry = groups.get(key);
      if (entry) {
        entry.qty += 1;
        entry.doorIds.push(d.id);
        entry.roomIds.push(r.id);
        if (!entry.rooms.includes(r.name)) entry.rooms.push(r.name);
      } else {
        groups.set(key, {
          d,
          trim,
          rooms: [r.name],
          qty: 1,
          doorIds: [d.id],
          roomIds: [r.id],
        });
      }
    }
  }
  const numbers = scheduleTypeNumbers(rooms, groups.keys(), 'D');
  return [...groups].map(([key, g]) => {
    return {
      tag: `D-${pad(numbers.get(key)!)}`,
      qty: g.qty,
      roomNames: g.rooms.join(', '),
      widthMm: g.d.width,
      heightMm: g.d.height,
      thicknessMm: g.d.thickness ?? 40,
      swing: g.d.swingDirection ?? 'in',
      frameThicknessMm: g.trim.frame,
      headerMm: g.trim.header,
      jambDepthMm: g.trim.depth,
      sourceDoorId: g.doorIds[0]!,
      sourceRoomId: g.roomIds[0]!,
    };
  });
}

export function buildWindowSchedule(rooms: Space[]): WindowScheduleTypedRow[] {
  const groups = new Map<
    string,
    {
      w: WindowOpening;
      trim: ReturnType<typeof openingFrameDimensions>;
      levels: ReturnType<typeof windowLevelsAndProjection>;
      rooms: string[];
      qty: number;
      winIds: string[];
      roomIds: string[];
    }
  >();
  for (const r of rooms) {
    const hosts = new Map(r.walls.map(wall => [wall.id, wall]));
    for (const w of r.windows ?? []) {
      if (w.hidden) continue;
      const trim = openingFrameDimensions(w, hosts.get(w.wallId), true);
      const levels = windowLevelsAndProjection(w);
      const key = windowTypeKey(w, hosts.get(w.wallId));
      const entry = groups.get(key);
      if (entry) {
        entry.qty += 1;
        entry.winIds.push(w.id);
        entry.roomIds.push(r.id);
        if (!entry.rooms.includes(r.name)) entry.rooms.push(r.name);
      } else {
        groups.set(key, {
          w,
          trim,
          levels,
          rooms: [r.name],
          qty: 1,
          winIds: [w.id],
          roomIds: [r.id],
        });
      }
    }
  }
  const numbers = scheduleTypeNumbers(rooms, groups.keys(), 'W');
  return [...groups].map(([key, g]) => {
    return {
      tag: `W-${pad(numbers.get(key)!)}`,
      qty: g.qty,
      roomNames: g.rooms.join(', '),
      widthMm: g.w.width,
      heightMm: g.w.height,
      sillMm: g.levels.sill,
      headerMm: g.trim.header,
      frameMm: g.trim.frame,
      jambDepthMm: g.trim.depth,
      sillProjectionMm: g.levels.projection,
      sourceWindowId: g.winIds[0]!,
      sourceRoomId: g.roomIds[0]!,
    };
  });
}

export function roomFittingHardware(r: Space) {
  const lines: Array<{ sku: string; role: string; qty: number; moduleId: string }> = [];
  function add(sku: string, role: string, qty: number, moduleId: string) {
    lines.push({ sku, role, qty, moduleId });
  }
  const orderedUnits = new Map((r.modules ?? []).map(m => [m.id, m.orderQuantity ?? 1]));
  for (const st of r.moduleStyles ?? []) {
    const qty = orderedUnits.get(st.moduleId);
    if (qty === undefined) continue;
    if (st.handleSku) add(st.handleSku, 'handle-style', qty, st.moduleId);
    const byS = st.handleSkuBySide;
    if (byS) {
      for (const side of ['top', 'bottom', 'left', 'right'] as const) {
        const sku = byS[side];
        if (sku) add(sku, `handle-${side}`, qty, st.moduleId);
      }
    }
    for (const leaf of st.leaves ?? []) {
      if (leaf.shutterSystemSku) {
        add(leaf.shutterSystemSku, 'shutter-system', qty, st.moduleId);
      }
    }
  }
  for (const wi of r.wardrobeInternals ?? []) {
    const qty = orderedUnits.get(wi.moduleId);
    if (qty === undefined) continue;
    if (wi.hardwareSku) add(wi.hardwareSku, 'wardrobe-insert', qty, wi.moduleId);
    if (wi.kind === 'led-strip' && wi.ledDriverSku) {
      add(wi.ledDriverSku, 'LED-driver', qty, wi.moduleId);
    }
  }
  return lines;
}

export function forEachHardwareRequirement(
  rooms: Space[],
  bump: (sku: string, role: string, qty: number, roomName: string, moduleId: string, roomId: string, sheets?: HardwareSheetRef[]) => void,
  settings?: SavedMethodSettings,
): void {
  for (const r of rooms) {
    const explicit = new Map<string, Set<string>>();
    const record: typeof bump = (sku, role, qty, roomName, moduleId, roomId, sheets) => {
      const skus = explicit.get(moduleId) ?? new Set<string>();
      skus.add(sku.toLowerCase());
      explicit.set(moduleId, skus);
      bump(sku, role, qty, roomName, moduleId, roomId, sheets);
    };
    for (const m of r.modules ?? []) {
      const slide = slidingWardrobeLayout(m, r.moduleStyles?.find(s => s.moduleId === m.id)?.revealMm);
      const kit = slidingKitSku(m);
      if (slide) {
        const kitSheets = (m.catalogAccessoryRefs ?? []).filter(ref =>
          kit && accessoryHardwareSku(ref)?.toLowerCase() === kit.toLowerCase()).flatMap(ref => ref.hardwareVariant?.sheets ?? []);
        record(kit || 'Sliding system (select supplier SKU)',
          slide.trackCount + '-track set for ' + slide.doorCount + ' doors', m.orderQuantity ?? 1, r.name, m.id, r.id, kitSheets);
      }
      for (const ref of m.catalogAccessoryRefs ?? []) {
        if (kit && accessoryHardwareSku(ref)?.toLowerCase() === kit.toLowerCase()) continue;
        record(accessoryHardwareSku(ref) ?? ref.catalogItemId, ref.role ?? 'accessory', (ref.qty ?? 1) * (m.orderQuantity ?? 1), r.name, m.id, r.id, ref.hardwareVariant?.sheets);
      }
    }
    for (const line of roomFittingHardware(r)) {
      record(line.sku, line.role, line.qty, r.name, line.moduleId, r.id);
    }
    if (settings?.productionMethods?.methods.length) {
      const parts = generateCutlistForRooms([r], undefined, true);
      const { hardwarePickList } = applySavedConstructionMethods(parts, [r], settings);
      for (const pick of hardwarePickList) {
        if (!pick.moduleId || explicit.get(pick.moduleId)?.has(pick.sku.toLowerCase())) continue;
        bump(pick.sku, pick.category ?? pick.partType ?? 'construction method', pick.qty, r.name, pick.moduleId, r.id);
      }
    }
  }
}

export function buildHardwareSchedule(rooms: Space[], settings?: SavedMethodSettings, grouping: 'order' | 'assembly' = 'order'): HardwareScheduleTypedRow[] {
  const assemblies = new Map((grouping === 'assembly' ? rooms : []).map(room => {
    const numbers = drawingUnitNumbers(room);
    return [room.id, new Map(room.modules.map(mod => [mod.id, {
      assembly: drawingUnitLabel(numbers.get(mod.id)!), orderedUnits: mod.orderQuantity ?? 1,
    }]))];
  }));
  const evidence = new Map<string, Set<string>>();
  for (const room of rooms) for (const mod of room.modules) for (const ref of mod.catalogAccessoryRefs ?? []) {
    const decision = hardwareDrillDecision(ref);
    if (!decision) continue;
    const key = JSON.stringify([accessoryHardwareSku(ref) ?? ref.catalogItemId, ref.role ?? 'accessory',
      ...(grouping === 'assembly' ? [room.id, mod.id] : [])]);
    const sources = evidence.get(key) ?? new Set<string>();
    const variant = ref.hardwareVariant;
    sources.add(decision.status === 'qualified' && variant
      ? [variant.revision, variant.targetPart, variant.face, variant.handedness, variant.datum].join(' / ')
      : 'Hold drilling: manufacturer sheet required');
    evidence.set(key, sources);
  }
  const acc = new Map<
    string,
    {
      sku: string;
      role: string;
      qty: number;
      rooms: Set<string>;
      moduleIds: string[];
      sourceRoomId: string;
    }
  >();
  const bump = (
    sku: string,
    role: string,
    qty: number,
    roomName: string,
    moduleId: string,
    roomId: string
  ) => {
    const key = grouping === 'assembly' ? JSON.stringify([sku, role, roomId, moduleId]) : JSON.stringify([sku, role]);
    const cur = acc.get(key);
    if (cur) {
      cur.qty += qty;
      cur.rooms.add(roomName);
      if (!cur.moduleIds.includes(moduleId)) cur.moduleIds.push(moduleId);
    } else {
      acc.set(key, {
        sku,
        role,
        qty,
        rooms: new Set([roomName]),
        moduleIds: [moduleId],
        sourceRoomId: roomId,
      });
    }
  };

  forEachHardwareRequirement(rooms, bump, settings);

  let i = 0;
  return [...acc.entries()].map(([key, v]) => {
    i++;
    return {
      tag: `H-${pad(i)}`,
      sku: v.sku,
      role: v.role,
      qty: v.qty,
      roomNames: [...v.rooms].join(', '),
      ...assemblies.get(v.sourceRoomId)?.get(v.moduleIds[0]!),
      sheetBinding: [...(evidence.get(key) ?? [])].join('; '),
      sourceModuleIds: v.moduleIds,
      sourceRoomId: v.sourceRoomId,
    };
  });
}

export function furnishingMark(prefix: 'FF' | 'AP' | undefined, number: number) {
  return `${prefix ?? 'AP'}-${pad(number)}`;
}

export function buildApplianceSchedule(rooms: Space[], allRooms = rooms): ApplianceScheduleTypedRow[] {
  const rows: ApplianceScheduleTypedRow[] = [];
  let n = 0;
  const selected = new Set(rooms.map(room => room.id));
  for (const r of allRooms) {
    const { datum, datumName } = drawingSetoutDatum(r);
    for (const d of r.decor ?? []) {
      n++;
      if (!selected.has(r.id)) continue;
      const entry = placedFurnitureModel(d);
      const nominal = entry && [entry.defaultWidth, entry.defaultDepth, entry.defaultHeight];
      const factors = [d.sizeFactors?.width, d.sizeFactors?.depth, d.sizeFactors?.height];
      const specified = nominal?.map((mm, i) => setoutMm(mm * d.scale * (factors[i] ?? 1)));
      rows.push({
        tag: furnishingMark(d.drawingPrefix, d.drawingNumber ?? n),
        section: d.drawingPrefix === 'FF' || (entry?.decorKind && entry.decorKind !== 'appliance') ? 'Furniture' : 'Appliance',
        description: entry?.name ?? d.catalogItemId,
        finishReference: [d.supplierVariant, d.finishReference?.trim()].filter(Boolean).join(' / '),
        upholstery: !d.catalogModel?.modelUrl && entry?.decorKind === 'sofa' ? d.upholstery ?? 'woven' : undefined,
        finishColour: d.catalogModel?.modelUrl ? '' : d.tint ?? '',
        modelSize: specified?.join(' x ') ?? '',
        supplierSku: d.catalogModel?.skuCode ?? '',
        nominalSize: nominal?.map(setoutMm).join(' x ') ?? '',
        sizeCheck: nominal?.some((mm, i) => setoutMm(mm) !== specified?.[i]) ? 'Confirm custom size before ordering' : '',
        datumName,
        dx: setoutMm(d.position.x - datum.x),
        dy: setoutMm(d.position.y - datum.y),
        zMm: setoutMm(d.z ?? 0),
        cutoutNote: furnitureInstallationNote(d),
        catalogItemId: d.catalogItemId,
        roomId: r.id,
        roomName: r.name,
        xMm: d.position.x,
        yMm: d.position.y,
        orientationDeg: d.orientation ?? 0,
        decorId: d.id,
      });
    }
  }
  return rows;
}

// --- Legacy flat rows (PDF / previews) ------------------------------------

export function doorSchedule(rooms: Space[]): ScheduleRow[] {
  return buildDoorSchedule(rooms).map(doorTypedToScheduleRow);
}

export function windowSchedule(rooms: Space[]): ScheduleRow[] {
  return buildWindowSchedule(rooms).map(windowTypedToScheduleRow);
}

export function hardwareSchedule(rooms: Space[], settings?: SavedMethodSettings): ScheduleRow[] {
  return buildHardwareSchedule(rooms, settings, 'assembly').map(hardwareTypedToScheduleRow);
}

export function applianceSchedule(rooms: Space[], allRooms = rooms): ScheduleRow[] {
  return buildApplianceSchedule(rooms, allRooms).map(applianceTypedToScheduleRow);
}

function doorTypedToScheduleRow(g: DoorScheduleTypedRow): ScheduleRow {
  return {
    tag: g.tag,
    cells: [
      { key: 'Qty', value: g.qty },
      { key: 'Rooms', value: g.roomNames },
      { key: 'Width', value: g.widthMm },
      { key: 'Height', value: g.heightMm },
      { key: 'Thk', value: g.thicknessMm ?? '' },
      { key: 'Swing', value: g.swing },
      { key: 'Frame', value: g.frameThicknessMm ?? '' },
      { key: 'Header', value: g.headerMm },
      { key: 'Jamb depth', value: g.jambDepthMm === null ? '' : setoutMm(g.jambDepthMm) },
    ],
  };
}

function windowTypedToScheduleRow(g: WindowScheduleTypedRow): ScheduleRow {
  return {
    tag: g.tag,
    cells: [
      { key: 'Qty', value: g.qty },
      { key: 'Rooms', value: g.roomNames },
      { key: 'Width', value: g.widthMm },
      { key: 'Height', value: g.heightMm },
      { key: 'Sill', value: g.sillMm },
      { key: 'Header', value: g.headerMm },
      { key: 'Frame', value: g.frameMm },
      { key: 'Jamb depth', value: g.jambDepthMm === null ? '' : setoutMm(g.jambDepthMm) },
      { key: 'Sill projection', value: g.sillProjectionMm },
    ],
  };
}

function hardwareTypedToScheduleRow(g: HardwareScheduleTypedRow): ScheduleRow {
  return {
    tag: g.tag,
    cells: [
      { key: 'Qty', value: g.qty },
      { key: 'SKU', value: g.sku },
      { key: 'Role', value: g.role },
      { key: 'Rooms', value: g.roomNames },
      { key: 'Assembly', value: g.assembly ?? '' },
      { key: 'Units', value: g.orderedUnits ?? 1 },
      { key: 'Qty/unit', value: g.qty / (g.orderedUnits ?? 1) },
      { key: 'Drilling reference', value: g.sheetBinding ?? '' },
    ],
  };
}

export function furnitureOrderSchedule(rooms: Space[], allRooms = rooms): ScheduleRow[] {
  return buildApplianceSchedule(rooms, allRooms).map(g => ({
    tag: g.tag,
    cells: [
      { key: 'Room', value: g.roomName }, { key: 'Item', value: g.description },
      { key: 'Supplier SKU', value: g.supplierSku || 'Confirm SKU' },
      { key: 'Finish / variant', value: [g.finishReference, g.upholstery, g.finishColour].filter(Boolean).join(' / ') },
      { key: 'Catalogue mm', value: g.nominalSize }, { key: 'Specified mm', value: g.modelSize },
      { key: 'Order check', value: g.sizeCheck },
    ],
  }));
}

function applianceTypedToScheduleRow(g: ApplianceScheduleTypedRow): ScheduleRow {
  return {
    tag: g.tag,
    cells: [
      { key: 'Item', value: g.description },
      { key: 'Catalog', value: g.catalogItemId },
      { key: 'Room', value: g.roomName },
      { key: 'Datum', value: g.datumName },
      { key: 'X right mm', value: g.dx },
      { key: 'Y down mm', value: g.dy },
      { key: 'Base Z mm', value: g.zMm },
      { key: 'Rot°', value: g.orientationDeg },
      { key: 'Installation', value: g.cutoutNote },
      { key: 'Finish reference', value: g.finishReference },
      { key: 'Upholstery', value: g.upholstery ?? '' },
      { key: 'Finish colour', value: g.finishColour },
      { key: 'W x D x H mm', value: g.modelSize },
      { key: 'Supplier SKU', value: g.supplierSku },
      { key: 'Catalogue size mm', value: g.nominalSize },
      { key: 'Order check', value: g.sizeCheck },
    ],
  };
}

export function lightSchedule(rooms: Space[], allRooms = rooms): ScheduleRow[] {
  const rows: ScheduleRow[] = [];
  for (const r of rooms) {
    const { datumName, fixtures } = lightSetout(r, allRooms);
    for (const { fixture: l, tag, dx, dy } of fixtures) {
      rows.push({
        tag,
        cells: [
          { key: 'Room', value: r.name },
          { key: 'Fixture', value: LIGHTING_CATALOG.find(row => row.style && row.style === l.style)?.label ?? l.kind },
          { key: 'Datum', value: datumName },
          { key: 'X mm', value: setoutMm(dx) }, { key: 'Y mm', value: setoutMm(dy) },
          { key: 'Z mm', value: setoutMm(l.z) },
          { key: 'Length mm', value: l.length ?? '' },
          { key: 'Rotation °', value: l.rotationDeg ?? '' },
          { key: 'Lumens', value: l.lumens ?? '' },
          { key: 'Kelvin', value: l.kelvin ?? '' },
          { key: 'Beam°', value: l.beamDeg ?? '' },
          { key: 'IES', value: l.iesUrl ? 'custom' : (l.iesPreset ?? '') },
        ],
      });
    }
  }
  return rows;
}

/** Room-local reference shared by plan, wall elevation, schedule and cabinet assembly. */
export function drawingUnitTag(index: number): string {
  return drawingUnitLabel(index + 1);
}

export function drawingUnitLabel(number: number): string {
  return 'Unit ' + String(number).padStart(2, '0');
}

export function moduleSchedule(rooms: Space[]): ScheduleRow[] {
  const rows: ScheduleRow[] = [];
  let n = 0;
  for (const r of rooms) {
    const numbers = drawingUnitNumbers(r);
    for (const m of r.modules) {
      n++;
      rows.push({
        tag: `M-${pad(n)}`,
        cells: [
          { key: 'Room', value: r.name },
          { key: 'Assembly', value: drawingUnitLabel(numbers.get(m.id)!) + (m.hidden ? ' (hidden)' : '') },
          { key: 'Type', value: m.type },
          { key: 'Width', value: m.width },
          { key: 'Depth', value: m.depth },
          { key: 'Height', value: m.height },
          { key: 'Material', value: issuedStockName(m) },
          { key: 'Qty', value: m.orderQuantity ?? 1 },
        ],
      });
    }
  }
  return rows;
}

export function fillerSchedule(rooms: Space[]): ScheduleRow[] {
  const rows: ScheduleRow[] = [];
  let n = 0;
  for (const r of rooms) {
    for (const f of r.fillers ?? []) {
      n++;
      rows.push({
        tag: `F-${pad(n)}`,
        cells: [
          { key: 'Room', value: r.name },
          { key: 'Width', value: f.width },
          { key: 'Depth', value: f.depth },
          { key: 'Top', value: f.top },
          { key: 'Bottom', value: f.bottom },
          { key: 'Height', value: f.top - f.bottom },
          { key: 'Material', value: f.material },
        ],
      });
    }
  }
  return rows;
}

export function worktopSchedule(rooms: Space[]): ScheduleRow[] {
  const rows: ScheduleRow[] = [];
  let n = 0;
  for (const r of rooms) {
    for (const w of r.worktops ?? []) {
      if (w.hidden) continue;
      n++;
      const holes = (w.cutouts ?? []).reduce((sum, ring) => sum + polygonArea(ring), 0);
      const area = Math.max(0, polygonArea(w.polygon) - holes) / 1_000_000;
      rows.push({
        tag: `WT-${pad(n)}`,
        cells: [
          { key: 'Room', value: r.name },
          { key: 'Material', value: w.material },
          { key: 'Thk', value: w.thickness },
          { key: 'Edge', value: w.edgeProfile },
          { key: 'Finish rotation', value: (w.finishRotationDeg ?? 0) + '° CW' },
          { key: 'Sample W x H (mm)', value: w.finishRepeat ? w.finishRepeat.widthMm + ' x ' + w.finishRepeat.heightMm : '' },
          { key: 'Overhang', value: w.overhang ?? 0 },
          { key: 'Area m²', value: area.toFixed(2) },
        ],
      });
    }
  }
  return rows;
}

function withSection(section: string, rows: ScheduleRow[]): ScheduleRow[] {
  return rows.map((r) => ({
    ...r,
    cells: [{ key: 'Section', value: section }, ...r.cells],
  }));
}

export interface UnifiedBoqOpts {
  methodSettings?: SavedMethodSettings;
  catalog?: BoardCatalogEntry[];
}

export interface BoqMaterialLine {
  material: string;
  stockCore?: string;
  thick: number;
  areaM2: number;
  sheets: number;
  boardLength: number;
  boardWidth: number;
}

/** Panel area + estimated sheets per material|thickness (E7). */
export function unifiedBoqMaterials(rooms: Space[], opts: UnifiedBoqOpts = {}): BoqMaterialLine[] {
  const cut = scheduleCutlist(rooms, opts.methodSettings);
  const grouped = new Map<string, { material: string; stockCore?: string; thick: number; areaMm2: number }>();
  for (const row of cut) {
    const k = JSON.stringify([row.material, row.thick, row.stockCore]);
    const cur = grouped.get(k) ?? { material: row.material, stockCore: row.stockCore, thick: row.thick, areaMm2: 0 };
    cur.areaMm2 += row.length * row.width * (row.copies ?? 1) * (row.qty ?? 1);
    grouped.set(k, cur);
  }
  const out: BoqMaterialLine[] = [];
  for (const g of grouped.values()) {
    const sizes = opts.catalog?.find((c) => c.name.trim().toLowerCase() === g.material.trim().toLowerCase())
      ?.boardSizes;
    const board = sizes?.[0] ?? { length: FALLBACK_BOARD_SIZE.length, width: FALLBACK_BOARD_SIZE.width };
    out.push({
      material: g.material,
      ...(g.stockCore ? { stockCore: g.stockCore } : {}),
      thick: g.thick,
      areaM2: g.areaMm2 / 1_000_000,
      sheets: estimateSheetCount(g.areaMm2, board),
      boardLength: board.length,
      boardWidth: board.width,
    });
  }
  return out.sort((a, b) => a.material.localeCompare(b.material) || a.thick - b.thick);
}

export function materialsBoqSchedule(rooms: Space[], opts: UnifiedBoqOpts = {}): ScheduleRow[] {
  return unifiedBoqMaterials(rooms, opts).map((m, i) => ({
    tag: `M-${pad(i + 1)}`,
    cells: [
      { key: 'Material', value: m.material },
      ...(m.stockCore ? [{ key: 'Stock core', value: m.stockCore }] : []),
      { key: 'Thk', value: m.thick },
      { key: 'Area m²', value: Number(m.areaM2.toFixed(3)) },
      { key: 'Sheets', value: m.sheets },
      { key: 'Board', value: `${m.boardLength}×${m.boardWidth}` },
    ],
  }));
}

/** One BOQ document: panels + hardware + appliances + materials (K6 / E7). */
export function unifiedBoqSchedule(rooms: Space[], opts: UnifiedBoqOpts = {}): ScheduleRow[] {
  return [
    ...withSection('Panel', boqSchedule(rooms, opts.methodSettings)),
    ...withSection('Hardware', hardwareSchedule(rooms, opts.methodSettings)),
    ...buildApplianceSchedule(rooms).map(item => {
      const row = applianceTypedToScheduleRow(item);
      return { ...row, cells: [{ key: 'Section', value: item.section }, ...row.cells] };
    }),
    ...withSection('Material', materialsBoqSchedule(rooms, opts)),
  ];
}

function scheduleCutlist(rooms: Space[], settings?: SavedMethodSettings) {
  return applySavedConstructionMethods(generateCutlistForRooms(rooms, undefined, !!settings?.productionMethods?.methods.length), rooms, settings).rows;
}

export function boqSchedule(rooms: Space[], settings?: SavedMethodSettings): ScheduleRow[] {
  return scheduleCutlist(rooms, settings).map((row, i) => ({
    tag: `P-${pad(i + 1)}`,
    cells: [
      { key: 'Panel', value: row.panel },
      { key: 'Material', value: row.material },
      ...(row.finishMaterial ? [{ key: 'Face finish', value: row.finishMaterial }] : []),
      ...(row.stockCore ? [{ key: 'Stock core', value: row.stockCore }] : []),
      { key: 'L', value: row.length },
      { key: 'W', value: row.width },
      { key: 'Thk', value: row.thick },
      { key: 'Qty', value: row.copies * (row.qty ?? 1) },
    ],
  }));
}

/** Printable body rows, reserving room for repeated column heads and the footer. */
export function schedulePageCapacity(heightMm: number): number {
  return Math.max(1, Math.floor((heightMm - 20) / 4.5));
}

export interface ScheduleRequest {
  kind:
    | 'door'
    | 'window'
    | 'opening-setout'
    | 'light'
    | 'module'
    | 'finish'
    | 'board-stock'
    | 'filler'
    | 'worktop'
    | 'hardware'
    | 'appliance'
    | 'furniture-order'
    | 'boq'
    | 'unified-boq';
  rooms: Space[];
  stockSelections?: ProjectSheet[];
  methodSettings?: SavedMethodSettings;
}

function boardParts(room: Space, includeFillers: boolean, settings?: SavedMethodSettings) {
  // Metal fittings and running profiles have separate procurement schedules.
  const inserts = room.wardrobeInternals?.filter(item =>
    ['vertical-divider', 'horizontal-partition', 'shelf', 'drawer', 'divisional-shutter'].includes(item.kind));
  const rows = generateCutlistForRooms([{ ...room, wardrobeInternals: inserts, fillers: includeFillers ? room.fillers : [] }], undefined, true)
    .filter(part => part.kind !== 'profile');
  return applySavedConstructionMethods(rows, [room], settings).rows;
}

function boardStockSchedule(rooms: Space[], selections?: ProjectSheet[], settings?: SavedMethodSettings): ScheduleRow[] {
  const parts = applySheetSchedule(rooms.flatMap(room => boardParts(room, true, settings)), selections);
  const groups = new Map<string, { tag: string; cells: ScheduleRow['cells']; pieces: number }>();
  for (const part of parts) {
    const core = part.stockCore ?? namedBoardCore(part.material);
    const finish = part.finishMaterial ?? part.material;
    const sheet = part.stockSelection;
    const key = sheet
      ? JSON.stringify([sheet.projectId, sheet.materialId, sheet.width, sheet.length, sheet.thick])
      : sheetScheduleKey(finish, core, part.thick);
    const pieces = part.copies * (part.qty ?? 1);
    const group = groups.get(key);
    if (group) { group.pieces += pieces; continue; }
    groups.set(key, { pieces, tag: sheet ? sheet.projectId + ' / ' + sheet.materialId : 'Unspecified', cells: [
      { key: 'Plus catalogue sheet', value: sheet?.catalogueName ?? 'Unspecified' },
      { key: 'Panel finish', value: finish }, { key: 'Core', value: core ?? 'Unspecified' }, { key: 'Thickness (mm)', value: part.thick },
      { key: 'Sheet W x L (mm)', value: sheet ? sheet.width + ' x ' + sheet.length : 'Unspecified' },
      { key: 'Grain', value: sheet ? (sheet.hasGrain ? 'Grained' : 'No grain') : 'Unspecified' },
      ...(sheet?.supplierCode ? [{ key: 'Supplier code', value: sheet.supplierCode }] : []),
    ] });
  }
  return [...groups.values()].map(g => ({ tag: g.tag, cells: [
    { key: 'Project / material ID', value: g.tag }, ...g.cells, { key: 'Panel pieces', value: g.pieces },
  ] }));
}

const INTERIOR_FACE = new Set(['side-L', 'side-R', 'top', 'bottom', 'back', 'shelf', 'divider', 'drawer-side', 'drawer-back', 'drawer-bottom']);

/** One face of each interior panel, in square metres. Shutters and drawer fronts stay on the decorative purchase. */
export function insideFacePurchaseM2(mod: Module): number {
  const mm2 = panelsOf(mod).reduce((sum, panel) => (
    INTERIOR_FACE.has(panel.role) ? sum + panel.width * panel.length : sum
  ), 0);
  return Math.round(mm2) / 1_000_000;
}

function cabinetFinishSchedule(rooms: Space[], settings?: SavedMethodSettings): ScheduleRow[] {
  return rooms.flatMap(room => {
    const numbers = drawingUnitNumbers(room);
    const modules = new Map(room.modules.map(mod => [mod.id, mod]));
    const parts = boardParts(room, false, settings);
    const groups = new Map<string, { row: ScheduleRow; count: number }>();
    const areaShown = new Set<string>();
    for (const part of parts) {
      if (!part.moduleId) continue;
      const mod = modules.get(part.moduleId);
      if (!mod) continue;
      const finish = part.finishMaterial ?? part.material;
      const inside = mod.innerFinish?.trim() || 'Unspecified';
      const core = part.stockCore ?? namedBoardCore(part.material) ?? 'Unspecified';
      const key = JSON.stringify([mod.id, finish, inside, core, part.thick]);
      const count = part.copies * (part.qty ?? 1);
      const previous = groups.get(key);
      if (previous) { previous.count += count; continue; }
      const assembly = drawingUnitLabel(numbers.get(mod.id)!);
      const ref = mod.finishReferences?.find(item => item.material === finish);
      const purchase = areaShown.has(mod.id) ? [] : [{ key: 'Inside face (m2)', value: insideFacePurchaseM2(mod) }];
      areaShown.add(mod.id);
      groups.set(key, { count, row: { tag: assembly, cells: [
        { key: 'Room', value: room.name }, { key: 'Assembly', value: assembly },
        { key: 'Panel finish', value: finish }, { key: 'Inside finish', value: inside }, { key: 'Board core', value: core },
        { key: 'Thickness (mm)', value: part.thick },
        { key: 'Manufacturer', value: ref?.manufacturer?.trim() || 'Unspecified' },
        { key: 'Catalogue code', value: ref?.catalogueCode?.trim() || 'Unspecified' },
        ...purchase,
      ] } });
    }
    return [...groups.values()].map(({ row, count }) => ({ ...row, cells: [...row.cells, { key: 'Pieces', value: count }] }));
  });
}

export function buildSchedule(req: ScheduleRequest): ScheduleRow[] {
  switch (req.kind) {
    case 'board-stock':
      return boardStockSchedule(req.rooms, req.stockSelections, req.methodSettings);
    case 'finish':
      return cabinetFinishSchedule(req.rooms, req.methodSettings);
    case 'opening-setout':
      return recordOpeningTypeNumbers({ designName: '', rooms: req.rooms }).rooms.flatMap(room => {
        const indices = drawingWallIndices(room.walls);
        return room.walls.flatMap(wall => {
        const span = wallSetout(wall, room.walls);
        return wallOpeningLevels(room, wall).map(({ o, tag, type, sill, head }) => ({ tag, cells: [
            { key: 'Type', value: type! },
            { key: 'Room', value: room.name }, { key: 'Wall', value: wallLetter(indices.get(wall.id)!) }, { key: 'Datum', value: span.datum },
            { key: 'From start', value: setoutMm(o.position - span.start) }, { key: 'From end', value: setoutMm(span.end - o.position - o.width) },
            { key: 'Width', value: setoutMm(o.width) }, { key: 'Height', value: setoutMm(o.height) }, { key: 'Sill', value: setoutMm(sill) },
            { key: 'Head', value: setoutMm(head) },
          ] }));
        });
      });
    case 'door':
      return doorSchedule(req.rooms);
    case 'window':
      return windowSchedule(req.rooms);
    case 'light':
      return lightSchedule(req.rooms);
    case 'module':
      return moduleSchedule(req.rooms);
    case 'filler':
      return fillerSchedule(req.rooms);
    case 'worktop':
      return worktopSchedule(req.rooms);
    case 'hardware':
      return hardwareSchedule(req.rooms, req.methodSettings);
    case 'furniture-order':
      return furnitureOrderSchedule(req.rooms);
    case 'appliance':
      return applianceSchedule(req.rooms);
    case 'boq':
      return boqSchedule(req.rooms, req.methodSettings);
    case 'unified-boq':
      return unifiedBoqSchedule(req.rooms, { methodSettings: req.methodSettings });
  }
}

/** RFC-4180 style CSV (UTF-8) for any schedule kind understood by {@link buildSchedule}. */
export function buildScheduleCsvContent(req: ScheduleRequest): string {
  const rows = buildSchedule(req);
  if (rows.length === 0) return '';
  const columns = [...new Set(rows.flatMap(row => row.cells.map(cell => cell.key)))];
  const includeTag = req.kind !== 'board-stock';
  const keys = includeTag ? ['Tag', ...columns] : columns;
  const lines = [keys.map(escapeCsvField).join(',')];
  for (const r of rows) {
    const cells = new Map(r.cells.map(cell => [cell.key, String(cell.value)]));
    const vals = columns.map(key => cells.get(key) ?? '');
    if (includeTag) vals.unshift(r.tag);
    lines.push(vals.map(escapeCsvField).join(','));
  }
  return lines.join('\n');
}

function escapeCsvField(s: string): string {
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export type { Door, LightFixture, Module, Space, WindowOpening };
