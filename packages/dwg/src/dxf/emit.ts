import { buildApplianceSchedule, catalogFurnitureOutline, drawingSetoutDatum } from '@lamna/parametric';
import type { DesignState, Layer, Space, Wall } from '@lamna/types';
import { DEFAULT_LAYERS } from '@lamna/types';
import { collectAllUniqueRooms, lightSetout, projectElevationFeatures, projectModuleToWall, drawingWallIndices, wallLetter, firstDrawingGeometryIssue, floorTileSetout, draftHatchSegments, drawingRoomsWithVisibleDrafts, leaderNoteLayout, angularDimensionGeometry, draftArcSweep, draftPlanPoints, dimensionEndpoints, drawingUnitLabel, drawingUnitNumbers, issuedStockName, modulePlanCenter, matchesCutoutTemplate, modulePlanOutline, templateCutoutPath, wallLength, wallPointAtDistance } from '@lamna/parametric';
import { encodeTags, type DxfTag } from './format.js';
import { formatDxfExportLengthMmCompact, type DxfDisplayLengthUnit } from './exportDisplayLength.js';
import {
  builtInLayerRows,
  semanticLayerName,
  type DxfLayerConvention,
  type DxfSemanticRole,
} from './layerConvention.js';

export type { DxfDisplayLengthUnit } from './exportDisplayLength.js';

export class InvalidDrawingOpening extends Error {}

