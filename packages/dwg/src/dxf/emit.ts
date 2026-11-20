import type { DesignState, Layer, Module, Space, Wall } from '@lamna/types';
import { DEFAULT_LAYERS } from '@lamna/types';
import { encodeTags, type DxfTag } from './format.js';
import { formatDxfExportLengthMmCompact, type DxfDisplayLengthUnit } from './exportDisplayLength.js';
import {
  builtInLayerRows,
  semanticLayerName,
  type DxfLayerConvention,
  type DxfSemanticRole,
} from './layerConvention.js';

export type { DxfDisplayLengthUnit } from './exportDisplayLength.js';

export interface DxfEmitOptions {
  /** Override which floor's rooms to emit. Defaults to top-level `rooms`. */
  rooms?: Space[];
  /**
   * Whether to embed cabinet (module) footprints. Defaults to true. Set
   * false to keep the export to architectural geometry only.
   */
  includeModules?: boolean;
  /**
   * Whether to embed dimensions as LINE + TEXT pairs on the dims layer.
   * Defaults to true.
   */
  includeDimensions?: boolean;
  /**
   * When set, auto-generated dimension TEXT uses this unit; geometry stays mm.
   * Also written to HEADER `$COMMENT` for CAD metadata.
   */
  displayLengthUnit?: DxfDisplayLengthUnit;
  /**
   * Layer naming: `lamna` (default `LMN_*`) or `aia` (`A-WALL`, `A-DOOR`, …).
   */
  layerConvention?: DxfLayerConvention;
  /**
   * SketchUp 2026 parity — emit entities on design layer **names** (tags) instead of
   * semantic `LMN_*` / AIA fallbacks when no explicit `layerId` is set (rev 16 P2).
   */
  useLayerNamesAsTags?: boolean;
}

export interface DxfDrawingPackOptions {
  displayLengthUnit?: DxfDisplayLengthUnit;
  layerConvention?: DxfLayerConvention;
}

/**
 * Emit an AutoCAD R12 ASCII DXF file from a Lamna design. The exporter
 * only depends on the schema types in `@lamna/types`, so it's safe to use
 * on the server (no DOM, no Konva).
 *
 * Layer mapping (see `layerConvention`):
 *  - **`lamna`** — `LMN_WALLS`, `LMN_OPENINGS`, `LMN_CABINETS`, `LMN_DIMS`, `LMN_NOTES`
 *  - **`aia`** — `A-WALL`, `A-DOOR`, `A-GLAZ`, `A-FURN`, `A-DIMS`, `A-ANNO`, `A-ROOM`
 *
 * Drawing-layer ids that exist in `state.layers` produce a LAYER table
 * entry so AutoCAD picks up colour + line weight on import.
 */
