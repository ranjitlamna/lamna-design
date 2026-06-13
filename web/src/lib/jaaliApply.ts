/**
 * Jaali / fretwork macro — batch motif + array + CSG subtract in one undo step.
 * Reuses sweep-solid cutters + {@link generateCutlist} hole derivation.
 */
import type { CsgOp, Module, Space, SweepSolid } from '@lamna/types';
import { generateCutlist, type ShapedCutlistRow } from '@lamna/parametric';
import type { ArrayOpts } from './patternArray';

export interface JaaliRectMotif {
  kind: 'rect';
  widthMm: number;
  heightMm: number;
  /** Bottom of the cut on the module (mm from floor). */
  elevationMm: number;
  /** Center along module width (mm from module left). */
  centerUMm?: number;
  /** Center along module depth (mm from module front). */
  centerDMm?: number;
}

export interface JaaliExistingMotif {
  kind: 'existing';
  sweepSolidId: string;
}

export type JaaliMotif = JaaliRectMotif | JaaliExistingMotif;

export interface JaaliApplyParams {
  roomId: string;
  targetModuleId: string;
  motif: JaaliMotif;
  array: ArrayOpts;
}

function rotatePoint(x: number, y: number, cx: number, cy: number, rad: number): [number, number] {
  const dx = x - cx;
  const dy = y - cy;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [cx + dx * c - dy * s, cy + dx * s + dy * c];
}

/** Vertical prism cutter from a closed plan rectangle. */
export function createRectMotifSweep(
  target: Module,
  motif: Omit<JaaliRectMotif, 'kind'>,
  sweepId: string
): SweepSolid {
  const u = motif.centerUMm ?? target.width / 2;
  const d = motif.centerDMm ?? target.depth / 2;
  const cx = target.x + u;
  const cy = target.y + d;
  const hw = Math.max(5, motif.widthMm / 2);
  const hd = Math.max(8, Math.min(motif.widthMm * 0.2, target.depth * 0.15));
  return {
    id: sweepId,
    profileId: 'rectangle',
    profileSizeMm: motif.heightMm,
    path: [
      { x: cx - hw, y: cy - hd },
      { x: cx + hw, y: cy - hd },
      { x: cx + hw, y: cy + hd },
      { x: cx - hw, y: cy + hd },
    ],
    closedPath: true,
    elevation: motif.elevationMm,
    mode: 'path',
  };
}

function buildCenteredGridMotifSweeps(
  target: Module,
  motif: Omit<JaaliRectMotif, 'kind'>,
  countX: number,
  countY: number,
  dxMm: number,
  dyMm: number,
  idGen: () => string
): SweepSolid[] {
  const sweeps: SweepSolid[] = [];
  const baseU = motif.centerUMm ?? target.width / 2;
  const baseD = motif.centerDMm ?? target.depth / 2;
  for (let j = 0; j < countY; j++) {
    for (let i = 0; i < countX; i++) {
      const du = (i - (countX - 1) / 2) * dxMm;
      const dd = (j - (countY - 1) / 2) * dyMm;
      sweeps.push(
        createRectMotifSweep(
          target,
          { ...motif, centerUMm: baseU + du, centerDMm: baseD + dd },
          idGen()
        )
      );
    }
  }
  return sweeps;
}

function gridSweepCopies(
  base: SweepSolid,
  countX: number,
  countY: number,
  dxMm: number,
  dyMm: number,
  idGen: () => string
): SweepSolid[] {
  const copies: SweepSolid[] = [];
  for (let j = 0; j < countY; j++) {
    for (let i = 0; i < countX; i++) {
      if (i === 0 && j === 0) continue;
      copies.push({
        ...structuredClone(base),
        id: idGen(),
        offsetX: (base.offsetX ?? 0) + i * dxMm,
        offsetY: (base.offsetY ?? 0) + j * dyMm,
      });
    }
  }
  return copies;
}

