import type { Dimension, DraftEntity, Module, Space, Wall } from '@lamna/types';
import { iterTags } from './format.js';
import { extractPanelManifest, manifestToCustomModule } from './panelManifest.js';

export interface ParsedDxf {
  /** Lines on a wall layer, ready to become Walls. */
  walls: Array<Pick<Wall, 'start' | 'end' | 'shape' | 'arc'> & { layer: string }>;
  /** Closed polylines on a cabinet layer, projected to AABB. */
  modules: Array<{ x: number; y: number; width: number; depth: number; layer: string }>;
  /** Generic stray lines that didn't match a known Lamna layer. */
  strayLines: Array<{ x1: number; y1: number; x2: number; y2: number; layer: string }>;
  /**
   * Closed LWPOLYLINE rings on site/plot-style layers (mm, Y flipped like
   * other DXF entities). Used for `DesignState.world.plotPolygon`.
   */
  plotPolylines: Array<{ layer: string; points: Array<{ x: number; y: number }> }>;
  /** TEXT / MTEXT bodies (used for `LAMNA_PANEL_MANIFEST` JSON). */
  textNotes: Array<{ layer: string; value: string; x?: number; y?: number }>;
  /** Layer names seen in the file (LAYER table or entity references). */
  layers: string[];
  /**
   * LINE entities on dimension layers before pairing with TEXT.
   * Cleared after {@link finalizeDimensionHints} runs inside `parseDxf`.
   */
  dimSegments: Array<{ start: { x: number; y: number }; end: { x: number; y: number }; layer: string }>;
  /** Import hints → `Space.dimensions` (start/end in plan mm). */
  dimensionHints: Array<{ start: { x: number; y: number }; end: { x: number; y: number }; label?: string }>;
  /** Solid / pattern hatch boundaries (plan mm). */
  hatchLoops: Array<{ layer: string; points: Array<{ x: number; y: number }> }>;
  /** Entities the reader does not convert. The designer sees these instead of a silent drop. */
  unsupported: Array<{ type: string; layer: string }>;
  /** DXF $INSUNITS. Lamna treats coordinates as millimetres either way. */
  unitAssumption: string;
}

/**
 * Parse an ASCII DXF text into a small intermediate that
 * `dxfToDesignPatch` can map onto Lamna's schema. We intentionally
 * understand only the entities Lamna emits (LINE, LWPOLYLINE), so the
 * reader stays robust against the long-tail of CAD entities the file
 * may contain — anything we don't recognise is dropped.
 */
export function parseDxf(text: string): ParsedDxf {
  const result: ParsedDxf = {
    walls: [],
    modules: [],
    strayLines: [],
    plotPolylines: [],
    textNotes: [],
    layers: [],
    dimSegments: [],
    dimensionHints: [],
    hatchLoops: [],
    unsupported: [],
    unitAssumption: dxfUnitAssumption(text),
  };
  const layerSet = new Set<string>();

  const it = iterTags(text);
  let inEntities = false;
  let inLayerTable = false;
  let current: { type: string; tags: Array<{ code: number; value: string }> } | null = null;
  let polyline: Array<{ code: number; value: string }> | null = null;

  const flush = () => {
    if (!current) return;
    if (inEntities) {
      if (current.type === 'POLYLINE') {
        polyline = current.tags.filter(t => t.code === 8 || t.code === 70);
      } else if (polyline && current.type === 'VERTEX') {
        polyline.push(...current.tags.filter(t => t.code === 10 || t.code === 20 || t.code === 42));
      } else if (polyline && current.type === 'SEQEND') {
        handleEntity('LWPOLYLINE', polyline, result, layerSet);
        polyline = null;
      } else {
        polyline = null;
        handleEntity(current.type, current.tags, result, layerSet);
      }
    }
    if (inLayerTable && current.type === 'LAYER') {
      const name = current.tags.find((t) => t.code === 2)?.value;
      if (name) layerSet.add(name);
    }
    current = null;
  };

  for (const tag of it) {
    if (tag.code === 0) {
      flush();
      const v = tag.value.toUpperCase();
      if (v === 'SECTION') {
        current = { type: v, tags: [] };
        continue;
      }
      if (v === 'ENDSEC') {
        inEntities = false;
        inLayerTable = false;
        continue;
      }
      if (v === 'TABLE') {
        current = { type: v, tags: [] };
        continue;
      }
      if (v === 'ENDTAB') {
        inLayerTable = false;
        continue;
      }
      // Otherwise this is the start of a new entity within ENTITIES, or a
      // table row inside TABLES (e.g. LAYER inside LAYER table).
      current = { type: v, tags: [] };
      continue;
    }
    // group code != 0 — append to whatever we're building.
    if (!current) continue;
    current.tags.push(tag);
    // Watch for SECTION / TABLE start markers.
    if (current.type === 'SECTION' && tag.code === 2) {
      const name = tag.value.toUpperCase();
      inEntities = name === 'ENTITIES';
      // Reset current so the SECTION header itself doesn't leak as an entity.
      current = null;
      continue;
    }
    if (current.type === 'TABLE' && tag.code === 2) {
      inLayerTable = tag.value.toUpperCase() === 'LAYER';
      current = null;
      continue;
    }
  }
  flush();

  result.layers = [...layerSet];
  finalizeDimensionHints(result);
  return result;
}

