import type { CutlistRow, MachineProfile, MachineKeepOutRect } from '@lamna/types';
import { parseMachiningOps } from '@lamna/cutlist-engine';
import type { ShapedCutlistRow } from './panelShape.js';

export type CncRotation = 0 | 90 | 180 | 270;

export const CNC_ROTATIONS: CncRotation[] = [0, 90, 180, 270];

export type KeepOutBlocker = { code: 'factory.blocker'; message: string };

export type ChooseCncRotationResult = {
  rotation: CncRotation;
  blocker?: KeepOutBlocker;
};

type Aabb = { x: number; y: number; w: number; h: number };

function axisMm(value: number, unit: 'fraction' | 'mm', size: number): number {
  return unit === 'mm' ? value : value * size;
}

export function keepOutToMm(rect: MachineKeepOutRect, L: number, W: number): Aabb {
  const xUnit = rect.xUnit ?? rect.unit ?? 'fraction';
  const yUnit = rect.yUnit ?? rect.unit ?? 'fraction';
  return {
    x: axisMm(rect.x, xUnit, L),
    y: axisMm(rect.y, yUnit, W),
    w: axisMm(rect.w, xUnit, L),
    h: axisMm(rect.h, yUnit, W),
  };
}

export function workpieceSize(L: number, W: number, rot: CncRotation): { L: number; W: number } {
  return rot === 90 || rot === 270 ? { L: W, W: L } : { L, W };
}

/** Map a point in original panel coords into the rotated workpiece frame. */
export function mapPoint(x: number, y: number, L: number, W: number, rot: CncRotation): { x: number; y: number } {
  switch (rot) {
    case 90:
      return { x: y, y: L - x };
    case 180:
      return { x: L - x, y: W - y };
    case 270:
      return { x: W - y, y: x };
    default:
      return { x, y };
  }
}

function aabbsOverlap(a: Aabb, b: Aabb, eps = 1e-6): boolean {
  return a.x < b.x + b.w - eps && a.x + a.w > b.x + eps && a.y < b.y + b.h - eps && a.y + a.h > b.y + eps;
}