function checkDrawingGeometry(rooms: Space[]) {
  const issue = firstDrawingGeometryIssue(rooms);
  if (issue) throw new InvalidDrawingOpening(issue);
}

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
  const rooms = drawingRoomsWithVisibleDrafts(options.rooms ?? state.rooms ?? [], state);
  const numberingRooms = collectAllUniqueRooms(state);
  checkDrawingGeometry(rooms);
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
    for (const column of room.columns ?? []) {
      const layer = tagLayer('wall', undefined);
      const corners = [
        [column.x, column.y],
        [column.x + column.width, column.y],
        [column.x + column.width, column.y + column.depth],
        [column.x, column.y + column.depth],
      ];
      for (let i = 0; i < corners.length; i++) {
        const from = corners[i]!;
        const to = corners[(i + 1) % corners.length]!;
        pushLine(entityTags, layer, from[0]!, -from[1]!, to[0]!, -to[1]!);
      }
    }
    for (const door of room.doors ?? []) {
      if (door.hidden) continue;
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
      if (win.hidden) continue;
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
      pushWorktops(entityTags, room, convention);
      pushPlanModules(entityTags, room, layers, convention, 0, 0, useLayerNamesAsTags);
    }
    if (includeDimensions) {
      pushDimensions(entityTags, room, layers, convention, dimLabelUnit, useLayerNamesAsTags);
    }
    pushLights(entityTags, room, numberingRooms, convention, 0, 0);
    pushFurniture(entityTags, room, numberingRooms, convention, 0, 0);
    pushDrafts(entityTags, room, layers, convention, useLayerNamesAsTags);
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
  const rooms = drawingRoomsWithVisibleDrafts(state.rooms ?? [], state);
  checkDrawingGeometry(rooms);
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
  emitRoomsTo(entityTags, rooms, collectAllUniqueRooms(state), layers, 0, 0, convention, labelUnit);

  // ----- ELEVATIONS sheet (translated below plan) ------------------
  const margin = 1500;
  const defaultHeight = (state as { wallHeight?: number }).wallHeight ?? 2700;
  const height = rooms.reduce((highest, room) => room.walls.reduce(
    (h, wall) => Math.max(h, wall.partialHeight?.top ?? wall.height ?? defaultHeight), highest), 0);
  const elevationY = -planBbox.maxY - margin - height;
  let elevationCursor = planBbox.minX;
  pushText(entityTags, notesLayer, planBbox.minX, elevationY + height + 400, 'ELEVATIONS');
  for (const room of rooms) {
    const stripWidth = emitElevationStrip(
      entityTags,
      room,
      layers,
      elevationCursor,
      elevationY,
      defaultHeight,
      convention
    );
    pushText(
      entityTags,
      notesLayer,
      elevationCursor,
      elevationY + height + 120,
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
    const numbers = drawingUnitNumbers(room);
    for (const m of room.modules) {
      const mark = drawingUnitLabel(numbers.get(m.id)!) + (m.hidden ? ' (hidden)' : '');
      const label = `${mark} | ${m.type} ${formatDxfExportLengthMmCompact(m.width, labelUnit)}×${formatDxfExportLengthMmCompact(
        m.depth,
        labelUnit
      )}×${formatDxfExportLengthMmCompact(m.height, labelUnit)} ${issuedStockName(m)} | Qty ${m.orderQuantity ?? 1}`;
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
  numberingRooms: Space[],
  layers: Layer[],
  tx: number,
  ty: number,
  convention: DxfLayerConvention,
  labelUnit: DxfDisplayLengthUnit
): void {
  for (const room of rooms) {
    pushWorktops(tags, room, convention, tx, ty);
    for (const wall of room.walls) {
      pushWall(tags, layerName(semanticLayerName(convention, 'wall'), wall.layerId, layers), wall, tx, ty);
    }
    for (const column of room.columns ?? []) {
      const layer = layerName(semanticLayerName(convention, 'wall'), undefined, layers);
      const corners = [
        [column.x, column.y],
        [column.x + column.width, column.y],
        [column.x + column.width, column.y + column.depth],
        [column.x, column.y + column.depth],
      ];
      for (let i = 0; i < corners.length; i++) {
        const from = corners[i]!;
        const to = corners[(i + 1) % corners.length]!;
        pushLine(tags, layer, tx + from[0]!, -(ty + from[1]!), tx + to[0]!, -(ty + to[1]!));
      }
    }
    for (const door of room.doors ?? []) {
      if (door.hidden) continue;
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
      if (win.hidden) continue;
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
    pushPlanModules(tags, room, layers, convention, tx, ty);
    pushDrafts(tags, room, layers, convention, false, tx, ty);
    pushLights(tags, room, numberingRooms, convention, tx, ty);
    pushFurniture(tags, room, numberingRooms, convention, tx, ty);
    pushDimensions(tags, room, layers, convention, labelUnit, false, tx, ty);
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
  defaultHeight: number,
  convention: DxfLayerConvention
): number {
  const numbers = drawingUnitNumbers(room);
  const wallIndices = drawingWallIndices(room.walls);
  const markLayer = semanticLayerName(convention, 'unitMark');
  const notesLayer = semanticLayerName(convention, 'notes');
  let cursor = 0;
  for (const wall of room.walls) {
    const wlen = wallLength(wall);
    if (wlen < 1) continue;
    const wallLayer = layerName(semanticLayerName(convention, 'wall'), wall.layerId, layers);
    const bottom = y + (wall.partialHeight?.bottom ?? 0);
    const top = y + (wall.partialHeight?.top ?? wall.height ?? defaultHeight);
    // Floor + ceiling baseline + verticals.
    pushLine(tags, wallLayer, x + cursor, bottom, x + cursor + wlen, bottom);
    pushLine(tags, wallLayer, x + cursor, top, x + cursor + wlen, top);
    pushLine(tags, wallLayer, x + cursor, bottom, x + cursor, top);
    pushLine(tags, wallLayer, x + cursor + wlen, bottom, x + cursor + wlen, top);
    // Door / window slits — height defaults if not stated on the schema.
    for (const door of (room.doors ?? []).filter((d) => !d.hidden && d.wallId === wall.id)) {
      const dh = (door as { height?: number }).height ?? 2100;
      const x0 = x + cursor + door.position;
      const x1 = x0 + door.width;
      const doorLayer = layerName(semanticLayerName(convention, 'door'), door.layerId, layers);
      pushLine(tags, doorLayer, x0, y, x0, y + dh);
      pushLine(tags, doorLayer, x1, y, x1, y + dh);
      pushLine(tags, doorLayer, x0, y + dh, x1, y + dh);
    }
    for (const win of (room.windows ?? []).filter((w) => !w.hidden && w.wallId === wall.id)) {
      const wh = (win as { height?: number }).height ?? 1200;
      const sill = win.sillHeight ?? (win as { sill?: number }).sill ?? 900;
      const x0 = x + cursor + win.position;
      const x1 = x0 + win.width;
      const winLayer = layerName(semanticLayerName(convention, 'window'), win.layerId, layers);
      pushLine(tags, winLayer, x0, y + sill, x0, y + sill + wh);
      pushLine(tags, winLayer, x1, y + sill, x1, y + sill + wh);
      pushLine(tags, winLayer, x0, y + sill, x1, y + sill);
      pushLine(tags, winLayer, x0, y + sill + wh, x1, y + sill + wh);
    }
    const originX = x + cursor;
    pushText(tags, notesLayer, originX, bottom - 180, 'Wall ' + wallLetter(wallIndices.get(wall.id)!));
    const projectedIds = new Set<string>();
    for (const feature of projectElevationFeatures(room, wall)) {
      if (!feature.moduleId || feature.kind === 'opening') continue;
      projectedIds.add(feature.moduleId);
      const internal = feature.kind === 'panel' && feature.role !== 'shutter' && feature.role !== 'drawer-front';
      const layer = semanticLayerName(convention, internal ? 'cabinetInterior' : 'cabinet');
      const { x: left, z, w, h } = feature;
      const path = feature.path ?? [[left,z], [left+w,z], [left+w,z+h], [left,z+h]];
      const closed = !feature.path || feature.kind === 'inlay';
      for (let i = 0; i < (closed ? path.length : path.length - 1); i++) {
        const from = path[i]!, to = path[(i + 1) % path.length]!;
        pushLine(tags, layer, originX + from[0]!, y + from[1]!, originX + to[0]!, y + to[1]!);
      }
    }
    for (const mod of room.modules) {
      if (!projectedIds.has(mod.id) || mod.type === 'massing') continue;
      const box = projectModuleToWall(mod, wall);
      if (!box) continue;
      const cx = originX + box.x + box.w / 2, cy = y + box.z + box.h / 2;
      pushText(tags, markLayer, cx, cy, drawingUnitLabel(numbers.get(mod.id)!));
      tags.push([72, 1], [73, 2], [11, cx], [21, cy], [31, 0]);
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

function pushWall(tags: DxfTag[], layer: string, wall: Wall, tx = 0, ty = 0): void {
  const chord = Math.hypot(wall.end.x - wall.start.x, wall.end.y - wall.start.y);
  if (wall.shape === 'arc' && wall.arc?.bulge && chord) {
    const bulge = -2 * wall.arc.bulge / chord;
    pushPlanPath(tags, layer, [{ ...wall.start, bulge }, wall.end], false, tx, ty);
  } else {
    pushLine(tags, layer, tx + wall.start.x, -(ty + wall.start.y), tx + wall.end.x, -(ty + wall.end.y));
  }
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

function pushPlanPath(tags: DxfTag[], layer: string, points: Array<{ x: number; y: number; bulge?: number }>, closed: boolean, tx = 0, ty = 0) {
  if (points.length < (closed ? 3 : 2)) return;
  // R12 POLYLINE with vertices. Reflecting plan Y reverses every arc's sweep.
  tags.push([0, 'POLYLINE'], [8, layer], [66, 1], [10, 0], [20, 0], [30, 0], [70, closed ? 1 : 0]);
  for (const p of points) {
    tags.push([0, 'VERTEX'], [8, layer], [10, p.x + tx], [20, -(p.y + ty)], [30, 0]);
    // Bulge is a dimensionless ratio. Rounding it like a millimetre coordinate changes the radius.
    if (p.bulge) tags.push([42, String(-p.bulge)]);
  }
  tags.push([0, 'SEQEND'], [8, layer]);
}

/** One slab for the operator, in drawing coordinates and millimetres. */
export function emitWorktopDxf(room: Space, top: NonNullable<Space['worktops']>[number], issue: string): string {
  const tags: DxfTag[] = [[0, 'SECTION'], [2, 'ENTITIES']];
  pushWorktops(tags, { ...room, worktops: [top] }, 'lamna');
  return encodeTags(headerSection(issue)) + encodeTags(tablesSection([], 'lamna')) +
    encodeTags([...tags, [0, 'ENDSEC'], [0, 'EOF']]);
}

function pushWorktops(tags: DxfTag[], room: Space, convention: DxfLayerConvention, tx = 0, ty = 0) {
  for (const top of room.worktops ?? []) {
    if (top.hidden) continue;
    pushPlanPath(tags, semanticLayerName(convention, 'worktop'), top.polygon, true, tx, ty);
    const sources = room.modules.filter(m => m.worktopCutout && top.sourceModuleIds?.includes(m.id));
    for (const ring of top.cutouts ?? []) {
      const match = sources.find(m => matchesCutoutTemplate(ring, m));
      pushPlanPath(tags, semanticLayerName(convention, 'cutout'), match ? templateCutoutPath(match) : ring, true, tx, ty);
    }
  }
}

function pushPlanModules(tags: DxfTag[], room: Space, layers: Layer[], convention: DxfLayerConvention, tx = 0, ty = 0, useTags = false) {
  const numbers = drawingUnitNumbers(room);
  const labelLayer = layerName(semanticLayerName(convention, 'unitMark'), undefined, layers, 'unitMark', useTags);
  const labels: Array<{ x: number; y: number; halfWidth: number }> = [];
  for (const mod of room.modules) {
    if (mod.hidden) continue;
    const layer = layerName(semanticLayerName(convention, 'cabinet'), mod.layerId, layers, 'cabinet', useTags);
    pushPlanPath(tags, layer, modulePlanOutline(mod), true, tx, ty);
    if (mod.type === 'massing') continue;
    const label = drawingUnitLabel(numbers.get(mod.id)!);
    const centre = modulePlanCenter(mod);
    const x = centre.x + tx, y = -(centre.y + ty);
    const halfWidth = label.length * 40;
    let labelY = y;
    // Stacked wall and base units often share a footprint. Reserve a separate text line.
    while (labels.some(other => Math.abs(other.x - x) < other.halfWidth + halfWidth &&
      Math.abs(other.y - labelY) < 120)) labelY += 140;
    if (labelY !== y) pushLine(tags, labelLayer, x, y, x, labelY - 45);
    pushText(tags, labelLayer, x, labelY, label);
    tags.push([72, 1], [73, 2], [11, x], [21, labelY], [31, 0]);
    labels.push({ x, y: labelY, halfWidth });
  }
}

function openingEndpoints(
  wall: Wall,
  position: number,
  width: number
): { x1: number; y1: number; x2: number; y2: number } {
  const a = wallPointAtDistance(wall, position);
  const b = wallPointAtDistance(wall, position + width);
  return { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
}

function pushDrafts(tags: DxfTag[], room: Space, layers: Layer[], convention: DxfLayerConvention, useTags: boolean, tx = 0, ty = 0) {
  const tileLayer = semanticLayerName(convention, 'tiling');
  for (const tile of room.floorTilings ?? []) {
    if (tile.hidden) continue;
    const layout = floorTileSetout(tile);
    pushPlanPath(tags,tileLayer,tile.polygon,true,tx,ty);
    for (const [a,b] of layout.lines) pushLine(tags,tileLayer,a.x+tx,-(a.y+ty),b.x+tx,-(b.y+ty));
    const p = tile.polygon[0]!;
    pushText(tags,tileLayer,p.x+tx,-(p.y+ty)+100,layout.spec);
    pushText(tags,tileLayer,p.x+tx,-(p.y+ty)+200,layout.detail);
  }
  for (const d of room.drafts ?? []) {
    if (d.hidden) continue;
    const layer = layerName(semanticLayerName(convention, 'notes'), d.layerId, layers, 'notes', useTags);
    if (d.kind === 'line') pushLine(tags, layer, d.start.x + tx, -(d.start.y + ty), d.end.x + tx, -(d.end.y + ty));
    else if (d.kind === 'polyline' || d.kind === 'spline') {
      pushPlanPath(tags, layer, draftPlanPoints(d), !!d.closed, tx, ty);
      if (d.kind === 'polyline') for (const [a,b] of draftHatchSegments(d)) {
        pushLine(tags, layer, a.x+tx, -(a.y+ty), b.x+tx, -(b.y+ty));
      }
    }
    else {
      const sweep = d.kind === 'arc' ? draftArcSweep(d) : 360;
      if (!sweep) continue;
      tags.push([0, sweep === 360 ? 'CIRCLE' : 'ARC'], [8, layer], [10, d.center.x + tx], [20, -(d.center.y + ty)], [40, d.radius]);
      if (d.kind === 'arc' && sweep < 360) {
        // Reflect the sweep into CAD Y-up and exchange endpoints for DXF's CCW arc.
        const reflected = (a: number) => ((-a % 360) + 360) % 360;
        tags.push([50, reflected(d.endAngle)], [51, reflected(d.startAngle)]);
      }
    }
  }
}

function pushSetoutDatum(tags: DxfTag[], room: Space, layer: string, mark: 'P0' | 'D', tx: number, ty: number) {
  const { datum, datumName } = drawingSetoutDatum(room);
  const originX = datum.x + tx, originY = -(datum.y + ty);
  pushLine(tags, layer, originX - 70, originY, originX + 70, originY);
  pushLine(tags, layer, originX, originY - 70, originX, originY + 70);
  pushText(tags, layer, originX + 90, originY + (mark === 'D' ? -120 : 100), mark + ' ' + datumName + ' / schedule +X right, +Y down');
}

function pushFurniture(tags: DxfTag[], room: Space, allRooms: Space[], convention: DxfLayerConvention, tx: number, ty: number) {
  if (!room.decor?.length) return;
  const layer = semanticLayerName(convention, 'furniture');
  pushSetoutDatum(tags, room, layer, 'P0', tx, ty);
  const instances = new Map((room.decor ?? []).map(item => [item.id, item]));
  const labels: { x: number; y: number; width: number }[] = [];
  for (const row of buildApplianceSchedule([room], allRooms)) {
    const outline = catalogFurnitureOutline(instances.get(row.decorId)!);
    pushPlanPath(tags, layer, outline, true, tx, ty);
    const x = row.xMm + tx, y = -(row.yMm + ty);
    pushLine(tags, layer, x - 35, y, x + 35, y);
    pushLine(tags, layer, x, y - 35, x, y + 35);
    const text = row.tag + ' Z=' + row.zMm + ' mm';
    const width = text.length * 64;
    let labelY = y + 70;
    while (labels.some(label => x < label.x + label.width && x + width > label.x && Math.abs(label.y - labelY) < 125)) labelY += 130;
    if (labelY !== y + 70) pushLine(tags, layer, x, y, x, labelY - 15);
    pushText(tags, layer, x, labelY, text);
    labels.push({ x, y: labelY, width });
  }
}

function pushLights(tags: DxfTag[], room: Space, allRooms: Space[], convention: DxfLayerConvention, tx: number, ty: number) {
  const layer = semanticLayerName(convention, 'lighting');
  const { fixtures } = lightSetout(room, allRooms);
  if (fixtures.length) pushSetoutDatum(tags, room, layer, 'D', tx, ty);
  for (const { fixture: f, tag, halfWidth: w, halfHeight: h, linear } of fixtures) {
    const x = f.x + tx, y = -(f.y + ty);
    if (linear) pushPlanPath(tags, layer, [{ x: f.x - w, y: f.y - h }, { x: f.x + w, y: f.y - h },
      { x: f.x + w, y: f.y + h }, { x: f.x - w, y: f.y + h }], true, tx, ty);
    else tags.push([0, 'CIRCLE'], [8, layer], [10, x], [20, y], [40, w]);
    pushLine(tags, layer, x - 45, y, x + 45, y);
    pushLine(tags, layer, x, y - 45, x, y + 45);
    pushText(tags, layer, x + w + 65, y, tag + ' ' + f.kind + ' Z=' + f.z + ' mm');
  }
}

function pushDimensions(tags: DxfTag[], room: Space, layers: Layer[], convention: DxfLayerConvention,
  unit: DxfDisplayLengthUnit, useTags = false, tx = 0, ty = 0) {
  for (const dim of room.dimensions ?? []) {
    const line = dimensionEndpoints(dim);
    if (dim.hidden || !line) continue;
    const layer = layerName(semanticLayerName(convention, 'dim'), dim.layerId, layers, 'dim', useTags);
    const x1 = line.start.x + tx, y1 = -(line.start.y + ty);
    const x2 = line.end.x + tx, y2 = -(line.end.y + ty);
    if (dim.offset !== 0) {
      pushLine(tags, layer, dim.start.x + tx, -(dim.start.y + ty), x1, y1);
      pushLine(tags, layer, dim.end.x + tx, -(dim.end.y + ty), x2, y2);
    }
    pushLine(tags, layer, x1, y1, x2, y2);
    const x = (x1 + x2) / 2, y = (y1 + y2) / 2 + 45;
    pushText(tags, layer, x, y, dim.label ?? formatDxfExportLengthMmCompact(line.length, unit));
    tags.push([72, 1], [11, x], [21, y], [31, 0]);
  }
  for (const note of room.leaders ?? []) {
    if (note.hidden) continue;
    const layer = layerName(semanticLayerName(convention, 'notes'), note.layerId, layers, 'notes', useTags);
    const { left, right, lines, box } = leaderNoteLayout(note);
    pushLine(tags, layer, note.anchor.x + tx, -(note.anchor.y + ty), note.textPos.x + tx, -(note.textPos.y + ty));
    pushPlanPath(tags, layer, [note.anchor, left, right], true, tx, ty);
    pushPlanPath(tags, layer, [box, { x: box.x + box.width, y: box.y },
      { x: box.x + box.width, y: box.y + box.height }, { x: box.x, y: box.y + box.height }], true, tx, ty);
    lines.forEach((line, i) => pushText(tags, layer, note.textPos.x + tx, -(note.textPos.y + 30 + 132 * i + ty), line));
  }
  for (const dim of room.angularDims ?? []) {
    if (dim.hidden) continue;
    const { arc, labelPoint, text, defined, sweep } = angularDimensionGeometry(dim);
    if (!defined) continue;
    const layer = layerName(semanticLayerName(convention, 'dim'), undefined, layers, 'dim', useTags);
    const x = dim.vertex.x + tx, y = -(dim.vertex.y + ty);
    for (const leg of [dim.from, dim.to]) pushLine(tags, layer, x, y, leg.x + tx, -(leg.y + ty));
    if (sweep > 0) {
      const reflected = (angle: number) => ((-angle % 360) + 360) % 360;
      tags.push([0, 'ARC'], [8, layer], [10, x], [20, y], [40, arc.radius],
        [50, reflected(arc.endAngle)], [51, reflected(arc.startAngle)]);
    }
    pushText(tags, layer, labelPoint.x + tx, -(labelPoint.y + ty), text.replace(/°/g, '%%d'));
  }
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
  cabinetInterior: 'layer-modules',
  unitMark: 'layer-notes',
  lighting: 'layer-notes',
  furniture: 'layer-modules',
  tiling: 'layer-notes',
  worktop: 'layer-modules',
  cutout: 'layer-modules',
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
