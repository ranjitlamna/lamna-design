import polygonClipping, { type Pair } from 'polygon-clipping';
import earcut from 'earcut';
import { laminateSampleUv } from './materialAppearance.js';
import type {
  CutlistRow,
  Module,
  PanelDefinition,
  PanelSample,
  Point2D,
  ShutterFaceDesign,
  ShutterFaceRegion,
} from '@lamna/types';
import { normalizeOutline, type PanelShape } from './panelShape.js';

export type ResolvedShutterPanel = {
  id: string;
  kind: 'panel' | 'inlay';
  cutSeparately?: boolean;
  stockMaterial?: string;
  finishId?: string;
  depthMm: number;
  polyMm: [number, number][];
};

export type ResolvedShutterGroove = {
  id: string;
  widthMm: number;
  depthMm: number;
  centerlineMm: [number, number][];
  holeMm: [number, number][];
  lengthMm: number;
};

export type ShutterFaceResolved = {
  panels: ResolvedShutterPanel[];
  grooves: ResolvedShutterGroove[];
  holesMm: [number, number][][];
};

function uvToMm(p: Point2D, widthMm: number, heightMm: number): [number, number] {
  return [p.x * widthMm, p.y * heightMm];
}

function polylineLength(pts: [number, number][]): number {
  let n = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    n += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return n;
}

function expandCenterline(line: [number, number][], widthMm: number): [number, number][] {
  if (line.length < 2) return [];
  const half = widthMm / 2;
  const left: [number, number][] = [];
  const right: [number, number][] = [];
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i]!;
    const b = line[i + 1]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-6) continue;
    const nx = (-(b[1] - a[1]) / len) * half;
    const ny = ((b[0] - a[0]) / len) * half;
    if (i === 0) {
      left.push([a[0] + nx, a[1] + ny]);
      right.push([a[0] - nx, a[1] - ny]);
    }
    left.push([b[0] + nx, b[1] + ny]);
    right.push([b[0] - nx, b[1] - ny]);
  }
  return [...left, ...right.reverse()];
}


/** 2×2 shaker split with crossing H + V groove centerlines. */
export function classicalShakerFace(grooveWidthMm = 6): ShutterFaceDesign {
  return {
    grooveWidthMm,
    regions: [
      { id: 'p-bl', kind: 'panel', cutSeparately: false, poly: [{ x: 0, y: 0 }, { x: 0.5, y: 0 }, { x: 0.5, y: 0.5 }, { x: 0, y: 0.5 }] },
      { id: 'p-br', kind: 'panel', cutSeparately: false, poly: [{ x: 0.5, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 0.5 }, { x: 0.5, y: 0.5 }] },
      { id: 'p-tl', kind: 'panel', cutSeparately: false, poly: [{ x: 0, y: 0.5 }, { x: 0.5, y: 0.5 }, { x: 0.5, y: 1 }, { x: 0, y: 1 }] },
      { id: 'p-tr', kind: 'panel', cutSeparately: false, poly: [{ x: 0.5, y: 0.5 }, { x: 1, y: 0.5 }, { x: 1, y: 1 }, { x: 0.5, y: 1 }] },
      { id: 'g-h', kind: 'groove', poly: [{ x: 0, y: 0.5 }, { x: 1, y: 0.5 }] },
      { id: 'g-v', kind: 'groove', poly: [{ x: 0.5, y: 0 }, { x: 0.5, y: 1 }] },
    ],
  };
}

/** Stopped vertical routes for a solid slab. Centres scale with the panel. */
export function verticalGrooveFace(widthMm: number): ShutterFaceDesign {
  const count = Math.max(2, Math.min(24, Math.floor(widthMm / 30) - 1));
  return {
    grooveWidthMm: 5,
    regions: Array.from({ length: count }, (_, index) => {
      const x = (index + 1) / (count + 1);
      return { id: `g-v-${index + 1}`, kind: 'groove', depthMm: 3, poly: [{ x, y: .035 }, { x, y: .965 }] };
    }),
  };
}