export function emitDxf(state: DesignState, options: DxfEmitOptions = {}): string {
  const rooms = options.rooms ?? state.rooms ?? [];
  const includeModules = options.includeModules !== false;
  const includeDimensions = options.includeDimensions !== false;
  const dimLabelUnit = options.displayLengthUnit ?? 'mm';
  const convention = options.layerConvention ?? 'lamna';
  const useLayerNamesAsTags = options.useLayerNamesAsTags === true;
  const layers = mergedLayers(state.layers ?? []);
  const tagLayer = (role: DxfSemanticRole, layerId: string | undefined) =>
    layerName(semanticLayerName(convention, role), layerId, layers, role, useLayerNamesAsTags);

  const out: string[] = [];
  out.push(
    encodeTags(
      headerSection(
        options.displayLengthUnit != null
          ? `Lamna DXF; coordinates mm; dimension labels: ${options.displayLengthUnit}`
          : undefined
      )
    )
  );
  out.push(encodeTags(tablesSection(layers, convention)));

  const entityTags: DxfTag[] = [[0, 'SECTION'], [2, 'ENTITIES']];
  for (const room of rooms) {
    for (const wall of room.walls) {
      pushWall(entityTags, tagLayer('wall', wall.layerId), wall);
    }
    for (const door of room.doors ?? []) {
      const wall = room.walls.find((w) => w.id === door.wallId);
      if (!wall) continue;
      const seg = openingEndpoints(wall, door.position, door.width);
      pushLine(
        entityTags,
        tagLayer('door', door.layerId),
        seg.x1,
        -seg.y1,
        seg.x2,
        -seg.y2
      );
    }
    for (const win of room.windows ?? []) {
      const wall = room.walls.find((w) => w.id === win.wallId);
      if (!wall) continue;
      const seg = openingEndpoints(wall, win.position, win.width);
      pushLine(
        entityTags,
        tagLayer('window', win.layerId),
        seg.x1,
        -seg.y1,
        seg.x2,
        -seg.y2
      );
    }
    if (includeModules) {
      for (const m of room.modules) {
        pushModuleRect(
          entityTags,
          tagLayer('cabinet', m.layerId),
          m
        );
      }
    }
    if (includeDimensions) {
      for (const dim of room.dimensions ?? []) {
        const layer = tagLayer('dim', dim.layerId);
        pushLine(entityTags, layer, dim.start.x, -dim.start.y, dim.end.x, -dim.end.y);
        const midX = (dim.start.x + dim.end.x) / 2;
        const midY = -(dim.start.y + dim.end.y) / 2;
        const lenMm = distance(dim.start, dim.end);
        pushText(
          entityTags,
          layer,
          midX,
          midY,
          dim.label ?? formatDxfExportLengthMmCompact(lenMm, dimLabelUnit)
        );
      }
    }
    // Batch 4 — DXF round-trip for CAD draft primitives. Each draft picks
    // up its own `layerId` (so user-named layers travel through the file)
    // or falls back to a sane built-in (`LMN_NOTES`).
    for (const d of room.drafts ?? []) {
      const layer = tagLayer('notes', d.layerId);
      if (d.kind === 'line') {
        pushLine(entityTags, layer, d.start.x, -d.start.y, d.end.x, -d.end.y);
      } else if (d.kind === 'polyline') {
        entityTags.push([0, 'LWPOLYLINE']);
        entityTags.push([8, layer]);
        entityTags.push([90, d.points.length]);
        entityTags.push([70, d.closed ? 1 : 0]);
        for (const p of d.points) {
          entityTags.push([10, p.x]);
          entityTags.push([20, -p.y]);
        }
      } else if (d.kind === 'circle') {
        entityTags.push([0, 'CIRCLE']);
        entityTags.push([8, layer]);
        entityTags.push([10, d.center.x]);
        entityTags.push([20, -d.center.y]);
        entityTags.push([40, d.radius]);
      } else if (d.kind === 'arc') {
        entityTags.push([0, 'ARC']);
        entityTags.push([8, layer]);
        entityTags.push([10, d.center.x]);
        entityTags.push([20, -d.center.y]);
        entityTags.push([40, d.radius]);
        // DXF arc angles are CCW from +X, in degrees.
        entityTags.push([50, d.startAngle]);
        entityTags.push([51, d.endAngle]);
      }
    }
    if (convention === 'aia') {
      const c = roomPlanCentroid(room);
      if (c) {
        pushText(
          entityTags,
          tagLayer('roomLabel', undefined),
          c.x,
          -c.y,
          room.name
        );
      }
    }
  }
  entityTags.push([0, 'ENDSEC']);
  out.push(encodeTags(entityTags));
  out.push(encodeTags([[0, 'EOF']]));
  return out.join('');
}

/**
 * Multi-sheet **drawing-pack** export. Produces a single DXF document with
 * three labelled regions in model space:
 *
 *  1. **PLAN** — same content as `emitDxf` at world coordinates.
 *  2. **ELEVATIONS** — one strip per room, translated below the plan
 *     bbox. Each strip shows wall lengths joined end-to-end at full
 *     wall height, with door/window slits cut out.
 *  3. **CUTLIST** — TEXT block to the right of the plan listing every
 *     module's W×D×H + material.
 *
 * Outputs a single .dxf string (no zip, no DWG conversion). Designers can
 * open the file in AutoCAD / DraftSight / LibreCAD and the sheets are
 * already laid out next to each other ready for plotting.
 */
