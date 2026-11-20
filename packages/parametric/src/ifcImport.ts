/**
 * IFC import (WS-D-30, phase 2).
 *
 * Tiny ISO-10303-21 (STEP) parser tuned for the subset our `ifcExport.ts`
 * emits — the goal is **round-trip with ourselves first**, then accept
 * the same subset from Revit / ArchiCAD / Solibri so an architect can
 * hand off a building shell.
 *
 * What we extract:
 *  - `IFCWALLSTANDARDCASE`  → `Wall` (start/end derived from local placement + axis)
 *  - `IFCSLAB`              → reported via `slabs` (no Lamna `Floor` mapping yet)
 *  - `IFCDOOR`              → `Door`   placed against the nearest wall
 *  - `IFCWINDOW`            → `WindowOpening` placed against the nearest wall
 *  - `IFCFURNISHINGELEMENT` / `IFCFURNITURE` → `Module` (type='base' default)
 *
 * What we IGNORE on purpose: materials/styles, presentation, property sets
 * beyond `Pset_*Common`. They round-trip on export anyway and a CAD author
 * isn't relying on us to preserve their colour palette.
 *
 * The parser is intentionally regex-based — IFC files are huge but our
 * subset is line-oriented (`#42=IFCWALL(...);`) so a streaming line scan
 * gets us 90 % of the way without pulling in `web-ifc` (~6 MB WASM).
 * TASK-IFC-RT (full IFC4 WASM round-trip) stays open until that package is
 * vendored; do not claim web-ifc parity.
 */
import type { Door, Module, Wall, WindowOpening } from '@lamna/types';

export interface IfcImportResult {
  walls: Wall[];
  doors: Door[];
  windows: WindowOpening[];
  modules: Module[];
  /** Slabs are surfaced for diagnostics but not yet wired into `Floor`. */
  slabs: Array<{ id: string; name?: string; thicknessMm?: number; storeyId?: string }>;
  /** Phase-3 — IFCBUILDINGSTOREY → ordered floors with elevation (mm). */
  storeys: Array<{ id: string; name?: string; elevationMm: number }>;
  /** Phase-3 — IFCSPACE rooms with name, longName, area, and classification codes. */
  spaces: Array<{
    id: string;
    name?: string;
    longName?: string;
    storeyId?: string;
    classifications: string[];
  }>;
  /** Anything we recognised but couldn't fully map. Useful for round-trip diff. */
  unmapped: Array<{ entityId: number; type: string; reason: string }>;
  /** Header `FILE_NAME` originator string, when present. */
  source?: string;
}

interface StepEntity {
  id: number;
  type: string;
  /** Raw argument list (still STEP-encoded). */
  args: string;
}

const ENTITY_RE = /^#(\d+)\s*=\s*([A-Z0-9_]+)\s*\(([\s\S]*)\)\s*;$/;

function parseStepLines(src: string): { header: Record<string, string>; entities: Map<number, StepEntity> } {
  const entities = new Map<number, StepEntity>();
  const header: Record<string, string> = {};
  // Split on `;` followed by newline; collapse multi-line entities first.
  const lines = src
    .replace(/\r\n/g, '\n')
    .split(/;\s*\n/)
    .map((l) => l.trim() + ';')
    .filter((l) => l.length > 1);
  let inHeader = false;
  for (const raw of lines) {
    if (raw.startsWith('HEADER')) {
      inHeader = true;
      continue;
    }
    if (raw.startsWith('ENDSEC')) {
      inHeader = false;
      continue;
    }
    if (inHeader) {
      const m = raw.match(/^([A-Z_]+)\s*\(([\s\S]*)\)\s*;$/);
      if (m && m[1] && m[2]) header[m[1]] = m[2];
      continue;
    }
    const m = raw.match(ENTITY_RE);
    if (!m) continue;
    const id = Number(m[1]);
    const type = (m[2] ?? '').toUpperCase();
    const args = m[3] ?? '';
    if (Number.isFinite(id)) entities.set(id, { id, type, args });
  }
  return { header, entities };
}

