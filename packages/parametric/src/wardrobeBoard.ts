import type { Module, WardrobeInternal } from '@lamna/types';
import { backSpec, shelfCenterZMm, shelfDepthMm, shelfFrontRevealMm, shelfSpanMm } from './carcassConstruction.js';
import { resolveCabinetStack, type CabinetStackStyle } from './cabinetStack.js';

export function isFinishableWardrobeInsert(kind: WardrobeInternal['kind']): boolean {
  return ['vertical-divider', 'horizontal-partition', 'shelf', 'drawer', 'divisional-shutter'].includes(kind);
}

/** Fixed internal boards, in millimetres about the host carcass centre. */
export function wardrobeBoard(mod: Module, insert: WardrobeInternal, style?: CabinetStackStyle) {
  const vertical = insert.kind === 'vertical-divider';
  if (!vertical && insert.kind !== 'horizontal-partition' && insert.kind !== 'shelf') return null;
  const back = backSpec(mod);
  const front = shelfFrontRevealMm(mod);
  const innerDepth = shelfDepthMm(mod.depth, front, back.thick + back.offset);
  const span = shelfSpanMm(mod.width, mod.thick);
  const stack = resolveCabinetStack(mod, style);
  const plinth = stack.rule === 'includes-skirting' ? stack.skirtingMm : 0;
  const clearance = stack.carcassMm - plinth - mod.thick * 2;
  if (Math.min(innerDepth, span, clearance) < 1) return null;
  const gauge = Math.min(insert.boardThicknessMm ?? 18, vertical ? span : clearance);
  const width = vertical ? gauge : Math.min(insert.width, span);
  const height = vertical ? Math.min(insert.height, clearance) : gauge;
  const depth = Math.min(insert.boardDepthMm ?? innerDepth, innerDepth);
  const u = Math.max(0, Math.min(insert.u, span - width));
  const v = Math.max(0, Math.min(insert.v, clearance - height));
  const x = (insert.anchor === 'right' ? 1 : -1) * (span / 2 - u - width / 2);
  const y = insert.anchor === 'top' ? stack.carcassMm / 2 - mod.thick - v - height / 2
    : -stack.carcassMm / 2 + plinth + mod.thick + v + height / 2;
  const origin: [number, number, number] = [x, y, shelfCenterZMm(mod.depth, depth, front)];
  const boxSize: [number, number, number] = [width, height, depth];
  return { origin, boxSize, material: insert.insertMaterial ?? 'White Laminate', stockCore: insert.stockCore,
    cutWidth: vertical ? height : width, cutLength: depth, thick: gauge };
}