export function emitDrawingPack(state: DesignState, packOptions: DxfDrawingPackOptions = {}): string {
  const rooms = state.rooms ?? [];
  const layers = mergedLayers(state.layers ?? []);
  const labelUnit = packOptions.displayLengthUnit ?? 'mm';
  const convention = packOptions.layerConvention ?? 'lamna';

  const out: string[] = [];
  out.push(
    encodeTags(
      headerSection(
        packOptions.displayLengthUnit != null
          ? `Lamna drawing pack; coordinates mm; size labels: ${packOptions.displayLengthUnit}`
          : undefined
      )
    )
  );
  out.push(encodeTags(tablesSection(layers, convention)));

  const entityTags: DxfTag[] = [[0, 'SECTION'], [2, 'ENTITIES']];
  const notesLayer = layerName(semanticLayerName(convention, 'notes'), undefined, layers);
  const cabinetLayer = layerName(semanticLayerName(convention, 'cabinet'), undefined, layers);

  // ----- PLAN sheet (world coords) ---------------------------------
  const planBbox = roomsBbox(rooms);
  pushText(entityTags, notesLayer, planBbox.minX, -planBbox.minY + 200, 'PLAN');
  emitRoomsTo(entityTags, rooms, layers, 0, 0, convention);

  // ----- ELEVATIONS sheet (translated below plan) ------------------
  const margin = 1500;
  const elevationY = -planBbox.maxY - margin;
  const wallHeight = (state as { wallHeight?: number }).wallHeight ?? 2700;
  let elevationCursor = planBbox.minX;
  pushText(entityTags, notesLayer, planBbox.minX, -(elevationY + wallHeight + 200), 'ELEVATIONS');
  for (const room of rooms) {
    const stripWidth = emitElevationStrip(
      entityTags,
      room,
      layers,
      elevationCursor,
      elevationY,
      wallHeight,
      convention
    );
    pushText(
      entityTags,
      notesLayer,
      elevationCursor,
      -(elevationY + wallHeight + 80),
      `${room.name}`
    );
    elevationCursor += stripWidth + margin;
  }

  // ----- CUTLIST sheet (translated to the right of plan) ----------
  const cutlistX = planBbox.maxX + margin;
  const lineHeight = 140;
  let cy = -planBbox.minY;
  pushText(entityTags, notesLayer, cutlistX, cy + 200, 'CUTLIST');
  for (const room of rooms) {
    pushText(entityTags, notesLayer, cutlistX, cy, `# ${room.name}`);
    cy -= lineHeight;
    for (const m of room.modules) {
      const label = `${m.type} ${formatDxfExportLengthMmCompact(m.width, labelUnit)}×${formatDxfExportLengthMmCompact(
        m.depth,
        labelUnit
      )}×${formatDxfExportLengthMmCompact(m.height, labelUnit)} ${m.material ?? ''}`;
      pushText(entityTags, cabinetLayer, cutlistX, cy, label);
      cy -= lineHeight;
    }
    cy -= lineHeight;
  }

  entityTags.push([0, 'ENDSEC']);
  out.push(encodeTags(entityTags));
  out.push(encodeTags([[0, 'EOF']]));
  return out.join('');
}

/** Emit walls + openings + modules + dims into `tags`, with an optional translation. */
function emitRoomsTo(
  tags: DxfTag[],
  rooms: Space[],
  layers: Layer[],
  tx: number,
  ty: number,
  convention: DxfLayerConvention
): void {
  for (const room of rooms) {
    for (const wall of room.walls) {
      pushLine(
        tags,
        layerName(semanticLayerName(convention, 'wall'), wall.layerId, layers),
        wall.start.x + tx,
        -(wall.start.y + ty),
        wall.end.x + tx,
        -(wall.end.y + ty)
      );
    }
    for (const door of room.doors ?? []) {
      const wall = room.walls.find((w) => w.id === door.wallId);
      if (!wall) continue;
      const seg = openingEndpoints(wall, door.position, door.width);
      pushLine(
        tags,
        layerName(semanticLayerName(convention, 'door'), door.layerId, layers),
        seg.x1 + tx,
        -(seg.y1 + ty),
        seg.x2 + tx,
        -(seg.y2 + ty)
      );
    }
    for (const win of room.windows ?? []) {
      const wall = room.walls.find((w) => w.id === win.wallId);
      if (!wall) continue;
      const seg = openingEndpoints(wall, win.position, win.width);
      pushLine(
        tags,
        layerName(semanticLayerName(convention, 'window'), win.layerId, layers),
        seg.x1 + tx,
        -(seg.y1 + ty),
        seg.x2 + tx,
        -(seg.y2 + ty)
      );
    }
    for (const m of room.modules) {
      pushModuleRect(tags, layerName(semanticLayerName(convention, 'cabinet'), m.layerId, layers), {
        ...m,
        x: m.x + tx,
        y: m.y + ty,
      });
    }
  }
}