export function resolveShutterFace(
  design: ShutterFaceDesign,
  widthMm: number,
  heightMm: number
): ShutterFaceResolved {
  const grooveW = design.grooveWidthMm ?? 6;
  const panels: ResolvedShutterPanel[] = [];
  const grooves: ResolvedShutterGroove[] = [];
  for (const region of design.regions) {
    const depth = region.depthMm ?? Math.min(6, grooveW);
    if (region.kind === 'groove') {
      const centerlineMm = region.poly.map((p) => uvToMm(p, widthMm, heightMm));
      const holeMm = expandCenterline(centerlineMm, grooveW);
      grooves.push({
        id: region.id,
        widthMm: grooveW,
        depthMm: depth,
        centerlineMm,
        holeMm,
        lengthMm: polylineLength(centerlineMm),
      });
      continue;
    }
    panels.push({
      id: region.id,
      kind: region.kind === 'inlay' ? 'inlay' : 'panel',
      finishId: region.finishId,
      cutSeparately: region.cutSeparately,
      stockMaterial: region.stockMaterial,
      depthMm: depth,
      polyMm: region.poly.map((p) => uvToMm(p, widthMm, heightMm)),
    });
  }
  return { panels, grooves, holesMm: grooves.map((g) => g.holeMm).filter((h) => h.length >= 3) };
}

export function grooveRouteLengthsMm(resolved: ShutterFaceResolved): number[] {
  return resolved.grooves.map((g) => Math.round(g.lengthMm));
}

type ShutterStock = { width: number; length: number; thick: number; shutterFace?: ShutterFaceResolved };

function activeGrooves(solid: ShutterStock) {
  return solid.shutterFace?.grooves.filter(g => g.widthMm > 0 && g.depthMm > 0 && g.holeMm.length >= 3) ?? [];
}

/** Manifold cutter in panel-local, unit-box coordinates (front is +Z). */
export interface ShutterRouterBit { vertices: [number, number, number][]; faces: number[][] }

function triangulateRings(rings: Pair[][]) {
  const points: Pair[] = [];
  const holes: number[] = [];
  for (const ring of rings) {
    if (points.length) holes.push(points.length);
    points.push(...ring);
  }
  return { points, index: earcut(points.flat(), holes) };
}

export function shutterRouteCutters(solid: ShutterStock): ShutterRouterBit[] {
  if (Math.min(solid.width, solid.length, solid.thick) <= 0) return [];
  return activeGrooves(solid).flatMap(g => polygonClipping.union([g.holeMm]).map(polygon => {
    const rings = polygon.map(r => r.slice(0, -1));
    const { points, index: tris } = triangulateRings(rings);
    const count = points.length;
    const depth = g.depthMm >= solid.thick ? solid.thick + 1 : g.depthMm;
    const vertices = [.5 + 1 / solid.thick, .5 - depth / solid.thick].flatMap(z =>
      points.map(([x, y]): [number, number, number] => [x / solid.width - .5, y / solid.length - .5, z]));
    const faces: number[][] = [];
    for (let i = 0; i < tris.length; i += 3) {
      const [a, b, c] = [tris[i]!, tris[i+1]!, tris[i+2]!];
      faces.push([a,b,c], [a+count,c+count,b+count]);
    }
    let start = 0;
    for (const ring of rings) {
      for (let j = 0; j < ring.length; j++) {
        const a = start+j, b = start+(j+1)%ring.length;
        faces.push([a,a+count,b+count,b]);
      }
      start += ring.length;
    }
    return { vertices, faces };
  }));
}

