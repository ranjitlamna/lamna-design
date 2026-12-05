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
 * gets us 90 % of the way. The designer bundle does not load web-ifc.
 * tests/3d-engine/ifc-roundtrip.test.ts opens the same STEP file in web-ifc.
 */
import { lCornerPlanPoints } from './carcassConstruction.js';
import { closestPointOnWall } from './arcs.js';
import { withDefaultDoorLever } from './openingSetout.js';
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

function parseDirection(ent: StepEntity | undefined): [number, number] | null {
  if (!ent || ent.type !== 'IFCDIRECTION') return null;
  const inner = ent.args.replace(/^\s*\(/, '').replace(/\)\s*$/, '');
  const nums = inner.split(',').map((s) => Number(s.trim()));
  if (nums.length < 2 || nums.some((n) => !Number.isFinite(n))) return null;
  const x = nums[0]!;
  const y = nums[1]!;
  const len = Math.hypot(x, y);
  if (len < 1e-9) return null;
  return [x / len, y / len];
}

function placementFrame(
  ent: StepEntity | undefined,
  ents: Map<number, StepEntity>,
  visited = new Set<number>(),
): { origin: [number, number, number]; x: [number, number] } | null {
  if (!ent || visited.has(ent.id)) return null;
  if (ent.type === 'IFCLOCALPLACEMENT') {
    visited.add(ent.id);
    const args = splitArgs(ent.args);
    const local = placementFrame(ents.get(refId(args[1]) ?? -1), ents, visited);
    const parentId = refId(args[0]);
    if (!local || parentId == null) return local;
    const parent = placementFrame(ents.get(parentId), ents, visited);
    if (!parent) return null;
    const [c, s] = parent.x;
    return { origin: [
      parent.origin[0] + c * local.origin[0] - s * local.origin[1],
      parent.origin[1] + s * local.origin[0] + c * local.origin[1],
      parent.origin[2] + local.origin[2],
    ], x: [c * local.x[0] - s * local.x[1], s * local.x[0] + c * local.x[1]] };
  }
  if (ent.type === 'IFCAXIS2PLACEMENT3D' || ent.type === 'IFCAXIS2PLACEMENT2D') {
    const args = splitArgs(ent.args);
    const origin = parsePoint(ents.get(refId(args[0]) ?? -1));
    if (!origin) return null;
    const direction = ent.type === 'IFCAXIS2PLACEMENT2D' ? args[1] : args[2];
    const axis = parseDirection(ents.get(refId(direction) ?? -1));
    return { origin, x: axis ?? [1, 0] };
  }
  return null;
}