function handleEntity(
  type: string,
  tags: Array<{ code: number; value: string }>,
  out: ParsedDxf,
  layerSet: Set<string>
): void {
  const layer = tags.find((t) => t.code === 8)?.value ?? '0';
  layerSet.add(layer);
  if (!SUPPORTED_DXF.has(type)) {
    out.unsupported.push({ type, layer });
    return;
  }

  if (type === 'TEXT') {
    const val = tags.find((t) => t.code === 1)?.value ?? '';
    const x = numTag(tags, 10);
    const y = numTag(tags, 20);
    if (val.trim()) {
      const note: { layer: string; value: string; x?: number; y?: number } = { layer, value: val };
      if (x !== null && y !== null) {
        note.x = x;
        note.y = -y;
      }
      out.textNotes.push(note);
    }
    return;
  }

  if (type === 'MTEXT') {
    const chunks: string[] = [];
    for (const t of tags) {
      if (t.code === 1 || t.code === 3) chunks.push(t.value);
    }
    const val = chunks.join('');
    const x = numTag(tags, 10);
    const y = numTag(tags, 20);
    if (val.trim()) {
      const note: { layer: string; value: string; x?: number; y?: number } = { layer, value: val };
      if (x !== null && y !== null) {
        note.x = x;
        note.y = -y;
      }
      out.textNotes.push(note);
    }
    return;
  }

  if (type === 'HATCH') {
    const xs: number[] = [];
    const ys: number[] = [];
    for (let i = 0; i < tags.length; i += 1) {
      const t = tags[i];
      if (t?.code === 10) {
        const x = Number(t.value);
        const t20 = tags[i + 1];
        if (t20?.code === 20) {
          const y = Number(t20.value);
          if (Number.isFinite(x) && Number.isFinite(y)) {
            xs.push(x);
            ys.push(-y);
          }
        }
      }
    }
    if (xs.length >= 3 && xs.length === ys.length) {
      const points = xs.map((x, i) => ({ x, y: ys[i]! }));
      out.hatchLoops.push({ layer, points });
    }
    return;
  }

  if (type === 'LINE') {
    const x1 = numTag(tags, 10);
    const y1 = numTag(tags, 20);
    const x2 = numTag(tags, 11);
    const y2 = numTag(tags, 21);
    if (x1 === null || y1 === null || x2 === null || y2 === null) return;
    // Flip Y back: emitter inverts Y on export.
    const seg = { start: { x: x1, y: -y1 }, end: { x: x2, y: -y2 }, layer };
    if (isWallLayer(layer)) {
      out.walls.push(seg);
    } else if (isDimLayer(layer)) {
      out.dimSegments.push({ start: seg.start, end: seg.end, layer });
    } else {
      out.strayLines.push({ x1: seg.start.x, y1: seg.start.y, x2: seg.end.x, y2: seg.end.y, layer });
    }
    return;
  }

  if (type === 'LWPOLYLINE') {
    const bulges: number[] = [];
    const xs: number[] = [];
    const ys: number[] = [];
    for (const t of tags) {
      if (t.code === 10) xs.push(Number(t.value));
      if (t.code === 20) ys.push(Number(t.value));
      if (t.code === 42 && xs.length) bulges[xs.length - 1] = Number(t.value);
    }
    if (xs.length < 2 || xs.length !== ys.length) return;
    const flipped = ys.map((y) => -y);
    const flags = numTag(tags, 70);
    const closed = flags !== null && (Math.floor(flags) & 1) === 1;
    if (closed && xs.length >= 3 && isSitePlotLayer(layer)) {
      const points = xs.map((x, i) => {
        const y = flipped[i]!;
        return { x: +x, y: y || 0 };
      });
      out.plotPolylines.push({ layer, points });
    }
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...flipped);
    const maxY = Math.max(...flipped);
    if (xs.length >= 3 && isCabinetLayer(layer)) {
      out.modules.push({ x: minX, y: minY, width: maxX - minX, depth: maxY - minY, layer });
    }
    // Decompose polyline into per-edge stray lines so wall imports can
    // pick them up too when authors draw with polylines.
    for (let i = 0; i < (closed ? xs.length : xs.length - 1); i += 1) {
      const next = (i + 1) % xs.length;
      const x1 = xs[i]!;
      const y1 = flipped[i]!;
      const x2 = xs[next]!;
      const y2 = flipped[next]!;
      if (isWallLayer(layer)) {
        const sagitta = (bulges[i] ?? 0) * Math.hypot(x2 - x1, y2 - y1) / 2;
        out.walls.push({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, layer,
          ...(sagitta && Number.isFinite(sagitta) ? { shape: 'arc' as const, arc: { bulge: sagitta } } : {}) });
      }
    }
  }
}

