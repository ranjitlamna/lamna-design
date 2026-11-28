import type { Module, ModuleStyle, Point2D } from '@lamna/types';

import { runnerArticle } from './builtInSupplyCatalog.js';
import { modulePlanCorners } from './planDrawScale.js';
import { drawerCavityDepth, splitBackJoint } from './carcassConstruction.js';

export type DoorStyleOption = ModuleStyle['doorStyle'] | undefined;

/** Ray-cast point-in-polygon (shared by placement + room bounds checks). */
export function pointInPolygon(p: Point2D, polygon: Point2D[]): boolean {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]!;
    const b = polygon[j]!;
    const intersect =
      a.y > p.y !== b.y > p.y &&
      p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y || Number.EPSILON) + a.x;
    if (intersect) inside = !inside;
  }
  return inside;
}

function footprint(
  m: Pick<Module, 'x' | 'y' | 'width' | 'depth' | 'orientation'>
): { x: number; y: number; w: number; d: number } {
  const corners = modulePlanCorners(m);
  const xs = corners.map(p => p.x), ys = corners.map(p => p.y);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, d: Math.max(...ys) - y };
}

function gapAlongX(
  a: { x: number; y: number; w: number; d: number },
  b: { x: number; y: number; w: number; d: number }
): number | null {
  if (a.y + a.d <= b.y || b.y + b.d <= a.y) return null;
  if (a.x + a.w <= b.x) return b.x - (a.x + a.w);
  if (b.x + b.w <= a.x) return a.x - (b.x + b.w);
  return null;
}

function gapAlongY(
  a: { x: number; y: number; w: number; d: number },
  b: { x: number; y: number; w: number; d: number }
): number | null {
  if (a.x + a.w <= b.x || b.x + b.w <= a.x) return null;
  if (a.y + a.d <= b.y) return b.y - (a.y + a.d);
  if (b.y + b.d <= a.y) return a.y - (b.y + b.d);
  return null;
}

function isSwing(style: DoorStyleOption): boolean {
  return Boolean(style && style !== 'open');
}

/**
 * T-W7a — flag when two swing-door cabinets sit side-by-side with less than
 * `minClearanceMm` between carcass fronts (hinge swing arc heuristic).
 */
export function computeAdjacentSwingDoorWarnings(
  candidate: Pick<Module, 'id' | 'x' | 'y' | 'width' | 'depth' | 'orientation'>,
  candidateDoorStyle: DoorStyleOption,
  others: Array<Pick<Module, 'id' | 'x' | 'y' | 'width' | 'depth' | 'orientation'>>,
  doorStyleByModuleId: Record<string, DoorStyleOption> | undefined,
  minClearanceMm = 450
): string[] {
  if (!isSwing(candidateDoorStyle)) return [];
  const a = footprint(candidate);
  const warnings: string[] = [];
  for (const o of others) {
    const style = doorStyleByModuleId?.[o.id];
    if (!isSwing(style)) continue;
    const b = footprint(o);
    const gx = gapAlongX(a, b);
    const gy = gapAlongY(a, b);
    const g = gx != null ? gx : gy != null ? gy : null;
    if (g != null && g >= 0 && g < minClearanceMm) {
      warnings.push('adjacent-swing-door');
      break;
    }
  }
  return warnings;
}

/** True when every footprint corner lies inside the room polygon. */
export function moduleFootprintInsidePolygon(
  m: Pick<Module, 'x' | 'y' | 'width' | 'depth' | 'orientation'>,
  polygon: Point2D[]
): boolean {
  if (polygon.length < 3) return true;
  return modulePlanCorners(m).every((c) => pointInPolygon(c, polygon));
}

/** T3 — flag when any footprint corner exits the room polygon (L-shape dead zones). */
export function computeOutsideRoomWarnings(
  candidate: Pick<Module, 'x' | 'y' | 'width' | 'depth' | 'orientation'>,
  roomPolygon: Point2D[]
): string[] {
  if (roomPolygon.length < 3) return [];
  return moduleFootprintInsidePolygon(candidate, roomPolygon) ? [] : ['outside-room'];
}

export interface OperatingFitIssue {
  code: 'drawer-back' | 'hinge-width' | 'corner-access' | 'shelf-span';
  message: string;
}

/**
 * Construction checks a designer can correct before issue.
 * These are geometric limits, not a signed manufacturer sheet.
 */
type RunnerModule = Pick<Module, 'depth' | 'width' | 'catalogAccessoryRefs' | 'backOffsetMm' | 'backThickMm' | 'slidingFront' | 'catalogItemId'> & { thick?: number; drawers?: number };

