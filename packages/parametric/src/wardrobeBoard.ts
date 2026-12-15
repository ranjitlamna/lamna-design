import type { Module, WardrobeInternal } from '@lamna/types';
import { backSpec, shelfCenterZMm, shelfDepthMm, shelfFrontRevealMm, shelfSpanMm } from './carcassConstruction.js';
import { resolveCabinetStack, type CabinetStackStyle } from './cabinetStack.js';
import { architecturalLightGeometry } from './lighting.js';

const wardrobeRailFinishes = {
  standard: { materialName: 'Satin wardrobe hardware', color: '#9ca3af', metalness: .72, roughness: .35 },
  'satin-brass': { materialName: 'satin-brass', color: '#d9b77a', metalness: 1, roughness: .32 },
  'matte-black': { materialName: 'matte-black', color: '#242326', metalness: 0, roughness: .45 },
} as const;

export function wardrobeRailFinish(finish?: WardrobeInternal['railFinish']) {
  return wardrobeRailFinishes[finish ?? 'standard'];
}

/** The hanging rail sits inside the opening, in cabinet-local millimetres. */
export function wardrobeRail(mod: Module, insert: WardrobeInternal, style?: CabinetStackStyle) {
  if ((insert.kind !== 'hanger-rod' && insert.kind !== 'clothing-rail') || insert.anchor !== 'shutter') return null;
  const stack = resolveCabinetStack(mod, style);
  const plinth = stack.rule === 'includes-skirting' ? stack.skirtingMm : 0;
  const span = shelfSpanMm(mod.width, mod.thick);
  const back = backSpec(mod);
  const front = mod.depth / 2 - shelfFrontRevealMm(mod);
  const rear = -mod.depth / 2 + back.thick + back.offset;
  const bottom = -stack.carcassMm / 2 + plinth + mod.thick;
  const top = stack.carcassMm / 2 - mod.thick;
  const diameter = insert.rodDiameterMm ?? (insert.kind === 'hanger-rod' ? 25 : 20);
  const length = Math.min(insert.width, span);
  if (length < 1 || front - rear < diameter || top - bottom < diameter) return null;
  const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));
  const radius = diameter / 2;
  const origin: [number, number, number] = [
    clamp(insert.u, (length - span) / 2, (span - length) / 2),
    clamp(bottom + (insert.rodHeightFromBottomMm ?? (top - bottom) * .55) + insert.v, bottom + radius, top - radius),
    (front + rear) / 2,
  ];
  return { origin, length, diameter };
}

/** Housing mount in cabinet-local millimetres, with +Z toward the doors. */
export function wardrobeLedStrip(mod: Module, insert: WardrobeInternal, style?: CabinetStackStyle) {
  if (insert.kind !== 'led-strip') return null;
  const stack = resolveCabinetStack(mod, style);
  const plinth = stack.rule === 'includes-skirting' ? stack.skirtingMm : 0;
  const halfWidth = mod.width / 2 - mod.thick;
  const front = mod.depth / 2 - shelfFrontRevealMm(mod);
  const back = backSpec(mod);
  const rear = -mod.depth / 2 + back.thick + back.offset;
  const top = stack.carcassMm / 2 - mod.thick;
  const bottom = -stack.carcassMm / 2 + plinth + mod.thick;
  const onSide = insert.anchor === 'left' || insert.anchor === 'right';
  const length = Math.min(insert.width, (onSide ? front - rear : 2 * halfWidth) - 2);
  if (length < 1 || front - rear < 16 || 2 * halfWidth < 16 || top - bottom < 10) return null;
  const aim = insert.anchor === 'shutter' ? insert.ledAim : undefined;
  const rotationDeg = onSide ? 90 : aim ? 180 : 0;
  const profileDirection = insert.anchor === 'bottom' ? 'up' as const
    : aim === 'cabinet-back-shallow' ? 'shallow-down' as const
      : aim === 'cabinet-back-down' ? 'diagonal-down' as const
        : aim === 'cabinet-back' ? 'side' as const : undefined;
  const housing = architecturalLightGeometry({ style: 'shelf-strip', length, rotationDeg, profileDirection })!;
  const tiltedExtent = housing.tiltedCasing && -2 * housing.tiltedCasing.centerZ;
  const halfDepth = housing.tiltedCasing
    ? (housing.depth * Math.cos(housing.tiltedCasing.tilt) - housing.height * Math.sin(housing.tiltedCasing.tilt)) / 2
    : housing.depth / 2;
  const mountHeight = tiltedExtent ?? housing.height;
  if (front - rear < 2 * halfDepth + 2 || top - bottom < mountHeight + 2) return null;
  const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));
  let x = clamp(-halfWidth + insert.u + length / 2, -halfWidth + length / 2 + 1, halfWidth - length / 2 - 1);
  let z = front - halfDepth - 1;
  let y = top - 1;
  if (onSide) {
    x = (halfWidth - halfDepth - 1) * (insert.anchor === 'left' ? -1 : 1);
    z = clamp(rear + insert.v + length / 2, rear + length / 2 + 1, front - length / 2 - 1);
    y = clamp(bottom + insert.u, bottom + housing.height + 1, top - 1);
  } else if (insert.anchor === 'back') {
    z = rear + halfDepth + 1;
    y = clamp(bottom + insert.v, bottom + housing.height + 1, top - 1);
  } else if (insert.anchor === 'top' || insert.anchor === 'bottom') {
    z = clamp(rear + halfDepth + 1 + insert.v, rear + halfDepth + 1, front - halfDepth - 1);
    if (insert.anchor === 'bottom') y = bottom + housing.height + 1;
  } else {
    y = clamp(top - 1 - insert.v, bottom + mountHeight + 1, top - 1);
    z = Math.max(rear + halfDepth + 1, z - (insert.ledInsetFromFrontMm ?? 0));
  }
  return { x, y, z, length, rotationDeg, profileDirection, housing,
    lumens: length / 1000 * (insert.ledLumensPerM ?? 900), kelvin: insert.ledKelvin ?? 4000 };
}

export function isFinishableWardrobeInsert(kind: WardrobeInternal['kind']): boolean {
  return ['vertical-divider', 'horizontal-partition', 'shelf', 'drawer', 'divisional-shutter'].includes(kind);
}

export function supportsClearWardrobeShelf(kind: WardrobeInternal['kind']): boolean {
  return kind === 'horizontal-partition' || kind === 'shelf';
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
