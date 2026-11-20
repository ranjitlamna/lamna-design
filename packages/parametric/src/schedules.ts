import type { Door, LightFixture, Module, Space, WindowOpening } from '@lamna/types';
import { generateCutlist } from './engine.js';
import {
  FALLBACK_BOARD_SIZE,
  estimateSheetCount,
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
  thicknessMm: number | null;
  swing: string;
  frameThicknessMm: number | null;
  sourceDoorId: string;
  sourceRoomId: string;
}

export interface WindowScheduleTypedRow {
  tag: string;
  qty: number;
  roomNames: string;
  widthMm: number;
  heightMm: number;
  sillMm: number | null;
  headerMm: number | null;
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
  /** Room containing the first module contributing this SKU (for selection). */
  sourceRoomId: string;
}

export interface ApplianceScheduleTypedRow {
  tag: string;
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

export function buildDoorSchedule(rooms: Space[]): DoorScheduleTypedRow[] {
  const groups = new Map<
    string,
    {
      d: Door;
      rooms: string[];
      qty: number;
      doorIds: string[];
      roomIds: string[];
    }
  >();
  for (const r of rooms) {
    for (const d of r.doors ?? []) {
      const key = `${d.width}|${d.height}|${d.thickness ?? ''}|${d.swingDirection ?? ''}|${d.frameThickness ?? ''}`;
      const entry = groups.get(key);
      if (entry) {
        entry.qty += 1;
        entry.doorIds.push(d.id);
        entry.roomIds.push(r.id);
        if (!entry.rooms.includes(r.name)) entry.rooms.push(r.name);
      } else {
        groups.set(key, {
          d,
          rooms: [r.name],
          qty: 1,
          doorIds: [d.id],
          roomIds: [r.id],
        });
      }
    }
  }
  let i = 0;
  return [...groups.values()].map((g) => {
    i++;
    return {
      tag: `D-${pad(i)}`,
      qty: g.qty,
      roomNames: g.rooms.join(', '),
      widthMm: g.d.width,
      heightMm: g.d.height,
      thicknessMm: g.d.thickness ?? null,
      swing: g.d.swingDirection ?? '',
      frameThicknessMm: g.d.frameThickness ?? null,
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
      rooms: string[];
      qty: number;
      winIds: string[];
      roomIds: string[];
    }
  >();
  for (const r of rooms) {
    for (const w of r.windows ?? []) {
      const key = `${w.width}|${w.height}|${w.sillHeight ?? ''}|${w.headerHeight ?? ''}`;
      const entry = groups.get(key);
      if (entry) {
        entry.qty += 1;
        entry.winIds.push(w.id);
        entry.roomIds.push(r.id);
        if (!entry.rooms.includes(r.name)) entry.rooms.push(r.name);
      } else {
        groups.set(key, {
          w,
          rooms: [r.name],
          qty: 1,
          winIds: [w.id],
          roomIds: [r.id],
        });
      }
    }
  }
  let i = 0;
  return [...groups.values()].map((g) => {
    i++;
    return {
      tag: `W-${pad(i)}`,
      qty: g.qty,
      roomNames: g.rooms.join(', '),
      widthMm: g.w.width,
      heightMm: g.w.height,
      sillMm: g.w.sillHeight ?? null,
      headerMm: g.w.headerHeight ?? null,
      sourceWindowId: g.winIds[0]!,
      sourceRoomId: g.roomIds[0]!,
    };
  });
}

export function buildHardwareSchedule(rooms: Space[]): HardwareScheduleTypedRow[] {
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
    const key = `${sku}\t${role}`;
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

  for (const r of rooms) {
    for (const m of r.modules ?? []) {
      for (const ref of m.catalogAccessoryRefs ?? []) {
        bump(ref.catalogItemId, ref.role ?? 'accessory', ref.qty ?? 1, r.name, m.id, r.id);
      }
    }
    for (const st of r.moduleStyles ?? []) {
      if (st.handleSku) bump(st.handleSku, 'handle-style', 1, r.name, st.moduleId, r.id);
      const byS = st.handleSkuBySide;
      if (byS) {
        for (const side of ['top', 'bottom', 'left', 'right'] as const) {
          const sku = byS[side];
          if (sku) bump(sku, `handle-${side}`, 1, r.name, st.moduleId, r.id);
        }
      }
      for (const leaf of st.leaves ?? []) {
        if (leaf.shutterSystemSku) {
          bump(leaf.shutterSystemSku, 'shutter-system', 1, r.name, st.moduleId, r.id);
        }
      }
    }
    for (const wi of r.wardrobeInternals ?? []) {
      if (wi.hardwareSku) bump(wi.hardwareSku, 'wardrobe-insert', 1, r.name, wi.moduleId, r.id);
    }
  }

  let i = 0;
  return [...acc.values()].map((v) => {
    i++;
    return {
      tag: `H-${pad(i)}`,
      sku: v.sku,
      role: v.role,
      qty: v.qty,
      roomNames: [...v.rooms].join(', '),
      sourceModuleIds: v.moduleIds,
      sourceRoomId: v.sourceRoomId,
    };
  });
}

export function buildApplianceSchedule(rooms: Space[]): ApplianceScheduleTypedRow[] {
  const rows: ApplianceScheduleTypedRow[] = [];
  let n = 0;
  for (const r of rooms) {
    for (const d of r.decor ?? []) {
      n++;
      rows.push({
        tag: `AP-${pad(n)}`,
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

export function hardwareSchedule(rooms: Space[]): ScheduleRow[] {
  return buildHardwareSchedule(rooms).map(hardwareTypedToScheduleRow);
}

export function applianceSchedule(rooms: Space[]): ScheduleRow[] {
  return buildApplianceSchedule(rooms).map(applianceTypedToScheduleRow);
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
      { key: 'Sill', value: g.sillMm ?? '' },
      { key: 'Header', value: g.headerMm ?? '' },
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
      { key: 'Modules', value: g.sourceModuleIds.join(';') },
    ],
  };
}

function applianceTypedToScheduleRow(g: ApplianceScheduleTypedRow): ScheduleRow {
  return {
    tag: g.tag,
    cells: [
      { key: 'Catalog', value: g.catalogItemId },
      { key: 'Room', value: g.roomName },
      { key: 'X', value: g.xMm },
      { key: 'Y', value: g.yMm },
      { key: 'Rot°', value: g.orientationDeg },
    ],
  };
}

export function lightSchedule(rooms: Space[]): ScheduleRow[] {
  const rows: ScheduleRow[] = [];
  let n = 0;
  for (const r of rooms) {
    for (const l of r.lights ?? []) {
      n++;
      rows.push({
        tag: `L-${pad(n)}`,
        cells: [
          { key: 'Room', value: r.name },
          { key: 'Kind', value: l.kind },
          { key: 'Lumens', value: l.lumens ?? '' },
          { key: 'Kelvin', value: l.kelvin ?? '' },
          { key: 'Beam°', value: l.beamDeg ?? '' },
          { key: 'IES', value: l.iesPreset ?? (l.iesUrl ? 'custom' : '') },
        ],
      });
    }
  }
  return rows;
}

export function moduleSchedule(rooms: Space[]): ScheduleRow[] {
  const rows: ScheduleRow[] = [];
  let n = 0;
  for (const r of rooms) {
    for (const m of r.modules ?? []) {
      n++;
      rows.push({
        tag: `M-${pad(n)}`,
        cells: [
          { key: 'Room', value: r.name },
          { key: 'Type', value: m.type },
          { key: 'Width', value: m.width },
          { key: 'Depth', value: m.depth },
          { key: 'Height', value: m.height },
          { key: 'Material', value: m.material },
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
      n++;
      let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity;
      for (const p of w.polygon) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
      const area = ((maxX - minX) * (maxY - minY)) / 1_000_000;
      rows.push({
        tag: `WT-${pad(n)}`,
        cells: [
          { key: 'Room', value: r.name },
          { key: 'Material', value: w.material },
          { key: 'Thk', value: w.thickness },
          { key: 'Edge', value: w.edgeProfile },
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
  catalog?: BoardCatalogEntry[];
}

export interface BoqMaterialLine {
  material: string;
  thick: number;
  areaM2: number;
  sheets: number;
  boardLength: number;
  boardWidth: number;
}

/** Panel area + estimated sheets per material|thickness (E7). */
export function unifiedBoqMaterials(rooms: Space[], opts: UnifiedBoqOpts = {}): BoqMaterialLine[] {
  const modules = rooms.flatMap((r) => r.modules ?? []);
  if (modules.length === 0) return [];
  const cut = generateCutlist(modules);
  const grouped = new Map<string, { material: string; thick: number; areaMm2: number }>();
  for (const row of cut) {
    const k = `${row.material}|${row.thick}`;
    const cur = grouped.get(k) ?? { material: row.material, thick: row.thick, areaMm2: 0 };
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
    ...withSection('Panel', boqSchedule(rooms)),
    ...withSection('Hardware', hardwareSchedule(rooms)),
    ...withSection('Appliance', applianceSchedule(rooms)),
    ...withSection('Material', materialsBoqSchedule(rooms, opts)),
  ];
}

export function boqSchedule(rooms: Space[]): ScheduleRow[] {
  const modules = rooms.flatMap((r) => r.modules);
  if (modules.length === 0) return [];
  const rows = generateCutlist(modules);
  return rows.slice(0, 40).map((row, i) => ({
    tag: `P-${pad(i + 1)}`,
    cells: [
      { key: 'Panel', value: row.panel },
      { key: 'Material', value: row.material },
      { key: 'L', value: row.length },
      { key: 'W', value: row.width },
      { key: 'Thk', value: row.thick },
      { key: 'Qty', value: row.copies },
    ],
  }));
}

export interface ScheduleRequest {
  kind:
    | 'door'
    | 'window'
    | 'light'
    | 'module'
    | 'filler'
    | 'worktop'
    | 'hardware'
    | 'appliance'
    | 'boq'
    | 'unified-boq';
  rooms: Space[];
}

export function buildSchedule(req: ScheduleRequest): ScheduleRow[] {
  switch (req.kind) {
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
      return hardwareSchedule(req.rooms);
    case 'appliance':
      return applianceSchedule(req.rooms);
    case 'boq':
      return boqSchedule(req.rooms);
    case 'unified-boq':
      return unifiedBoqSchedule(req.rooms);
  }
}

/** RFC-4180 style CSV (UTF-8) for any schedule kind understood by {@link buildSchedule}. */
export function buildScheduleCsvContent(req: ScheduleRequest): string {
  const rows = buildSchedule(req);
  if (rows.length === 0) return '';
  const keys = ['Tag', ...rows[0]!.cells.map((c) => c.key)];
  const lines = [keys.map(escapeCsvField).join(',')];
  for (const r of rows) {
    const vals = [r.tag, ...r.cells.map((c) => String(c.value))];
    lines.push(vals.map(escapeCsvField).join(','));
  }
  return lines.join('\n');
}

function escapeCsvField(s: string): string {
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export type { Door, LightFixture, Module, Space, WindowOpening };