/**
 * Emit a single elevation strip starting at `(x, y)`. Walls are joined
 * end-to-end into a continuous baseline of length = sum of wall lengths.
 * Returns the total width of the strip so the caller can advance.
 */
function emitElevationStrip(
  tags: DxfTag[],
  room: Space,
  layers: Layer[],
  x: number,
  y: number,
  height: number,
  convention: DxfLayerConvention
): number {
  let cursor = 0;
  for (const wall of room.walls) {
    const wlen = Math.hypot(wall.end.x - wall.start.x, wall.end.y - wall.start.y);
    if (wlen < 1) continue;
    const wallLayer = layerName(semanticLayerName(convention, 'wall'), wall.layerId, layers);
    // Floor + ceiling baseline + verticals.
    pushLine(tags, wallLayer, x + cursor, -y, x + cursor + wlen, -y);
    pushLine(tags, wallLayer, x + cursor, -(y + height), x + cursor + wlen, -(y + height));
    pushLine(tags, wallLayer, x + cursor, -y, x + cursor, -(y + height));
    pushLine(tags, wallLayer, x + cursor + wlen, -y, x + cursor + wlen, -(y + height));
    // Door / window slits — height defaults if not stated on the schema.
    for (const door of (room.doors ?? []).filter((d) => d.wallId === wall.id)) {
      const dh = (door as { height?: number }).height ?? 2100;
      const x0 = x + cursor + door.position;
      const x1 = x0 + door.width;
      const doorLayer = layerName(semanticLayerName(convention, 'door'), door.layerId, layers);
      pushLine(tags, doorLayer, x0, -y, x0, -(y + dh));
      pushLine(tags, doorLayer, x1, -y, x1, -(y + dh));
      pushLine(tags, doorLayer, x0, -(y + dh), x1, -(y + dh));
    }
    for (const win of (room.windows ?? []).filter((w) => w.wallId === wall.id)) {
      const wh = (win as { height?: number }).height ?? 1200;
      const sill = (win as { sill?: number }).sill ?? 900;
      const x0 = x + cursor + win.position;
      const x1 = x0 + win.width;
      const winLayer = layerName(semanticLayerName(convention, 'window'), win.layerId, layers);
      pushLine(tags, winLayer, x0, -(y + sill), x0, -(y + sill + wh));
      pushLine(tags, winLayer, x1, -(y + sill), x1, -(y + sill + wh));
      pushLine(tags, winLayer, x0, -(y + sill), x1, -(y + sill));
      pushLine(tags, winLayer, x0, -(y + sill + wh), x1, -(y + sill + wh));
    }
    cursor += wlen;
  }
  return cursor;
}

function roomPlanCentroid(room: Space): { x: number; y: number } | null {
  const bb = roomsBbox([room]);
  if (!Number.isFinite(bb.minX)) return null;
  return { x: (bb.minX + bb.maxX) / 2, y: (bb.minY + bb.maxY) / 2 };
}

function roomsBbox(rooms: Space[]): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const room of rooms) {
    for (const wall of room.walls) {
      minX = Math.min(minX, wall.start.x, wall.end.x);
      maxX = Math.max(maxX, wall.start.x, wall.end.x);
      minY = Math.min(minY, wall.start.y, wall.end.y);
      maxY = Math.max(maxY, wall.start.y, wall.end.y);
    }
  }
  if (!Number.isFinite(minX)) return { minX: 0, minY: 0, maxX: 1000, maxY: 1000 };
  return { minX, minY, maxX, maxY };
}

function headerSection(comment?: string): DxfTag[] {
  const tags: DxfTag[] = [
    [0, 'SECTION'],
    [2, 'HEADER'],
    [9, '$ACADVER'],
    [1, 'AC1009'],
    [9, '$INSUNITS'],
    [70, 4], // millimetres
  ];
  if (comment) {
    tags.push([9, '$COMMENT']);
    tags.push([1, sanitizeText(comment)]);
  }
  tags.push([0, 'ENDSEC']);
  return tags;
}

