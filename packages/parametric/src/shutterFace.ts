import type {
  CutlistRow,
  Module,
  PanelDefinition,
  Point2D,
  ShutterFaceDesign,
  ShutterFaceRegion,
} from '@lamna/types';
import type { PanelShape } from './panelShape.js';

export type ResolvedShutterPanel = {
  id: string;
  kind: 'panel' | 'inlay';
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

function grooveCenterlineUv(region: ShutterFaceRegion): Point2D[] {
  if (region.poly.length <= 3) return region.poly;
  // Thin rect → midpoints of opposite short sides: use first→third as fallback axis.
  const a = region.poly[0]!;
  const b = region.poly[Math.floor(region.poly.length / 2)]!;
  return [a, b];
}

/** 2×2 shaker split with crossing H + V groove centerlines. */
export function classicalShakerFace(grooveWidthMm = 6): ShutterFaceDesign {
  return {
    grooveWidthMm,
    regions: [
      { id: 'p-bl', kind: 'panel', poly: [{ x: 0, y: 0 }, { x: 0.5, y: 0 }, { x: 0.5, y: 0.5 }, { x: 0, y: 0.5 }] },
      { id: 'p-br', kind: 'panel', poly: [{ x: 0.5, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 0.5 }, { x: 0.5, y: 0.5 }] },
      { id: 'p-tl', kind: 'panel', poly: [{ x: 0, y: 0.5 }, { x: 0.5, y: 0.5 }, { x: 0.5, y: 1 }, { x: 0, y: 1 }] },
      { id: 'p-tr', kind: 'panel', poly: [{ x: 0.5, y: 0.5 }, { x: 1, y: 0.5 }, { x: 1, y: 1 }, { x: 0.5, y: 1 }] },
      { id: 'g-h', kind: 'groove', poly: [{ x: 0, y: 0.5 }, { x: 1, y: 0.5 }] },
      { id: 'g-v', kind: 'groove', poly: [{ x: 0.5, y: 0 }, { x: 0.5, y: 1 }] },
    ],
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
      const centerlineMm = grooveCenterlineUv(region).map((p) => uvToMm(p, widthMm, heightMm));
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
      depthMm: depth,
      polyMm: region.poly.map((p) => uvToMm(p, widthMm, heightMm)),
    });
  }
  return { panels, grooves, holesMm: grooves.map((g) => g.holeMm).filter((h) => h.length >= 3) };
}

export function grooveRouteLengthsMm(resolved: ShutterFaceResolved): number[] {
  return resolved.grooves.map((g) => Math.round(g.lengthMm));
}

export function shutterFaceToShape(resolved: ShutterFaceResolved): PanelShape | undefined {
  if (!resolved.holesMm.length) return undefined;
  return { kind: 'rect', holesMm: resolved.holesMm };
}

export function shutterFaceMachiningInfo(resolved: ShutterFaceResolved): string {
  if (!resolved.grooves.length) return '';
  const dados = resolved.grooves.map((g) => {
    const a = g.centerlineMm[0]!;
    const b = g.centerlineMm[g.centerlineMm.length - 1]!;
    return `dado F x1=${a[0].toFixed(3)} y1=${a[1].toFixed(3)} x2=${b[0].toFixed(3)} y2=${b[1].toFixed(3)} z=${g.depthMm}`;
  });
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

function centroidUv(poly: Point2D[]): Point2D {
  const n = Math.max(1, poly.length);
  let x = 0;
  let y = 0;
  for (const p of poly) {
    x += p.x;
    y += p.y;
  }
  return { x: x / n, y: y / n };
}

function containsUv(poly: Point2D[], pt: Point2D): boolean {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of poly) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  return pt.x >= minX - 1e-6 && pt.x <= maxX + 1e-6 && pt.y >= minY - 1e-6 && pt.y <= maxY + 1e-6;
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

function isFullSpanSplitGroove(region: ShutterFaceRegion): boolean {
  if (region.kind !== 'groove' || region.poly.length < 2) return false;
  const a = region.poly[0]!;
  const b = region.poly[region.poly.length - 1]!;
  const dx = Math.abs(b.x - a.x);
  const dy = Math.abs(b.y - a.y);
  return (dx >= 0.85 && dy < 0.08) || (dy >= 0.85 && dx < 0.08);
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
  if (dx >= 0.85 && dy < 0.08) {
    const t = roundUv((a.y + b.y) / 2);
    if (t > 0.08 && t < 0.92) return { kind: 'h-split', t };
  }
  if (dy >= 0.85 && dx < 0.08) {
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
    const a = r.poly[0]!;
    const b = r.poly[r.poly.length - 1]!;
    const dx = Math.abs(b.x - a.x);
    const dy = Math.abs(b.y - a.y);
    if (dx >= 0.85 && dy < 0.08) hSplits.push((a.y + b.y) / 2);
    else if (dy >= 0.85 && dx < 0.08) vSplits.push((a.x + b.x) / 2);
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
  const { hSplits, vSplits, grooveWidthMm } = extractShutterSplits(existing);
  const nextH = kind === 'h-split' ? uniqSplits([...hSplits, t]) : hSplits;
  const nextV = kind === 'v-split' ? uniqSplits([...vSplits, t]) : vSplits;
  const rebuilt = shutterFaceFromSplits(nextH, nextV, grooveWidthMm);
  const extraGrooves = (existing?.regions ?? []).filter(
    (r) => r.kind === 'groove' && !isFullSpanSplitGroove(r)
  );
  const oldPanels = (existing?.regions ?? []).filter((r) => r.kind === 'panel');
  const regions = rebuilt.regions.map((r) => {
    if (r.kind !== 'panel') return r;
    const donor = oldPanels.find((p) => containsUv(p.poly, centroidUv(r.poly)));
    return donor?.finishId ? { ...r, finishId: donor.finishId } : r;
  });
  return { grooveWidthMm, regions: [...regions, ...extraGrooves] };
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
  return resolved.panels.map((p) => {
    const xs = p.polyMm.map((q) => q[0]);
    const ys = p.polyMm.map((q) => q[1]);
    const width = Math.max(1, Math.round(Math.max(...xs) - Math.min(...xs)));
    const length = Math.max(1, Math.round(Math.max(...ys) - Math.min(...ys)));
    return {
      panel: `${host.name} ${p.id}`.slice(0, 120),
      copies: 1,
      thick: Math.max(1, Math.round(p.depthMm || 6)),
      width,
      length,
      material: (p.finishId ?? host.material).slice(0, 120),
      f: host.f,
      b: host.b,
      l: host.l,
      r: host.r,
      info: 'shutter.subpanel',
    };
  });
}