/** Top-level argument splitter that respects STEP `(... )` and `'...'` nesting. */
function splitArgs(args: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let inStr = false;
  let buf = '';
  for (let i = 0; i < args.length; i++) {
    const c = args[i];
    if (inStr) {
      buf += c;
      if (c === "'" && args[i - 1] !== '\\') inStr = false;
      continue;
    }
    if (c === "'") {
      inStr = true;
      buf += c;
      continue;
    }
    if (c === '(') {
      depth++;
      buf += c;
      continue;
    }
    if (c === ')') {
      depth--;
      buf += c;
      continue;
    }
    if (c === ',' && depth === 0) {
      out.push(buf.trim());
      buf = '';
      continue;
    }
    buf += c;
  }
  if (buf.trim().length) out.push(buf.trim());
  return out;
}

function unquote(s: string | undefined): string | undefined {
  if (!s) return undefined;
  const t = s.trim();
  if (t === '$' || t === '*') return undefined;
  if (t.startsWith("'") && t.endsWith("'")) return t.slice(1, -1).replace(/\\'/g, "'");
  return t;
}

function refId(s: string | undefined): number | null {
  if (!s) return null;
  const m = s.trim().match(/^#(\d+)$/);
  return m && m[1] ? Number(m[1]) : null;
}

function parsePoint(ent: StepEntity | undefined): [number, number, number] | null {
  if (!ent || ent.type !== 'IFCCARTESIANPOINT') return null;
  const inner = ent.args.replace(/^\s*\(/, '').replace(/\)\s*$/, '');
  const nums = inner.split(',').map((s) => Number(s.trim()));
  if (nums.length < 2 || nums.some((n) => !Number.isFinite(n))) return null;
  // Lamna stores mm; IFC ships metres in our exporter.
  return [nums[0]! * 1000, nums[1]! * 1000, (nums[2] ?? 0) * 1000];
}

function placementOrigin(ent: StepEntity | undefined, ents: Map<number, StepEntity>): [number, number, number] | null {
  if (!ent) return null;
  if (ent.type === 'IFCLOCALPLACEMENT') {
    const args = splitArgs(ent.args);
    // args[1] is the relative IFCAXIS2PLACEMENT3D
    const ax = ents.get(refId(args[1]) ?? -1);
    return placementOrigin(ax, ents);
  }
  if (ent.type === 'IFCAXIS2PLACEMENT3D' || ent.type === 'IFCAXIS2PLACEMENT2D') {
    const args = splitArgs(ent.args);
    return parsePoint(ents.get(refId(args[0]) ?? -1));
  }
  return null;
}

function newId(prefix: string, n: number): string {
  return `${prefix}-${n.toString(36)}`;
}

/**
 * Parse an IFC4 STEP-21 file into a Lamna fragment. The result is meant
 * to be merged into an empty `DesignState` — caller wires up `floors[]`
 * and any global metadata.
 */
export function importIfc(source: string): IfcImportResult {
  const { header, entities } = parseStepLines(source);

  const result: IfcImportResult = {
    walls: [],
    doors: [],
    windows: [],
    modules: [],
    slabs: [],
    storeys: [],
    spaces: [],
    unmapped: [],
    source: header.FILE_NAME ? unquote(splitArgs(header.FILE_NAME)[0]) : undefined,
  };

  // Phase-3 — pre-pass A: storeys (IFCBUILDINGSTOREY). Sorted by elevation
  // so callers can map them to `floors[]` in order ground→roof.
  for (const ent of entities.values()) {
    if (ent.type !== 'IFCBUILDINGSTOREY') continue;
    const args = splitArgs(ent.args);
    const name = unquote(args[2]);
    const elev = Number(unquote(args[9])) || 0;
    result.storeys.push({
      id: newId('floor', ent.id),
      ...(name ? { name } : {}),
      elevationMm: elev * 1000,
    });
  }
  result.storeys.sort((a, b) => a.elevationMm - b.elevationMm);

  // Phase-3 — pre-pass B: classification refs. Walk IFCRELASSOCIATESCLASSIFICATION
  // to build subjectId → classificationCodes[] for spaces / walls.
  const classByObj = new Map<number, string[]>();
  for (const ent of entities.values()) {
    if (ent.type !== 'IFCRELASSOCIATESCLASSIFICATION') continue;
    const args = splitArgs(ent.args);
    const objList = (args[4] ?? '').replace(/^\(|\)$/g, '');
    const ref = ents(args[5], entities);
    let code: string | undefined;
    if (ref?.type === 'IFCCLASSIFICATIONREFERENCE') {
      const cArgs = splitArgs(ref.args);
      code = unquote(cArgs[1]) ?? unquote(cArgs[2]);
    }
    if (!code) continue;
    for (const tok of objList.split(',')) {
      const id = refId(tok);
      if (id == null) continue;
      const arr = classByObj.get(id) ?? [];
      arr.push(code);
      classByObj.set(id, arr);
    }
  }

  // Phase-3 — pre-pass C: parent-storey lookup via IFCRELCONTAINEDINSPATIALSTRUCTURE.
  const storeyByEntity = new Map<number, string>();
  for (const ent of entities.values()) {
    if (ent.type !== 'IFCRELCONTAINEDINSPATIALSTRUCTURE') continue;
    const args = splitArgs(ent.args);
    const childList = (args[4] ?? '').replace(/^\(|\)$/g, '');
    const parentRef = refId(args[5]);
    const parent = parentRef != null ? entities.get(parentRef) : undefined;
    if (parent?.type !== 'IFCBUILDINGSTOREY') continue;
    const storeyLamnaId = newId('floor', parent.id);
    for (const tok of childList.split(',')) {
      const id = refId(tok);
      if (id != null) storeyByEntity.set(id, storeyLamnaId);
    }
  }

  // First pass: walls (we need them in scope so doors / windows can snap).
  for (const ent of entities.values()) {
    if (ent.type === 'IFCWALLSTANDARDCASE' || ent.type === 'IFCWALL') {
      const args = splitArgs(ent.args);
      const name = unquote(args[2]) ?? `wall-${ent.id}`;
      const placement = ents(args[5], entities);
      const origin = placementOrigin(placement, entities) ?? [0, 0, 0];
      // Find associated extrusion to recover length + thickness.
      const repId = refId(args[6]);
      const swept = findFirstSweptSolid(repId, entities);
      const length = swept?.length ?? 1000;
      const thickness = swept?.thickness ?? 100;
      const height = swept?.height ?? 2400;
      const wall: Wall = {
        id: newId('w', ent.id),
        start: { x: origin[0], y: origin[1] },
        end: { x: origin[0] + length, y: origin[1] },
        height,
        thickness,
      };
      // Phase-3 — curved walls: when the swept profile is an arbitrary
      // closed profile whose outer curve is an IFCTRIMMEDCURVE on an
      // IFCCIRCLE, recover the bulge so the canvas can draw the arc.
      if (swept?.arcBulge && Number.isFinite(swept.arcBulge)) {
        wall.shape = 'arc';
        wall.arc = { bulge: swept.arcBulge };
      }
      // Tag with classification (IfcClassificationReference) when present.
      const cls = classByObj.get(ent.id);
      void cls; // walls don't carry classification yet, surfaced via spaces only
      result.walls.push(wall);
    } else if (ent.type === 'IFCSLAB') {
      const args = splitArgs(ent.args);
      const storeyId = storeyByEntity.get(ent.id);
      result.slabs.push({
        id: newId('s', ent.id),
        name: unquote(args[2]) ?? undefined,
        thicknessMm: undefined,
        ...(storeyId ? { storeyId } : {}),
      });
    } else if (ent.type === 'IFCSPACE') {
      const args = splitArgs(ent.args);
      const name = unquote(args[2]);
      const longName = unquote(args[7]);
      const storeyId = storeyByEntity.get(ent.id);
      result.spaces.push({
        id: newId('room', ent.id),
        ...(name ? { name } : {}),
        ...(longName ? { longName } : {}),
        ...(storeyId ? { storeyId } : {}),
        classifications: classByObj.get(ent.id) ?? [],
      });
    }
  }

  // Second pass: openings + furnishing.
  for (const ent of entities.values()) {
    if (ent.type === 'IFCDOOR') {
      const args = splitArgs(ent.args);
      const placement = ents(args[5], entities);
      const origin = placementOrigin(placement, entities);
      if (!origin) {
        result.unmapped.push({ entityId: ent.id, type: ent.type, reason: 'no placement' });
        continue;
      }
      const wall = nearestWall(result.walls, origin[0], origin[1]);
      if (!wall) {
        result.unmapped.push({ entityId: ent.id, type: ent.type, reason: 'no host wall' });
        continue;
      }
      // IfcDoor(GlobalId, OwnerHistory, Name, Description, ObjectType, ObjectPlacement,
      //         Representation, Tag, OverallHeight, OverallWidth, ...)
      const heightRaw = Number(unquote(args[8]));
      const widthRaw = Number(unquote(args[9]));
      const width = Number.isFinite(widthRaw) ? widthRaw : 0.9;
      const height = Number.isFinite(heightRaw) ? heightRaw : 2.1;
      result.doors.push({
        id: newId('d', ent.id),
        wallId: wall.id,
        position: distAlongWall(wall, origin[0], origin[1]),
        width: width * 1000,
        height: height * 1000,
      } as Door);
    } else if (ent.type === 'IFCWINDOW') {
      const args = splitArgs(ent.args);
      const placement = ents(args[5], entities);
      const origin = placementOrigin(placement, entities);
      if (!origin) {
        result.unmapped.push({ entityId: ent.id, type: ent.type, reason: 'no placement' });
        continue;
      }
      const wall = nearestWall(result.walls, origin[0], origin[1]);
      if (!wall) {
        result.unmapped.push({ entityId: ent.id, type: ent.type, reason: 'no host wall' });
        continue;
      }
      // IfcWindow(... OverallHeight, OverallWidth, ...)
      const heightRaw = Number(unquote(args[8]));
      const widthRaw = Number(unquote(args[9]));
      const width = Number.isFinite(widthRaw) ? widthRaw : 1.2;
      const height = Number.isFinite(heightRaw) ? heightRaw : 1.2;
      result.windows.push({
        id: newId('win', ent.id),
        wallId: wall.id,
        position: distAlongWall(wall, origin[0], origin[1]),
        width: width * 1000,
        height: height * 1000,
        sillHeight: 900,
      } as WindowOpening);
    } else if (ent.type === 'IFCFURNISHINGELEMENT' || ent.type === 'IFCFURNITURE') {
      const args = splitArgs(ent.args);
      const placement = ents(args[5], entities);
      const origin = placementOrigin(placement, entities);
      if (!origin) {
        result.unmapped.push({ entityId: ent.id, type: ent.type, reason: 'no placement' });
        continue;
      }
      result.modules.push({
        id: newId('m', ent.id),
        type: 'base',
        x: origin[0],
        y: origin[1],
        width: 600,
        height: 720,
        depth: 580,
        thick: 18,
        shelves: 1,
        drawers: 0,
        material: unquote(args[2]) ?? 'BWR Ply',
      } as Module);
    }
  }

  return result;
}

function ents(arg: string | undefined, m: Map<number, StepEntity>): StepEntity | undefined {
  const id = refId(arg);
  return id != null ? m.get(id) : undefined;
}

interface SweptDims {
  length?: number;
  thickness?: number;
  height?: number;
  /** Phase-3 — perpendicular bulge (mm) when the profile encodes a circular arc. */
  arcBulge?: number;
}

function findFirstSweptSolid(repId: number | null, ents: Map<number, StepEntity>): SweptDims | null {
  if (repId == null) return null;
  const shape = ents.get(repId);
  if (!shape) return null;
  for (const ent of ents.values()) {
    if (ent.type !== 'IFCEXTRUDEDAREASOLID') continue;
    const args = splitArgs(ent.args);
    const profileId = refId(args[0]);
    const depth = Number(args[3]);
    const profile = profileId != null ? ents.get(profileId) : undefined;
    if (profile?.type === 'IFCRECTANGLEPROFILEDEF') {
      // IfcRectangleProfileDef(ProfileType, ProfileName, Position, XDim, YDim)
      const pa = splitArgs(profile.args);
      const xDim = Number(pa[3]);
      const yDim = Number(pa[4]);
      return { length: xDim * 1000, thickness: yDim * 1000, height: depth * 1000 };
    }
    if (profile?.type === 'IFCARBITRARYCLOSEDPROFILEDEF') {
      const pa = splitArgs(profile.args);
      const outer = ents.get(refId(pa[2]) ?? -1);
      const arc = recoverArc(outer, ents);
      if (arc) {
        return {
          length: arc.chordLen * 1000,
          thickness: 100,
          height: depth * 1000,
          arcBulge: arc.bulgeMm,
        };
      }
    }
  }
  return null;
}

/**
 * Phase-3 — recover (chord length, perpendicular bulge) for a curved wall
 * whose outer boundary is a single IFCTRIMMEDCURVE on an IFCCIRCLE. The
 * bulge convention matches `WallSchema.arc.bulge` (mm, signed apex offset
 * from chord midpoint). Anything richer (composite curves, splines) is
 * surfaced via `unmapped[]` — out of scope for our straight-then-arc model.
 */
function recoverArc(
  outer: StepEntity | undefined,
  ents: Map<number, StepEntity>
): { chordLen: number; bulgeMm: number } | null {
  if (!outer) return null;
  const trimmed =
    outer.type === 'IFCTRIMMEDCURVE'
      ? outer
      : outer.type === 'IFCCOMPOSITECURVE'
        ? findFirstTrimmedSegment(outer, ents)
        : null;
  if (!trimmed) return null;
  const ta = splitArgs(trimmed.args);
  const basis = ents.get(refId(ta[0]) ?? -1);
  if (basis?.type !== 'IFCCIRCLE') return null;
  const ba = splitArgs(basis.args);
  const radius = Number(ba[1]);
  if (!Number.isFinite(radius) || radius <= 0) return null;
  const t1 = parseTrimParam(ta[1]);
  const t2 = parseTrimParam(ta[2]);
  if (t1 == null || t2 == null) return null;
  const sweepRad = ((t2 - t1) * Math.PI) / 180;
  const chord = 2 * radius * Math.sin(Math.abs(sweepRad) / 2);
  const sagitta = radius - radius * Math.cos(Math.abs(sweepRad) / 2);
  return {
    chordLen: chord,
    bulgeMm: Math.sign(sweepRad || 1) * sagitta * 1000,
  };
}

function findFirstTrimmedSegment(
  composite: StepEntity,
  ents: Map<number, StepEntity>
): StepEntity | null {
  const segListRaw = (splitArgs(composite.args)[0] ?? '').replace(/^\(|\)$/g, '');
  for (const tok of segListRaw.split(',')) {
    const segId = refId(tok);
    const seg = segId != null ? ents.get(segId) : undefined;
    if (seg?.type !== 'IFCCOMPOSITECURVESEGMENT') continue;
    const inner = ents.get(refId(splitArgs(seg.args)[2]) ?? -1);
    if (inner?.type === 'IFCTRIMMEDCURVE') return inner;
  }
  return null;
}

function parseTrimParam(s: string | undefined): number | null {
  if (!s) return null;
  const m = s.match(/IFCPARAMETERVALUE\s*\(\s*([0-9eE+\-.]+)\s*\)/i);
  if (m && m[1]) return Number(m[1]);
  const n = Number(s.replace(/^\(|\)$/g, ''));
  return Number.isFinite(n) ? n : null;
}

function nearestWall(walls: Wall[], x: number, y: number): Wall | null {
  let best: { w: Wall; d: number } | null = null;
  for (const w of walls) {
    const d = distancePointToSegment(x, y, w.start.x, w.start.y, w.end.x, w.end.y);
    if (!best || d < best.d) best = { w, d };
  }
  // Snap only if reasonably close (<= 250 mm).
  return best && best.d <= 250 ? best.w : null;
}

function distancePointToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function distAlongWall(w: Wall, px: number, py: number): number {
  const dx = w.end.x - w.start.x;
  const dy = w.end.y - w.start.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return 0;
  const t = ((px - w.start.x) * dx + (py - w.start.y) * dy) / len2;
  return Math.max(0, Math.min(1, t)) * Math.sqrt(len2);
}