function finalizeDimensionHints(out: ParsedDxf): void {
  out.dimensionHints = [];
  const textsDim = out.textNotes.filter((t) => isDimLayer(t.layer) && t.x != null && t.y != null && t.value);
  const textsAny = out.textNotes.filter((t) => t.x != null && t.y != null && t.value);
  const pool = textsDim.length > 0 ? textsDim : textsAny;
  for (const seg of out.dimSegments) {
    const mid = { x: (seg.start.x + seg.end.x) / 2, y: (seg.start.y + seg.end.y) / 2 };
    let best: (typeof out.textNotes)[0] | undefined;
    let bestD = 1e12;
    for (const t of pool) {
      const d = Math.hypot((t.x ?? 0) - mid.x, (t.y ?? 0) - mid.y);
      if (d < bestD) {
        bestD = d;
        best = t;
      }
    }
    const label = best && bestD < 2000 ? best.value.slice(0, 60) : undefined;
    out.dimensionHints.push({ start: seg.start, end: seg.end, label });
  }
  out.dimSegments = [];
}

const SUPPORTED_DXF = new Set(['TEXT', 'MTEXT', 'HATCH', 'LINE', 'LWPOLYLINE']);

/** Group 70 under $INSUNITS. 4 is millimetres. Missing or other values stay visible. */
export function dxfUnitAssumption(text: string): string {
  const match = text.match(/\$INSUNITS[\s\S]{0,80}?\n\s*70\s*\n\s*(\d+)/);
  if (!match) return 'No $INSUNITS header. Coordinates are treated as millimetres.';
  if (match[1] === '4') return 'Coordinates are millimetres ($INSUNITS 4).';
  return `$INSUNITS ${match[1]} is not millimetres. Coordinates are still treated as millimetres.`;
}

function numTag(tags: Array<{ code: number; value: string }>, code: number): number | null {
  const t = tags.find((x) => x.code === code);
  if (!t) return null;
  const n = Number(t.value);
  return Number.isFinite(n) ? n : null;
}