function tablesSection(layers: Layer[], convention: DxfLayerConvention): DxfTag[] {
  const builtin = builtInLayerRows(convention);
  const tags: DxfTag[] = [
    [0, 'SECTION'],
    [2, 'TABLES'],
    [0, 'TABLE'],
    [2, 'LAYER'],
    [70, layers.length + builtin.length],
  ];
  for (const { name, hex } of builtin) {
    pushLayer(tags, name, hex);
  }
  for (const l of layers) {
    pushLayer(tags, sanitizeName(l.name), l.color);
  }
  tags.push([0, 'ENDTAB']);
  tags.push([0, 'ENDSEC']);
  return tags;
}

function pushLayer(tags: DxfTag[], name: string, hex: string): void {
  tags.push([0, 'LAYER']);
  tags.push([2, name]);
  tags.push([70, 0]);
  tags.push([62, hexToAciColour(hex)]);
  tags.push([6, 'CONTINUOUS']);
}

function pushWall(tags: DxfTag[], layer: string, wall: Wall): void {
  const g = arcGeom(wall);
  if (g) {
    const sweep = arcLen(wall, g) / g.radius;
    const sign = wall.arc!.bulge > 0 ? -1 : 1;
    const bulge = Math.tan(sweep / 4) * sign;
    tags.push([0, 'LWPOLYLINE']);
    tags.push([8, layer]);
    tags.push([90, 2]);
    tags.push([70, 0]);
    tags.push([10, wall.start.x]);
    tags.push([20, -wall.start.y]);
    tags.push([42, Number(bulge.toFixed(6))]);
    tags.push([10, wall.end.x]);
    tags.push([20, -wall.end.y]);
    return;
  }
  pushLine(tags, layer, wall.start.x, -wall.start.y, wall.end.x, -wall.end.y);
}

function arcGeom(w: Wall): { centre: { x: number; y: number }; radius: number; startAngle: number; endAngle: number; ccw: boolean } | null {
  if (w.shape !== 'arc' || !w.arc || !Number.isFinite(w.arc.bulge) || w.arc.bulge === 0) return null;
  const dx = w.end.x - w.start.x;
  const dy = w.end.y - w.start.y;
  const chord = Math.hypot(dx, dy);
  if (chord === 0) return null;
  const sagitta = w.arc.bulge;
  const radius = (chord * chord + 4 * sagitta * sagitta) / (8 * Math.abs(sagitta));
  const mx = (w.start.x + w.end.x) / 2;
  const my = (w.start.y + w.end.y) / 2;
  const nx = -dy / chord;
  const ny = dx / chord;
  const dist = radius - Math.abs(sagitta);
  const sign = sagitta >= 0 ? -1 : 1;
  const centre = { x: mx + nx * dist * sign, y: my + ny * dist * sign };
  return {
    centre,
    radius,
    startAngle: Math.atan2(w.start.y - centre.y, w.start.x - centre.x),
    endAngle: Math.atan2(w.end.y - centre.y, w.end.x - centre.x),
    ccw: sagitta < 0,
  };
}

function arcLen(w: Wall, g: NonNullable<ReturnType<typeof arcGeom>>): number {
  let sweep = g.endAngle - g.startAngle;
  if (g.ccw && sweep < 0) sweep += 2 * Math.PI;
  if (!g.ccw && sweep > 0) sweep -= 2 * Math.PI;
  return g.radius * Math.abs(sweep);
}

function pointOnWall(w: Wall, d: number): { x: number; y: number } {
  const g = arcGeom(w);
  if (!g) {
    const dx = w.end.x - w.start.x;
    const dy = w.end.y - w.start.y;
    const len = Math.hypot(dx, dy) || 1;
    return { x: w.start.x + (dx / len) * d, y: w.start.y + (dy / len) * d };
  }
  const L = arcLen(w, g);
  const clamped = Math.max(0, Math.min(L, d));
  let a0 = g.startAngle;
  let a1 = g.endAngle;
  if (g.ccw && a1 < a0) a1 += 2 * Math.PI;
  if (!g.ccw && a1 > a0) a1 -= 2 * Math.PI;
  const a = a0 + (a1 - a0) * (clamped / L);
  return { x: g.centre.x + g.radius * Math.cos(a), y: g.centre.y + g.radius * Math.sin(a) };
}