/** Visible finish polygons in panel-local metres, shared by the viewport and HD export. */
export function shutterFaceSurfaces(solid: ShutterStock, hostMaterial: string, sample?: PanelSample['outer']) {
  if (!solid.shutterFace) return [];
  const cuts = activeGrooves(solid).map(g => [g.holeMm]);
  function surface(id: string, rings: Pair[][], material: string, offsetMm: number) {
    const { points: polygon, index } = triangulateRings(rings);
    if (!index.length) return [];
    const positions = polygon.flatMap(([x, y]) => [(x - solid.width / 2) / 1000,
      (y - solid.length / 2) / 1000, (solid.thick / 2 + offsetMm) / 1000]);
    const uv = polygon.flatMap(([x, y]) => {
      if (!sample || material !== hostMaterial) return [x / solid.width, y / solid.length];
      return laminateSampleUv(x - solid.width / 2, y - solid.length / 2, sample);
    });
    return [{ id, material, geometry: { positions, index, uv } }];
  }
  return solid.shutterFace.panels.flatMap(p => {
    if (p.polyMm.length < 3) return [];
    const material = p.finishId ?? hostMaterial;
    if (cuts.length && p.kind === 'panel' && material === hostMaterial) return [];
    const pieces = cuts.length ? polygonClipping.difference([p.polyMm], ...cuts).map(poly => poly.map(r => r.slice(0,-1))) : [[p.polyMm]];
    return pieces.flatMap((piece, i) => surface(i ? p.id + '-' + i : p.id, piece, material, p.kind === 'inlay' ? .55 : .35));
  });
}

export function shutterFaceToShape(resolved: ShutterFaceResolved): PanelShape | undefined {
  if (!resolved.holesMm.length) return undefined;
  return { kind: 'rect', holesMm: resolved.holesMm };
}

export function shutterFaceMachiningInfo(resolved: ShutterFaceResolved): string {
  if (!resolved.grooves.length) return '';
  const dados = resolved.grooves.flatMap(g => g.centerlineMm.slice(1).flatMap((b, i) => {
    const a = g.centerlineMm[i]!;
    if (g.depthMm <= 0 || (a[0] === b[0] && a[1] === b[1])) return [];
    return [`dado F x1=${a[0].toFixed(3)} y1=${a[1].toFixed(3)} x2=${b[0].toFixed(3)} y2=${b[1].toFixed(3)} z=${g.depthMm} w=${g.widthMm}`];
  }));
  return [`groove:${resolved.grooves.length}`, ...dados].join('; ');
}

export function isShutterFaceRole(type: string, name: string): boolean {
  const t = type.toLowerCase();
  const n = name.toLowerCase();
  return t === 'shutter' || t === 'facia' || t === 'drawer_front' || /shutter|^door|drawer front|facia|fascia/.test(n);
}

export function pickShutterFace(mod: Module, def?: PanelDefinition): ShutterFaceDesign | undefined {
  return def?.shutterFace ?? (def && isShutterFaceRole(def.type, def.name) ? mod.shutterFace : undefined) ??
    (!def ? mod.shutterFace : undefined);
}

/** H/V UV splits (0–1, exclusive of 0/1) → panel quads + groove centerlines. */
export function shutterFaceFromSplits(
  hSplits: number[],
  vSplits: number[],
  grooveWidthMm = 6
): ShutterFaceDesign {
  const xs = [0, ...vSplits.filter((u) => u > 0 && u < 1).sort((a, b) => a - b), 1];
  const ys = [0, ...hSplits.filter((u) => u > 0 && u < 1).sort((a, b) => a - b), 1];
  const regions: ShutterFaceRegion[] = [];
  let pi = 0;
  for (let j = 0; j < ys.length - 1; j++) {
    for (let i = 0; i < xs.length - 1; i++) {
      const x0 = xs[i]!;
      const x1 = xs[i + 1]!;
      const y0 = ys[j]!;
      const y1 = ys[j + 1]!;
      regions.push({
        id: `p-${pi++}`,
        kind: 'panel',
        cutSeparately: false,
        poly: [
          { x: x0, y: y0 },
          { x: x1, y: y0 },
          { x: x1, y: y1 },
          { x: x0, y: y1 },
        ],
      });
    }
  }
  hSplits.forEach((y, i) => {
    regions.push({ id: `g-h-${i}`, kind: 'groove', poly: [{ x: 0, y }, { x: 1, y }] });
  });
  vSplits.forEach((x, i) => {
    regions.push({ id: `g-v-${i}`, kind: 'groove', poly: [{ x, y: 0 }, { x, y: 1 }] });
  });
  return { grooveWidthMm, regions };
}