/** A pinned supplier minimum takes precedence over the nominal runner length. Old
 * variants may only have an explicit mm label. Never infer dimensions from a SKU. */
export function runnerDepthRequirement(ref: NonNullable<Module['catalogAccessoryRefs']>[number]): number | undefined {
  const article = runnerArticle({catalogItemId: ref.catalogItemId, sku: ref.hardwareSku, brand: ref.hardwareVariant?.brand});
  if (article) return Math.max(article.depth, ref.hardwareVariant?.requiresMinSpaceMm ?? 0);
  const tandem450 = [ref.hardwareSku, ref.catalogItemId].some(key => key === 'TANDEM-450' || key === 'hw-tandem-450');
  if (!tandem450 && !['runner', 'slide', 'bottle_pullout'].includes(ref.role ?? '')) return;
  const variant = ref.hardwareVariant;
  const mmLabel = /^(\d+(?:\.\d+)?)\s*mm$/i.exec(variant?.sizeLabel.trim() ?? '');
  return variant?.requiresMinSpaceMm ?? variant?.nominalSizeMm ?? (mmLabel ? Number(mmLabel[1]) : tandem450 ? 450 : undefined);
}

export function selectedRunnerIssue(mod: RunnerModule): string | undefined {
  for (const ref of mod.catalogAccessoryRefs ?? []) {
    const exact = runnerArticle({catalogItemId:ref.catalogItemId,sku:ref.hardwareSku,brand:ref.hardwareVariant?.brand});
    if (exact && mod.drawers !== undefined && mod.drawers > 0 && (ref.qty ?? 1) !== mod.drawers) {
      return exact.sku+' needs one pair per drawer. Set the hardware quantity to '+mod.drawers+'.';
    }
    const required = runnerDepthRequirement(ref);
    if (!required) continue;
    const available = drawerCavityDepth({ ...mod, thick: mod.thick ?? 18 });
    if (available < required) {
      const mm = (value: number) => Number(value.toFixed(3));
      return `${ref.hardwareSku ?? ref.hardwareVariant?.name ?? ref.catalogItemId} requires ${mm(required)} mm of clear drawer depth, with ${mm(available)} mm available. Increase cavity depth by ${mm(required - available)} mm or select a shorter runner.`;
    }
  }
}

export function operatingFitIssues(mod: {
  id: string;
  type?: string;
  width: number;
  depth: number;
  height?: number;
  drawers?: number;
  shelves?: number;
  thick?: number;
  backJoint?: Module['backJoint'];
  catalogItemId?: string;
  catalogAccessoryRefs?: Module['catalogAccessoryRefs'];
  backOffsetMm?: number;
  backThickMm?: number;
  slidingFront?: Module['slidingFront'];
}): OperatingFitIssue[] {
  const issues: OperatingFitIssue[] = [];
  const id = `${mod.catalogItemId ?? ''} ${mod.id} ${mod.type ?? ''}`.toLowerCase();
  const corner = id.includes('corner');
  if (corner && mod.width < 800) {
    issues.push({
      code: 'corner-access',
      message: 'Corner unit is under 800 mm. The door cannot clear the return. Catalog limit, not a signed manufacturer sheet.',
    });
  }
  const selected = selectedRunnerIssue(mod);
  if (selected) issues.push({ code: 'drawer-back', message: selected });
  else if (!mod.catalogAccessoryRefs?.some(r => runnerDepthRequirement(r) !== undefined) && (mod.drawers ?? 0) > 0 && mod.depth < 450) {
    issues.push({
      code: 'drawer-back',
      message: 'Drawer carcass is under 450 mm deep. Catalog runner TANDEM-450 needs that depth. Not a signed manufacturer sheet.',
    });
  }
  const hinged = (mod.drawers ?? 0) === 0 && (mod.type === 'base' || mod.type === 'wall' || (mod.height ?? 0) >= 1800);
  if (hinged && mod.width > 0 && mod.width < 250) {
    issues.push({
      code: 'hinge-width',
      message: 'Opening is under 250 mm. Catalog hinge BLUM-110 is not placed on an opening that narrow. Not a signed manufacturer sheet.',
    });
  }
  const thick = mod.thick ?? 18;
  const joint = splitBackJoint({ ...mod, thick, drawers: mod.drawers ?? 0 });
  const span = joint ? Math.max(...joint.clearSpans) : mod.width - 2 * thick;
  if ((mod.shelves ?? 0) > 0 && span > 900) {
    issues.push({
      code: 'shelf-span',
      message: `Clear shelf span ${Number(span.toFixed(2))} mm exceeds the 900 mm catalogue check. Review the board, shelf load and supports.`,
    });
  }
  return issues;
}