function pushLine(tags: DxfTag[], layer: string, x1: number, y1: number, x2: number, y2: number): void {
  tags.push([0, 'LINE']);
  tags.push([8, layer]);
  tags.push([10, x1]);
  tags.push([20, y1]);
  tags.push([30, 0]);
  tags.push([11, x2]);
  tags.push([21, y2]);
  tags.push([31, 0]);
}

function pushText(tags: DxfTag[], layer: string, x: number, y: number, text: string): void {
  tags.push([0, 'TEXT']);
  tags.push([8, layer]);
  tags.push([10, x]);
  tags.push([20, y]);
  tags.push([30, 0]);
  tags.push([40, 80]); // text height in mm
  tags.push([1, sanitizeText(text)]);
}

function pushModuleRect(tags: DxfTag[], layer: string, m: Module): void {
  // Closed LWPOLYLINE oriented around the module footprint, rotated
  // about its local origin. Flipping y matches the wall orientation
  // (Lamna's plan-Y points down; CAD convention is Y-up).
  const rad = ((m.orientation ?? 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const corners: Array<[number, number]> = [
    [0, 0],
    [m.width, 0],
    [m.width, m.depth],
    [0, m.depth],
  ];
  tags.push([0, 'LWPOLYLINE']);
  tags.push([8, layer]);
  tags.push([90, corners.length]);
  tags.push([70, 1]); // closed
  for (const [lx, ly] of corners) {
    const wx = m.x + lx * cos - ly * sin;
    const wy = m.y + lx * sin + ly * cos;
    tags.push([10, wx]);
    tags.push([20, -wy]);
  }
}

function openingEndpoints(
  wall: Wall,
  position: number,
  width: number
): { x1: number; y1: number; x2: number; y2: number } {
  const a = pointOnWall(wall, position);
  const b = pointOnWall(wall, position + width);
  return { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
}

function distance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function mergedLayers(custom: Layer[]): Layer[] {
  const ids = new Set(custom.map((l) => l.id));
  const merged = [...custom];
  for (const def of DEFAULT_LAYERS) {
    if (!ids.has(def.id)) merged.push(def);
  }
  return merged;
}

function layerName(
  fallback: string,
  layerId: string | undefined,
  layers: Layer[],
  role?: DxfSemanticRole,
  useTags?: boolean
): string {
  if (layerId) {
    const l = layers.find((x) => x.id === layerId);
    if (l) return sanitizeName(l.name);
  }
  if (useTags && role) {
    const defaultId = SEMANTIC_DEFAULT_LAYER[role];
    const l = layers.find((x) => x.id === defaultId);
    if (l) return sanitizeName(l.name);
  }
  return fallback;
}

const SEMANTIC_DEFAULT_LAYER: Record<DxfSemanticRole, string> = {
  wall: 'layer-walls',
  door: 'layer-openings',
  window: 'layer-openings',
  cabinet: 'layer-modules',
  dim: 'layer-dims',
  notes: 'layer-notes',
  roomLabel: 'layer-notes',
};

function sanitizeName(name: string): string {
  // DXF layer names cannot contain certain characters; replace with `_`.
  return name.replace(/[<>/\\":;?*|=,'`]/g, '_').slice(0, 64);
}

function sanitizeText(s: string): string {
  // Keep text on one line — DXF strings would otherwise need MTEXT.
  return s.replace(/[\r\n]+/g, ' ').slice(0, 250);
}

function hexToAciColour(hex: string): number {
  // Map hex → nearest AutoCAD Color Index (ACI) using a tiny built-in
  // palette of common hues. ACI 7 (white/black) is the safe default.
  const mapping: Array<[string, number]> = [
    ['#1f2937', 7],
    ['#7c3aed', 211],
    ['#0e7490', 130],
    ['#dc2626', 1],
    ['#ea580c', 30],
    ['#facc15', 2],
    ['#0ea5e9', 5],
    ['#94a3b8', 8],
    ['#b45309', 30],
    ['#0369a1', 5],
    ['#64748b', 8],
    ['#15803d', 3],
  ];
  const lower = hex.toLowerCase();
  for (const [h, c] of mapping) if (h === lower) return c;
  return 7;
}