function roundUv(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function uniqSplits(xs: number[]): number[] {
  const out: number[] = [];
  for (const x of [...xs].sort((a, b) => a - b)) {
    if (x <= 0.08 || x >= 0.92) continue;
    const last = out[out.length - 1];
    if (last != null && Math.abs(last - x) < 0.02) continue;
    out.push(roundUv(x));
  }
  return out;
}

export type ShutterSketchClass =
  | { kind: 'h-split'; t: number }
  | { kind: 'v-split'; t: number }
  | { kind: 'groove' };

/** H/V if the stroke spans most of the face; else treat as a dado groove. */
export function classifyShutterSketchUv(poly: Point2D[]): ShutterSketchClass {
  if (poly.length < 2) return { kind: 'groove' };
  const a = poly[0]!;
  const b = poly[poly.length - 1]!;
  const dx = Math.abs(b.x - a.x);
  const dy = Math.abs(b.y - a.y);
  // Full-span ≈ 0.9 UV; 0.85 absorbs float (0.95-0.05). Shorter H/V is extra dado (F3).
  if (dx >= 0.85 && dy < 0.08 && poly.every(p => Math.abs(p.y - (a.y + b.y) / 2) < 0.04)) {
    const t = roundUv((a.y + b.y) / 2);
    if (t > 0.08 && t < 0.92) return { kind: 'h-split', t };
  }
  if (dy >= 0.85 && dx < 0.08 && poly.every(p => Math.abs(p.x - (a.x + b.x) / 2) < 0.04)) {
    const t = roundUv((a.x + b.x) / 2);
    if (t > 0.08 && t < 0.92) return { kind: 'v-split', t };
  }
  return { kind: 'groove' };
}

export function extractShutterSplits(face: ShutterFaceDesign | undefined): {
  hSplits: number[];
  vSplits: number[];
  grooveWidthMm: number;
} {
  if (!face) return { hSplits: [], vSplits: [], grooveWidthMm: 6 };
  const hSplits: number[] = [];
  const vSplits: number[] = [];
  for (const r of face.regions) {
    if (r.kind !== 'groove' || r.poly.length < 2) continue;
    const split = classifyShutterSketchUv(r.poly);
    if (split.kind === 'h-split') hSplits.push(split.t);
    if (split.kind === 'v-split') vSplits.push(split.t);
  }
  return {
    hSplits: uniqSplits(hSplits),
    vSplits: uniqSplits(vSplits),
    grooveWidthMm: face.grooveWidthMm ?? 6,
  };
}

export function mergeShutterSplit(
  existing: ShutterFaceDesign | undefined,
  kind: 'h-split' | 'v-split',
  t: number
): ShutterFaceDesign {
  const face = existing ?? shutterFaceFromSplits([], []);
  const horizontal = kind === 'h-split';
  const { hSplits, vSplits } = extractShutterSplits(face);
  if (!Number.isFinite(t) || t <= 0.08 || t >= 0.92 ||
      (horizontal ? hSplits : vSplits).some(v => Math.abs(v - t) < 0.02)) return face;

  const ids = new Set(face.regions.map(r => r.id));
  function nextId(prefix: string) {
    let n = 0;
    while (ids.has(prefix + n)) n++;
    const id = prefix + n;
    ids.add(id);
    return id;
  }
  const axis = horizontal ? 'y' : 'x';
  const point = (along: number, across: number): Pair =>
    horizontal ? [along, across] : [across, along];
  const regions: ShutterFaceRegion[] = [];
  const hasPanels = face.regions.some(r => r.kind === 'panel');
  const base = hasPanels ? face.regions : [...face.regions, {
    ...shutterFaceFromSplits([], []).regions[0]!, id: nextId('p-'),
  }];
  for (const r of base) {
    if (r.kind !== 'panel' || !r.poly.some(p => p[axis] < t) || !r.poly.some(p => p[axis] > t)) {
      regions.push(r);
      continue;
    }
    const ring: Pair[] = r.poly.map(p => [p.x, p.y]);
    let first = true;
    for (const [lo, hi] of [[0, t], [t, 1]] as const) {
      const halves = polygonClipping.intersection([ring], [[point(0, lo), point(1, lo), point(1, hi), point(0, hi)]]);
      for (const [outer] of halves) {
        if (!outer) continue;
        regions.push({ ...r, id: first ? r.id : nextId('p-'), poly: outer.slice(0, -1).map(([x,y]) => ({ x, y })) });
        first = false;
      }
    }
  }
  const poly = [point(0, t), point(1, t)].map(([x,y]) => ({ x, y }));
  regions.push({ kind: 'groove', id: nextId(horizontal ? 'g-h-' : 'g-v-'), poly });
  return { ...face, regions };
}

export function setShutterRegionFinish(
  face: ShutterFaceDesign,
  regionId: string,
  finishId: string
): ShutterFaceDesign {
  const trimmed = finishId.trim().slice(0, 120);
  return {
    ...face,
    regions: face.regions.map((r) =>
      r.id === regionId ? { ...r, finishId: trimmed.length ? trimmed : undefined } : r
    ),
  };
}

export type ShutterSubpanelHost = {
  name: string;
  material: string;
  f: string;
  b: string;
  l: string;
  r: string;
};

function isFullSpanResolvedGroove(
  g: ResolvedShutterGroove,
  faceW: number,
  faceH: number
): boolean {
  const a = g.centerlineMm[0];
  const b = g.centerlineMm[g.centerlineMm.length - 1];
  if (!a || !b) return false;
  const dx = Math.abs(b[0] - a[0]) / Math.max(1, faceW);
  const dy = Math.abs(b[1] - a[1]) / Math.max(1, faceH);
  return (dx >= 0.85 && dy < 0.08) || (dy >= 0.85 && dx < 0.08);
}

/** Extra (non-full-span) dado grooves as their own cutlist rows (F3). */
export function shutterFaceExtraDadoRows(
  host: ShutterSubpanelHost,
  resolved: ShutterFaceResolved,
  faceW: number,
  faceH: number
): CutlistRow[] {
  return resolved.grooves
    .filter((g) => !isFullSpanResolvedGroove(g, faceW, faceH))
    .map((g) => ({
      panel: `${host.name} dado ${g.id}`.slice(0, 120),
      copies: 1,
      thick: Math.max(1, Math.round(g.depthMm || 6)),
      width: Math.max(1, Math.round(g.lengthMm)),
      length: Math.max(1, Math.round(g.widthMm)),
      material: host.material.slice(0, 120),
      f: host.f,
      b: host.b,
      l: host.l,
      r: host.r,
      info: 'shutter.dado',
    }));
}

/** Overlay tiles as extra cutlist rows; host shutter keeps groove holes. */
export function shutterFaceSubpanelRows(
  host: ShutterSubpanelHost,
  resolved: ShutterFaceResolved
): CutlistRow[] {
  // Older saved faces issued each tile as stock. Preserve those issued quantities.
  return resolved.panels.filter(p => p.cutSeparately !== false).map((p) => {
    const outline = normalizeOutline(p.polyMm);
    const width = Math.max(...outline.map(([x]) => x));
    const length = Math.max(...outline.map(([,y]) => y));
    const rectangle = outline.length === 4 && outline.every(([x,y], i) => {
      const [nextX, nextY] = outline[(i + 1) % outline.length]!;
      return (x === nextX || y === nextY) && (x === 0 || x === width) && (y === 0 || y === length);
    });
    return {
      ...(!rectangle && outline.length >= 3 ? {
        shape: { kind: 'contour' as const, outlineMm: outline },
        footprint: 'contour' as const, contourVertices: outline,
      } : {}),
      panel: `${host.name} ${p.id}`.slice(0, 120),
      copies: 1,
      thick: p.depthMm || 6,
      width,
      length,
      material: (p.stockMaterial ?? (p.cutSeparately === undefined ? p.finishId : undefined) ?? host.material).slice(0, 120),
      f: host.f,
      b: host.b,
      l: host.l,
      r: host.r,
      info: 'shutter.subpanel',
    };
  });
}
