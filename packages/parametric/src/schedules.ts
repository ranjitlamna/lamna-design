import type { Door, LightFixture, Module, Space, WindowOpening } from '@lamna/types';

/**
 * Pure data extractors for door, window, light and module schedules.
 * Returned as plain row arrays so the UI / PDF exporter can render them
 * however it wants. Each row carries a stable `tag` derived from the entity
 * id so revisions stay consistent across renders.
 */

export interface ScheduleRow {
  tag: string;
  cells: Array<{ key: string; value: string | number }>;
}

/**
 * Door schedule, grouped by typology so identical openings collapse into
 * a single row with a `Qty` cell + a comma-separated `Rooms` cell. Two
 * doors share a typology when their (width, height, thickness, swing,
 * frame thickness) tuple matches.
 */
export function doorSchedule(rooms: Space[]): ScheduleRow[] {
  const groups = new Map<
    string,
    {
      d: Door;
      rooms: string[];
      qty: number;
    }
  >();
  for (const r of rooms) {
    for (const d of r.doors ?? []) {
      const key = `${d.width}|${d.height}|${d.thickness ?? ''}|${d.swingDirection ?? ''}|${d.frameThickness ?? ''}`;
      const entry = groups.get(key);
      if (entry) {
        entry.qty += 1;
        if (!entry.rooms.includes(r.name)) entry.rooms.push(r.name);
      } else {
        groups.set(key, { d, rooms: [r.name], qty: 1 });
      }
    }
  }
  return [...groups.values()].map((g, i) => ({
    tag: `D-${pad(i + 1)}`,
    cells: [
      { key: 'Qty', value: g.qty },
      { key: 'Rooms', value: g.rooms.join(', ') },
      { key: 'Width', value: g.d.width },
      { key: 'Height', value: g.d.height },
      { key: 'Thk', value: g.d.thickness ?? '' },
      { key: 'Swing', value: g.d.swingDirection ?? '' },
      { key: 'Frame', value: g.d.frameThickness ?? '' },
    ],
  }));
}

/**
 * Window schedule, grouped the same way as doors so identical openings
 * collapse into a single row with `Qty` + `Rooms` cells.
 */
export function windowSchedule(rooms: Space[]): ScheduleRow[] {
  const groups = new Map<
    string,
    {
      w: WindowOpening;
      rooms: string[];
      qty: number;
    }
  >();
  for (const r of rooms) {
    for (const w of r.windows ?? []) {
      const key = `${w.width}|${w.height}|${w.sillHeight ?? ''}|${w.headerHeight ?? ''}`;
      const entry = groups.get(key);
      if (entry) {
        entry.qty += 1;
        if (!entry.rooms.includes(r.name)) entry.rooms.push(r.name);
      } else {
        groups.set(key, { w, rooms: [r.name], qty: 1 });
      }
    }
  }
  return [...groups.values()].map((g, i) => ({
    tag: `W-${pad(i + 1)}`,
    cells: [
      { key: 'Qty', value: g.qty },
      { key: 'Rooms', value: g.rooms.join(', ') },
      { key: 'Width', value: g.w.width },
      { key: 'Height', value: g.w.height },
      { key: 'Sill', value: g.w.sillHeight ?? '' },
      { key: 'Header', value: g.w.headerHeight ?? '' },
    ],
  }));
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

function pad(n: number): string {
  return n.toString().padStart(2, '0');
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
      // Compute worktop AABB area for the schedule (m^2). Polygons are
      // already in mm so divide twice by 1000.
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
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

export interface ScheduleRequest {
  kind: 'door' | 'window' | 'light' | 'module' | 'filler' | 'worktop';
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
  }
}

// Re-exported for callers that want the underlying entity types alongside
// the row shape (e.g. when matching tags back to source models).
export type { Door, LightFixture, Module, Space, WindowOpening };