function mapAabb(box: Aabb, L: number, W: number, rot: CncRotation): Aabb {
  const pts = [
    mapPoint(box.x, box.y, L, W, rot),
    mapPoint(box.x + box.w, box.y, L, W, rot),
    mapPoint(box.x + box.w, box.y + box.h, L, W, rot),
    mapPoint(box.x, box.y + box.h, L, W, rot),
  ];
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

export function collectMachiningAabbs(row: CutlistRow): Aabb[] {
  const out: Aabb[] = [];
  const holes = (row as ShapedCutlistRow).shape?.holesMm ?? [];
  for (const hole of holes) {
    if (!hole.length) continue;
    const xs = hole.map((p) => p[0]);
    const ys = hole.map((p) => p[1]);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    out.push({ x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y });
  }
  const ops = parseMachiningOps(row.info ?? '');
  for (const b of ops.bores) {
    const r = Math.max(b.diameter / 2, 1);
    out.push({ x: b.x - r, y: b.y - r, w: r * 2, h: r * 2 });
  }
  for (const d of ops.dados) {
    const x = Math.min(d.x1, d.x2);
    const y = Math.min(d.y1, d.y2);
    out.push({
      x,
      y,
      w: Math.max(Math.abs(d.x2 - d.x1), 2),
      h: Math.max(Math.abs(d.y2 - d.y1), 2),
    });
  }
  for (const s of ops.system32) {
    out.push({ x: 32, y: s.y - s.diameter / 2, w: Math.max(row.length - 64, 1), h: Math.max(s.diameter, 2) });
  }
  return out;
}

export function opsClearKeepOuts(row: CutlistRow, profile: MachineProfile, rot: CncRotation): boolean {
  const { L, W } = workpieceSize(row.length, row.width, rot);
  const keep = profile.keepOuts.map((k) => keepOutToMm(k, L, W));
  const ops = collectMachiningAabbs(row).map((b) => mapAabb(b, row.length, row.width, rot));
  if (!ops.length) return true;
  for (const op of ops) {
    for (const k of keep) {
      if (aabbsOverlap(op, k)) return false;
    }
  }
  return true;
}

/** Post-rotation workpiece W must fit `MachineProfile.maxY` (machine Y travel). */
export function rotationFitsMaxY(row: CutlistRow, profile: MachineProfile, rot: CncRotation): boolean {
  const maxY = profile.maxY;
  if (maxY == null || !(maxY > 0)) return true;
  const { W } = workpieceSize(row.length, row.width, rot);
  return W <= maxY + 1e-6;
}

export function chooseCncRotation(row: CutlistRow, profile: MachineProfile): ChooseCncRotationResult {
  const bedLegal = CNC_ROTATIONS.filter((rotation) => rotationFitsMaxY(row, profile, rotation));
  for (const rotation of bedLegal) {
    if (opsClearKeepOuts(row, profile, rotation)) return { rotation };
  }
  const maxY = profile.maxY;
  const maxYNamed = maxY != null && Number.isFinite(maxY) ? ` maxY ${maxY} mm` : '';
  return {
    rotation: 0,
    blocker: {
      code: 'factory.blocker',
      message:
        bedLegal.length === 0 && maxY != null
          ? `Workpiece ${row.panel} W exceeds maxY ${maxY} mm on ${profile.vendor} ${profile.id} at every 0/90/180/270`
          : `Keep-out on ${profile.vendor} ${profile.id} intersects every 0/90/180/270 placement of ${row.panel}${maxYNamed}`,
    },
  };
}

function remapHoles(row: CutlistRow, rot: CncRotation): CutlistRow {
  const shaped = row as ShapedCutlistRow;
  if (!shaped.shape?.holesMm?.length && shaped.shape?.kind !== 'contour') return { ...row, cncRotation: rot };
  const L = row.length;
  const W = row.width;
  const mapPts = (pts: [number, number][]) =>
    pts.map(([x, y]) => {
      const p = mapPoint(x, y, L, W, rot);
      return [p.x, p.y] as [number, number];
    });
  const next: ShapedCutlistRow = { ...shaped, cncRotation: rot };
  if (shaped.shape?.kind === 'contour') {
    next.shape = {
      ...shaped.shape,
      outlineMm: mapPts(shaped.shape.outlineMm),
      holesMm: shaped.shape.holesMm?.map(mapPts),
    };
  } else if (shaped.shape?.holesMm) {
    next.shape = { ...shaped.shape, holesMm: shaped.shape.holesMm.map(mapPts) };
  }
  const size = workpieceSize(L, W, rot);
  next.length = size.L;
  next.width = size.W;
  return next;
}

export type ApplyKeepOutResult = {
  row: CutlistRow & { publishBlockReasons?: string[] };
  rotation: CncRotation;
  blocker?: KeepOutBlocker;
};

export function applyMachineKeepOut(row: CutlistRow, profile: MachineProfile): ApplyKeepOutResult {
  const chosen = chooseCncRotation(row, profile);
  if (chosen.blocker) {
    return {
      row: {
        ...row,
        cncRotation: 0,
        publishBlockReasons: [chosen.blocker.message],
        info: `${row.info ? `${row.info} ` : ''}factory.blocker keep-out`,
      },
      rotation: 0,
      blocker: chosen.blocker,
    };
  }
  const mapped = remapHoles(row, chosen.rotation);
  const info = `${mapped.info ? `${mapped.info} ` : ''}cncRotation=${chosen.rotation}`;
  return { row: { ...mapped, info, cncRotation: chosen.rotation }, rotation: chosen.rotation };
}

export function applyMachineKeepOutsToRows(
  rows: CutlistRow[],
  profiles: MachineProfile[] | undefined
): Array<CutlistRow & { publishBlockReasons?: string[] }> {
  const profile = profiles?.[0];
  if (!profile) return rows;
  if (!profile.keepOuts.length && profile.maxY == null) return rows;
  return rows.map((r) => applyMachineKeepOut(r, profile).row);
}
