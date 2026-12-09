/**
 * Pattern array — SketchUp "Move+Ctrl ×N / Rotate+Ctrl" equivalent.
 *
 * Duplicates the selected solid (module or sweep solid) in a grid or radial
 * pattern. This is the enabling tool for jaali / fretwork: draw one motif
 * solid, array it across the panel, then batch-subtract
 * (see {@link runCsgBatchSubtractFromSelection}).
 */
import { toast } from 'sonner';
import type { Module, SweepSolid } from '@lamna/types';
import { groupDesignHistory, useDesignStore } from '../stores/design.store';
import { useWorkspaceStore, type Selection } from '../stores/workspace.store';
import { newId } from './ids';

export interface GridArrayOpts {
  mode: 'grid';
  /** Total columns/rows including the original (≥1 each, ≥2 combined). */
  countX: number;
  countY: number;
  /** Spacing between copies, mm (center-to-center along plan axes). */
  dxMm: number;
  dyMm: number;
}

export interface RadialArrayOpts {
  mode: 'radial';
  /** Total instances including the original (≥2). */
  count: number;
  /** Rotation center in plan mm. Defaults to the selection's own center. */
  centerXMm?: number;
  centerYMm?: number;
  /** Total sweep in degrees (360 = full circle). */
  sweepDeg?: number;
}

export type ArrayOpts = GridArrayOpts | RadialArrayOpts;

export function invalidGridSpacing({ countX, countY, dxMm, dyMm }: GridArrayOpts) {
  return !Number.isFinite(countX) || !Number.isFinite(countY) ||
    !Number.isFinite(dxMm) || !Number.isFinite(dyMm) ||
    (countX >= 2 && dxMm < 1) || (countY >= 2 && dyMm < 1);
}

function pickSolid(sel: Selection): { kind: 'module' | 'sweep-solid'; id: string; roomId: string } | null {
  if (!sel.id || !sel.parentId) return null;
  if (sel.kind === 'module' || sel.kind === 'sweep-solid') {
    return { kind: sel.kind, id: sel.id, roomId: sel.parentId };
  }
  return null;
}

function rotatePoint(x: number, y: number, cx: number, cy: number, rad: number): [number, number] {
  const dx = x - cx;
  const dy = y - cy;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [cx + dx * c - dy * s, cy + dx * s + dy * c];
}

/**
 * Array-duplicate the current selection. Returns the number of copies
 * created (0 on failure — a toast explains why).
 */
export function arrayDuplicateSelection(opts: ArrayOpts): number {
  const ws = useWorkspaceStore.getState();
  const ds = useDesignStore.getState();
  if (ds.workflowLocked) return 0;
  const sel = ws.selectionMulti.length ? ws.selectionMulti[0]! : ws.selection;
  const solid = pickSolid(sel);
  if (!solid) {
    toast.message('Select a module or sweep solid to array.');
    return 0;
  }
  const room = ds.state.rooms.find((r) => r.id === solid.roomId);
  if (!room) {
    toast.error('Selected solid is not in a known room.');
    return 0;
  }

  const roomId = solid.roomId;
  const sourceStyle = room.moduleStyles?.find(row => row.moduleId === solid.id);
  function addCabinetCopies(copies: Module[]) {
    groupDesignHistory(() => {
      ds.applyAiModules(copies.map(module => ({ roomId, module })));
      if (sourceStyle) for (const module of copies) {
        ds.setModuleStyle(roomId, { ...structuredClone(sourceStyle), moduleId: module.id });
      }
    });
  }

  if (opts.mode === 'grid') {
    if (invalidGridSpacing(opts)) {
      toast.error('Enter at least 1 mm of spacing on each repeated axis.');
      return 0;
    }
    const countX = Math.max(1, Math.floor(opts.countX));
    const countY = Math.max(1, Math.floor(opts.countY));
    if (countX * countY < 2) {
      toast.message('Grid array needs at least 2 instances.');
      return 0;
    }
    let created = 0;
    if (solid.kind === 'module') {
      const src = room.modules.find((m) => m.id === solid.id);
      if (!src) return 0;
      const copies: Module[] = [];
      for (let j = 0; j < countY; j++) {
        for (let i = 0; i < countX; i++) {
          if (i === 0 && j === 0) continue; // original
          copies.push({
            ...structuredClone(src),
            id: newId('module'),
            x: src.x + i * opts.dxMm,
            y: src.y + j * opts.dyMm,
          });
        }
      }
      if (copies.length) addCabinetCopies(copies);
      created = copies.length;
    } else {
      const src = room.sweepSolids?.find((s) => s.id === solid.id);
      if (!src) return 0;
      const copies: SweepSolid[] = [];
      for (let j = 0; j < countY; j++) {
        for (let i = 0; i < countX; i++) {
          if (i === 0 && j === 0) continue;
          copies.push({
            ...structuredClone(src),
            id: newId('sweep'),
            offsetX: (src.offsetX ?? 0) + i * opts.dxMm,
            offsetY: (src.offsetY ?? 0) + j * opts.dyMm,
          });
        }
      }
      if (copies.length) ds.addSweepSolids(solid.roomId, copies);
      created = copies.length;
    }
    if (created) toast.success(`Array created ${created} ${created === 1 ? 'copy' : 'copies'}.`);
    return created;
  }

  // Radial
  const count = Math.max(2, Math.floor(opts.count));
  const sweep = opts.sweepDeg ?? 360;
  const step = (sweep === 360 ? sweep / count : sweep / (count - 1)) * (Math.PI / 180);
  let created = 0;
  if (solid.kind === 'module') {
    const src = room.modules.find((m) => m.id === solid.id);
    if (!src) return 0;
    const selfCx = src.x + src.width / 2;
    const selfCy = src.y + src.depth / 2;
    const cx = opts.centerXMm ?? selfCx;
    const cy = opts.centerYMm ?? selfCy;
    const copies: Module[] = [];
    for (let i = 1; i < count; i++) {
      const rad = step * i;
      const [ncx, ncy] = rotatePoint(selfCx, selfCy, cx, cy, rad);
      copies.push({
        ...structuredClone(src),
        id: newId('module'),
        x: ncx - src.width / 2,
        y: ncy - src.depth / 2,
        orientation: ((src.orientation ?? 0) + (rad * 180) / Math.PI) % 360,
      });
    }
    if (copies.length) addCabinetCopies(copies);
    created = copies.length;
  } else {
    const src = room.sweepSolids?.find((s) => s.id === solid.id);
    if (!src) return 0;
    // Sweep solids rotate their offset anchor around the chosen center.
    const ax = src.offsetX ?? 0;
    const ay = src.offsetY ?? 0;
    const cx = opts.centerXMm ?? ax;
    const cy = opts.centerYMm ?? ay;
    const copies: SweepSolid[] = [];
    for (let i = 1; i < count; i++) {
      const rad = step * i;
      const [nx, ny] = rotatePoint(ax, ay, cx, cy, rad);
      copies.push({
        ...structuredClone(src),
        id: newId('sweep'),
        offsetX: nx,
        offsetY: ny,
        rotationDeg: ((src.rotationDeg ?? 0) + (rad * 180) / Math.PI) % 360,
      });
    }
    if (copies.length) ds.addSweepSolids(solid.roomId, copies);
    created = copies.length;
  }
  if (created) toast.success(`Radial array created ${created} ${created === 1 ? 'copy' : 'copies'}.`);
  return created;
}