const WALL_LAYER_PATTERNS = [/^lmn_walls$/i, /^a-wall$/i, /walls?/i];
const CABINET_LAYER_PATTERNS = [/^lmn_cabinets$/i, /^a-furn$/i, /cabinets?/i, /modules?/i];
const SITE_PLOT_LAYER_PATTERNS = [/^lmn_site$/i, /site|plot|boundary|parcel|property/i];
const DIM_LAYER_PATTERNS = [/^lmn_dims$/i, /^a-dims$/i, /_dims$/i, /dimension/i, /\bdim\b/i];

function isWallLayer(name: string): boolean {
  return WALL_LAYER_PATTERNS.some((p) => p.test(name));
}
function isCabinetLayer(name: string): boolean {
  return CABINET_LAYER_PATTERNS.some((p) => p.test(name));
}
function isSitePlotLayer(name: string): boolean {
  return SITE_PLOT_LAYER_PATTERNS.some((p) => p.test(name));
}
function isDimLayer(name: string): boolean {
  return DIM_LAYER_PATTERNS.some((p) => p.test(name));
}

/** First closed site/plot polyline from a parse (DXF units = mm). */
export function firstSitePlotPolygon(parsed: ParsedDxf): Array<{ x: number; y: number }> | null {
  const p = parsed.plotPolylines[0];
  return p && p.points.length >= 3 ? p.points : null;
}

/**
 * Convert a parsed DXF into a partial Lamna design state slice. The
 * caller is expected to merge the resulting walls/modules into the
 * target room — we intentionally do not invent a room id here so the
 * caller controls naming + history.
 */
export function dxfToRoomPatch(
  parsed: ParsedDxf,
  opts: { wallHeight?: number; wallThickness?: number; idFactory: () => string }
): {
  walls: Wall[];
  modules: Module[];
  dimensions: Dimension[];
  drafts: DraftEntity[];
} {
  const walls: Wall[] = parsed.walls.map((w) => ({
    id: opts.idFactory(),
    start: w.start,
    end: w.end,
    ...(w.shape === 'arc' ? { shape: w.shape, arc: w.arc } : {}),
    height: opts.wallHeight ?? 2700,
    thickness: opts.wallThickness ?? 100,
  }));

  const manifest = extractPanelManifest(parsed.textNotes);
  let modules: Module[];
  if (manifest) {
    modules = [manifestToCustomModule(manifest, opts.idFactory)];
  } else {
    modules = parsed.modules.map((m) => ({
      id: opts.idFactory(),
      type: 'base' as const,
      x: m.x,
      y: m.y,
      width: m.width,
      depth: m.depth,
      height: 720,
      thick: 18,
      shelves: 1,
      drawers: 0,
      material: 'mdf-18',
      orientation: 0,
    }));
  }

  const dimensions: Dimension[] = parsed.dimensionHints.map((d) => ({
    id: opts.idFactory(),
    start: d.start,
    end: d.end,
    label: d.label,
  }));

  const drafts: DraftEntity[] = parsed.hatchLoops.map((h) => ({
    kind: 'polyline' as const,
    id: opts.idFactory(),
    points: h.points,
    closed: true,
    hatch: { pattern: 'sand' as const, color: '#cbd5e1' },
    color: '#64748b',
  }));

  return { walls, modules, dimensions, drafts };
}

/**
 * Helper used by the server route: parses DXF and returns a fully formed
 * `Space` ready to be appended (or merged) into a Lamna design.
 */
export function dxfToSpace(text: string, opts: { name?: string; idFactory: () => string }): Space {
  const parsed = parseDxf(text);
  const { walls, modules, dimensions, drafts } = dxfToRoomPatch(parsed, { idFactory: opts.idFactory });
  return {
    id: opts.idFactory(),
    name: opts.name ?? 'Imported',
    walls,
    modules,
    ...(dimensions.length > 0 ? { dimensions } : {}),
    ...(drafts.length > 0 ? { drafts } : {}),
  };
}