function placementOrigin(ent: StepEntity | undefined, ents: Map<number, StepEntity>): [number, number, number] | null {
  return placementFrame(ent, ents)?.origin ?? null;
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
      const frame = placementFrame(placement, entities);
      const origin = frame?.origin ?? [0, 0, 0];
      const axisX = frame?.x[0] ?? 1;
      const axisY = frame?.x[1] ?? 0;
      // Find associated extrusion to recover length + thickness.
      const repId = refId(args[6]);
      const swept = findFirstSweptSolid(repId, entities);
      const length = swept?.length ?? 1000;
      const thickness = swept?.thickness ?? 100;
      const height = swept?.height ?? 2400;
      const half = swept?.centered ? length / 2 : 0;
      const wall: Wall = {
        id: newId('w', ent.id),
        start: { x: origin[0] - axisX * half, y: origin[1] - axisY * half },
        end: { x: origin[0] - axisX * half + axisX * length, y: origin[1] - axisY * half + axisY * length },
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

  // Explicit host relations take precedence at wall junctions and on stacked floors.
  const voidHost = new Map<number, number>();
  const fillVoid = new Map<number, number>();
  for (const relation of entities.values()) {
    if (relation.type !== 'IFCRELVOIDSELEMENT' && relation.type !== 'IFCRELFILLSELEMENT') continue;
    const args = splitArgs(relation.args);
    const parent = refId(args[4]), child = refId(args[5]);
    if (parent != null && child != null) (relation.type === 'IFCRELVOIDSELEMENT' ? voidHost : fillVoid).set(child, parent);
  }
  const wallById = new Map(result.walls.map(wall => [wall.id, wall]));
  const exportedByLamna = header.FILE_NAME?.includes("'lamna-design'");

  // Second pass: openings + furnishing.
  for (const ent of entities.values()) {
    if (ent.type === 'IFCDOOR' || ent.type === 'IFCWINDOW') {
      const door = ent.type === 'IFCDOOR';
      const args = splitArgs(ent.args);
      const placement = ents(args[5], entities);
      const origin = placementOrigin(placement, entities);
      if (!origin) {
        result.unmapped.push({ entityId: ent.id, type: ent.type, reason: 'no placement' });
        continue;
      }
      const hostId = voidHost.get(fillVoid.get(ent.id) ?? -1);
      const wall = (hostId == null ? null : wallById.get(newId('w', hostId))) ?? nearestWall(result.walls, origin[0], origin[1]);
      if (!wall) {
        result.unmapped.push({ entityId: ent.id, type: ent.type, reason: 'no host wall' });
        continue;
      }
      const legacy = exportedByLamna && args[8] === '$' && Number(args[10]) > 0;
      const height = (Number(args[legacy ? 9 : 8]) || (door ? 2.1 : 1.2)) * 1000;
      const width = (Number(args[legacy ? 10 : 9]) || (door ? 0.9 : 1.2)) * 1000;
      const projected = closestPointOnWall(wall, { x: origin[0], y: origin[1] });
      const position = Math.max(0, projected.offsetAlong - (exportedByLamna ? width / 2 : 0));
      const opening = { wallId: wall.id, position, width, height };
      if (door) result.doors.push(withDefaultDoorLever({ ...opening, id: newId('d', ent.id) }));
      else {
        const host = hostId == null ? undefined : entities.get(hostId);
        const hostPlacement = host ? ents(splitArgs(host.args)[5], entities) : undefined;
        const hostZ = placementOrigin(hostPlacement, entities)?.[2] ?? 0;
        result.windows.push({ ...opening, id: newId('win', ent.id), sillHeight: Math.max(0, origin[2] - hostZ - (legacy ? height / 2 : 0)) });
      }
    } else if (ent.type === 'IFCFURNISHINGELEMENT' || ent.type === 'IFCFURNITURE') {
      const args = splitArgs(ent.args);
      const placement = ents(args[5], entities);
      const frame = placementFrame(placement, entities);
      if (!frame) {
        result.unmapped.push({ entityId: ent.id, type: ent.type, reason: 'no placement' });
        continue;
      }
      const swept = findFirstSweptSolid(refId(args[6]), entities);
      const catalogItemId = unquote(args[4]) ?? undefined;
      const corner = swept?.outline ? matchCornerOutline(swept.outline, catalogItemId) : null;
      const mapped = corner ?? (swept?.profileCenter && swept.length && swept.thickness && swept.height ?
        { width: swept.length, depth: swept.thickness, origin: [swept.profileCenter[0] - swept.length / 2, swept.profileCenter[1] - swept.thickness / 2] } : null);
      const width = mapped?.width ?? 600, depth = mapped?.depth ?? 580, height = mapped ? swept!.height! : 720;
      const [c, s] = frame.x;
      const [dx, dy] = mapped ? [mapped.origin[0]!, mapped.origin[1]!] : [0, 0];
      if (!mapped) result.unmapped.push({ entityId: ent.id, type: ent.type, reason: 'Non-rectangular furnishing represented by a placeholder cabinet' });
      const label = unquote(args[2]) ?? '';
      const kind = /^(base|wall|corner|open|custom) /.exec(label)?.[1] as Module['type'] | undefined;
      result.modules.push({
        id: newId('m', ent.id),
        type: kind ?? (corner ? 'corner' : 'base'),
        ...(corner ? { catalogItemId } : {}),
        x: frame.origin[0] + c * dx - s * dy,
        y: frame.origin[1] + s * dx + c * dy,
        orientation: (Math.atan2(s, c) * 180 / Math.PI + 360) % 360,
        ...(frame.origin[2] >= 0 ? { mountBottomMm: frame.origin[2] } : {}),
        width, height, depth,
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

/** Confirm the catalogue footprint against all vertices before assigning a parametric SKU. */
function matchCornerOutline(points: number[][], catalogItemId: string | undefined) {
  if (!catalogItemId || points.length !== 7) return null;
  const near = (a: number, b: number) => Math.abs(a - b) < 0.11;
  if (!near(points[0]![0]!, points[6]![0]!) || !near(points[0]![1]!, points[6]![1]!)) return null;
  const xs = points.map(p => p[0]!), ys = points.map(p => p[1]!);
  const left = Math.min(...xs), top = Math.min(...ys);
  const width = Math.max(...xs) - left, spanY = Math.max(...ys) - top;
  const leg = Math.min(...ys.filter(y => y > top + 1)) - top;
  for (const depth of near(width, spanY) ? [spanY, leg] : [spanY]) {
    const coords = lCornerPlanPoints({ catalogItemId, width, depth });
    if (!coords) continue;
    for (const direction of [1, -1]) for (let start = 0; start < 6; start++) {
      const matches = points.slice(0, 6).every(([x,y], i) => {
        const j = (start + i * direction + 6) % 6;
        return near(x! - left, coords[2*j]!) && near(y! - top, coords[2*j+1]!);
      });
      if (matches) return { width, depth, origin: [left, top] };
    }
  }
  return null;
}

interface SweptDims {
  outline?: number[][];
  length?: number;
  thickness?: number;
  height?: number;
  /** Profile origin sits at (-XDim/2, -YDim/2), so the placement is the wall midpoint. */
  centered?: boolean;
  profileCenter?: [number, number];
  /** Phase-3 — perpendicular bulge (mm) when the profile encodes a circular arc. */
  arcBulge?: number;
}

function rectangleCentered(profile: StepEntity, ents: Map<number, StepEntity>, xDimM: number, yDimM: number): boolean {
  const pa = splitArgs(profile.args);
  const pos = ents.get(refId(pa[2]) ?? -1);
  if (!pos || pos.type !== 'IFCAXIS2PLACEMENT2D') return false;
  const origin = parsePoint(ents.get(refId(splitArgs(pos.args)[0]) ?? -1));
  if (!origin) return false;
  if (Math.abs(origin[0]) < 0.01 && Math.abs(origin[1]) < 0.01) return true;
  return Math.abs(origin[0] + (xDimM * 1000) / 2) < 5 && Math.abs(origin[1] + (yDimM * 1000) / 2) < 5;
}

function sweptDimsOf(ent: StepEntity, ents: Map<number, StepEntity>): SweptDims | null {
  if (ent.type !== 'IFCEXTRUDEDAREASOLID') return null;
  const args = splitArgs(ent.args);
  const profile = ents.get(refId(args[0]) ?? -1);
  const depth = Number(args[3]);
  if (!profile) return null;
  if (profile.type === 'IFCRECTANGLEPROFILEDEF') {
    const pa = splitArgs(profile.args);
    const xDim = Number(pa[3]);
    const yDim = Number(pa[4]);
    return {
      length: xDim * 1000,
      thickness: yDim * 1000,
      height: depth * 1000,
      centered: rectangleCentered(profile, ents, xDim, yDim),
      profileCenter: (placementFrame(ents.get(refId(pa[2]) ?? -1), ents)?.origin.slice(0, 2) as [number, number] | undefined) ?? [0, 0],
    };
  }
  if (profile.type === 'IFCARBITRARYCLOSEDPROFILEDEF') {
    const pa = splitArgs(profile.args);
    const outer = ents.get(refId(pa[2]) ?? -1);
    if (outer?.type === 'IFCPOLYLINE') {
      const points = [...outer.args.matchAll(/#(\d+)/g)].map(m => parsePoint(ents.get(Number(m[1]))));
      if (points.length === 7 && points.every((p): p is [number,number,number] => p !== null)) {
        return { outline: points, height: depth * 1000 };
      }
    }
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
  return null;
}

function findFirstSweptSolid(repId: number | null, ents: Map<number, StepEntity>): SweptDims | null {
  if (repId == null) return null;
  const seen = new Set<number>();
  const walk = (id: number): SweptDims | null => {
    if (seen.has(id)) return null;
    seen.add(id);
    const ent = ents.get(id);
    if (!ent) return null;
    const direct = sweptDimsOf(ent, ents);
    if (direct) return direct;
    for (const match of ent.args.matchAll(/#(\d+)/g)) {
      const hit = walk(Number(match[1]));
      if (hit) return hit;
    }
    return null;
  };
  return walk(repId);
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

