import type { Wall, Module, Space } from '@lamna/types';
import { iterTags } from './format.js';
import { extractPanelManifest, manifestToCustomModule } from './panelManifest.js';

export interface ParsedDxf {
  /** Lines on a wall layer, ready to become Walls. */
  walls: Array<{ start: { x: number; y: number }; end: { x: number; y: number }; layer: string }>;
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
  textNotes: Array<{ layer: string; value: string }>;
  /** Layer names seen in the file (LAYER table or entity references). */
  layers: string[];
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
  };
  const layerSet = new Set<string>();

  const it = iterTags(text);
  let inEntities = false;
  let inLayerTable = false;
  let current: { type: string; tags: Array<{ code: number; value: string }> } | null = null;

  const flush = () => {
    if (!current) return;
    if (inEntities) handleEntity(current.type, current.tags, result, layerSet);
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

  if (type === 'TEXT') {
    const val = tags.find((t) => t.code === 1)?.value ?? '';
    if (val.trim()) {
      out.textNotes.push({ layer, value: val });
    }
    return;
  }

  if (type === 'MTEXT') {
    const chunks: string[] = [];
    for (const t of tags) {
      if (t.code === 1 || t.code === 3) chunks.push(t.value);
    }
    const val = chunks.join('');
    if (val.trim()) {
      out.textNotes.push({ layer, value: val });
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
    } else {
      out.strayLines.push({ x1: seg.start.x, y1: seg.start.y, x2: seg.end.x, y2: seg.end.y, layer });
    }
    return;
  }

  if (type === 'LWPOLYLINE') {
    const xs: number[] = [];
    const ys: number[] = [];
    for (const t of tags) {
      if (t.code === 10) xs.push(Number(t.value));
      if (t.code === 20) ys.push(Number(t.value));
    }
    if (xs.length < 3 || xs.length !== ys.length) return;
    const flipped = ys.map((y) => -y);
    const flags = numTag(tags, 70);
    const closed = flags !== null && (Math.floor(flags) & 1) === 1;
    if (closed && isSitePlotLayer(layer)) {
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
    if (isCabinetLayer(layer)) {
      out.modules.push({ x: minX, y: minY, width: maxX - minX, depth: maxY - minY, layer });
    }
    // Decompose polyline into per-edge stray lines so wall imports can
    // pick them up too when authors draw with polylines.
    for (let i = 0; i < xs.length; i += 1) {
      const next = (i + 1) % xs.length;
      const x1 = xs[i]!;
      const y1 = flipped[i]!;
      const x2 = xs[next]!;
      const y2 = flipped[next]!;
      if (isWallLayer(layer)) {
        out.walls.push({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, layer });
      }
    }
  }
}

function numTag(tags: Array<{ code: number; value: string }>, code: number): number | null {
  const t = tags.find((x) => x.code === code);
  if (!t) return null;
  const n = Number(t.value);
  return Number.isFinite(n) ? n : null;
}

const WALL_LAYER_PATTERNS = [/^lmn_walls$/i, /walls?/i];
const CABINET_LAYER_PATTERNS = [/^lmn_cabinets$/i, /cabinets?/i, /modules?/i];
const SITE_PLOT_LAYER_PATTERNS = [/^lmn_site$/i, /site|plot|boundary|parcel|property/i];

function isWallLayer(name: string): boolean {
  return WALL_LAYER_PATTERNS.some((p) => p.test(name));
}
function isCabinetLayer(name: string): boolean {
  return CABINET_LAYER_PATTERNS.some((p) => p.test(name));
}
function isSitePlotLayer(name: string): boolean {
  return SITE_PLOT_LAYER_PATTERNS.some((p) => p.test(name));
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
export function dxfToRoomPatch(parsed: ParsedDxf, opts: { wallHeight?: number; wallThickness?: number; idFactory: () => string }): {
  walls: Wall[];
  modules: Module[];
} {
  const walls: Wall[] = parsed.walls.map((w) => ({
    id: opts.idFactory(),
    start: w.start,
    end: w.end,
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
  return { walls, modules };
}

/**
 * Helper used by the server route: parses DXF and returns a fully formed
 * `Space` ready to be appended (or merged) into a Lamna design.
 */
export function dxfToSpace(text: string, opts: { name?: string; idFactory: () => string }): Space {
  const parsed = parseDxf(text);
  const { walls, modules } = dxfToRoomPatch(parsed, { idFactory: opts.idFactory });
  return {
    id: opts.idFactory(),
    name: opts.name ?? 'Imported',
    walls,
    modules,
  };
}