function radialSweepCopies(
  base: SweepSolid,
  count: number,
  sweepDeg: number,
  idGen: () => string,
  centerXMm?: number,
  centerYMm?: number
): SweepSolid[] {
  const ax = base.offsetX ?? 0;
  const ay = base.offsetY ?? 0;
  const cx = centerXMm ?? ax;
  const cy = centerYMm ?? ay;
  const step = (sweepDeg === 360 ? sweepDeg / count : sweepDeg / (count - 1)) * (Math.PI / 180);
  const copies: SweepSolid[] = [];
  for (let i = 1; i < count; i++) {
    const rad = step * i;
    const [nx, ny] = rotatePoint(ax, ay, cx, cy, rad);
    copies.push({
      ...structuredClone(base),
      id: idGen(),
      offsetX: nx,
      offsetY: ny,
      rotationDeg: ((base.rotationDeg ?? 0) + (rad * 180) / Math.PI) % 360,
    });
  }
  return copies;
}

function arraySweepCopies(base: SweepSolid, opts: ArrayOpts, idGen: () => string): SweepSolid[] {
  if (opts.mode === 'grid') {
    const countX = Math.max(1, Math.floor(opts.countX));
    const countY = Math.max(1, Math.floor(opts.countY));
    if (countX * countY < 2) return [];
    return gridSweepCopies(base, countX, countY, opts.dxMm, opts.dyMm, idGen);
  }
  const count = Math.max(2, Math.floor(opts.count));
  return radialSweepCopies(base, count, opts.sweepDeg ?? 360, idGen, opts.centerXMm, opts.centerYMm);
}

export function buildJaaliSweepsAndOps(
  target: Module,
  room: Space,
  motif: JaaliMotif,
  array: ArrayOpts,
  idGen: { sweep: () => string; csg: () => string }
): { sweepsToAdd: SweepSolid[]; csgOps: CsgOp[]; cutterIds: string[] } {
  const sweepsToAdd: SweepSolid[] = [];
  let cutterIds: string[];

  if (motif.kind === 'existing') {
    const src = room.sweepSolids?.find((s) => s.id === motif.sweepSolidId);
    if (!src) throw new Error('Selected motif sweep solid not found.');
    const copies = arraySweepCopies(src, array, idGen.sweep);
    sweepsToAdd.push(...copies);
    cutterIds = [src.id, ...copies.map((c) => c.id)];
  } else if (array.mode === 'grid') {
    const countX = Math.max(1, Math.floor(array.countX));
    const countY = Math.max(1, Math.floor(array.countY));
    sweepsToAdd.push(
      ...buildCenteredGridMotifSweeps(target, motif, countX, countY, array.dxMm, array.dyMm, idGen.sweep)
    );
    cutterIds = sweepsToAdd.map((s) => s.id);
  } else {
    const base = createRectMotifSweep(target, motif, idGen.sweep());
    sweepsToAdd.push(base);
    const copies = arraySweepCopies(base, array, idGen.sweep);
    sweepsToAdd.push(...copies);
    cutterIds = [base.id, ...copies.map((c) => c.id)];
  }

  const csgOps: CsgOp[] = cutterIds.map((entityId) => ({
    id: idGen.csg(),
    op: 'subtract',
    toolRef: { kind: 'sweep-solid', entityId },
  }));

  return { sweepsToAdd, csgOps, cutterIds };
}

export function previewJaaliCutlist(
  target: Module,
  room: Space,
  motif: JaaliMotif,
  array: ArrayOpts,
  idGen: { sweep: () => string; csg: () => string }
): { holeCount: number; backPanel: ShapedCutlistRow | null; cutterCount: number } {
  const { sweepsToAdd, csgOps } = buildJaaliSweepsAndOps(target, room, motif, array, idGen);
  const patched: Module = {
    ...target,
    csgOps: [...(target.csgOps ?? []), ...csgOps],
  };
  const existing = room.sweepSolids ?? [];
  const mergedSweeps = [...existing];
  for (const sw of sweepsToAdd) {
    if (!mergedSweeps.some((s) => s.id === sw.id)) mergedSweeps.push(sw);
  }
  const rows = generateCutlist([patched], undefined, mergedSweeps);
  const backPanel = rows.find((r) => r.panel.toLowerCase().includes('back panel')) as
    | ShapedCutlistRow
    | undefined;
  const holeCount = backPanel?.shape?.holesMm?.length ?? 0;
  return { holeCount, backPanel: backPanel ?? null, cutterCount: csgOps.length };
}

export function expectedJaaliInstanceCount(array: ArrayOpts): number {
  if (array.mode === 'grid') {
    return Math.max(1, Math.floor(array.countX)) * Math.max(1, Math.floor(array.countY));
  }
  return Math.max(2, Math.floor(array.count));
}
