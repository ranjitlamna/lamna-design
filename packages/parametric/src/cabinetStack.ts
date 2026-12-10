import type { Module, Point2D } from '@lamna/types';
import { modulePlanCorners } from './planDrawScale.js';
import { pointInPolygon } from './placementWarnings.js';

/**
 * Infurnia help 8271714, 8473086, 9662030, 9662097:
 * - Base H is carcass only. 720 + skirting 100 + countertop 40, then +12 mm floor tile.
 * - Wall / suspended H is the cabinet alone. No cornice, pelmet, or skirting.
 * - Tall, storage, shoe, crockery, dresser: cabinet rule without a stone top.
 *   H is carcass, skirting sits outside it, no counter.
 * - Vanity follows the base rule (skirting + counter outside H).
 * - Wardrobe H includes a 100 mm wooden skirting. Side panels run to the floor.
 *   Only front and back skirting (8473086).
 * - Partition and TV back panel: the typed height is the panel.
 */
export const INFURNIA_FLOOR_TILE_MM = 12;
export const INFURNIA_BASE_SKIRTING_MM = 100;
export const INFURNIA_WARDROBE_SKIRTING_MM = 100;
export const INFURNIA_COUNTERTOP_MM = 40;

export type CabinetHeightRule =
  | 'base-excludes-skirt-and-top'
  | 'floor-skirt'
  | 'includes-skirting'
  | 'on-tile'
  | 'as-entered';

export type CabinetStackStyle = {
  moduleId?: string;
  toeKick?: { enabled?: boolean; height?: number; depth?: number };
};

export interface CabinetStack {
  rule: CabinetHeightRule;
  floorTileMm: number;
  skirtingMm: number;
  /** Toe-kick setback from the front, mm. */
  skirtingRecessMm: number;
  carcassMm: number;
  countertopMm: number;
  /** Bottom of the plinth above the structural slab. */
  elevationMm: number;
  carcassBottomMm: number;
  carcassTopMm: number;
  /** Top of the counter, or carcass top when there is no counter. Includes tile. */
  assemblyTopMm: number;
}

function slugOf(catalogItemId?: string): string {
  if (!catalogItemId) return '';
  return (catalogItemId.split(':').pop() ?? catalogItemId).toLowerCase();
}

export function cabinetCategoryFromCatalogId(catalogItemId?: string): string | undefined {
  const slug = slugOf(catalogItemId);
  if (!slug) return undefined;
  if (/^wloft/.test(slug)) return 'wardrobe-loft';
  if (/^(wh|ws|wwi|wcorn)-/.test(slug)) return 'wardrobe';
  if (/^(kbase|ksink|kpull|kroll)/.test(slug)) return 'kitchen-base';
  if (/^(kwall|khood|kmw)/.test(slug) || /^kcorn-wall/.test(slug)) return 'kitchen-wall';
  if (/^kcorn-base/.test(slug)) return 'kitchen-corner';
  if (/^ktall/.test(slug)) return 'kitchen-tall';
  if (/^kapp-/.test(slug)) return 'kitchen-appliance';
  if (/^bath-vanity/.test(slug)) return 'bath-vanity';
  if (/^bath-mirror/.test(slug)) return 'bath-mirror';
  if (/^tv-susp/.test(slug)) return 'tv-suspended';
  if (/^tv-back/.test(slug)) return 'tv-back';
  if (/^tv-/.test(slug)) return 'tv-unit';
  if (/^part-/.test(slug)) return 'partition';
  if (/^liv-float/.test(slug)) return 'living-float';
  if (/^(bed-|din-|entry-|stor-|liv-|bath-linen)/.test(slug)) return 'floor-storage';
  return undefined;
}

export function wallMounted(
  mod: Pick<Module, 'type' | 'catalogItemId'>,
  category?: string | null
): boolean {
  if (mod.type === 'wall') return true;
  const slug = slugOf(mod.catalogItemId);
  const cat = (category ?? cabinetCategoryFromCatalogId(mod.catalogItemId) ?? '').toLowerCase();
  if (cat.includes('loft') || cat.includes('wall') || cat === 'tv-suspended' || cat === 'bath-mirror') {
    return true;
  }
  return /^(kwall|khood|kmw|kcorn-wall|wloft|tv-susp|bath-mirror)/.test(slug);
}

export function cabinetHeightRule(input: {
  moduleType: string;
  category?: string | null;
  heightMm: number;
  depthMm: number;
  catalogItemId?: string;
}): CabinetHeightRule {
  const slug = slugOf(input.catalogItemId);
  const cat = (input.category ?? cabinetCategoryFromCatalogId(input.catalogItemId) ?? '').toLowerCase();
  if (input.moduleType === 'wall' || input.moduleType === 'massing') return 'as-entered';
  if (cat.includes('loft') || /^wloft/.test(slug)) return 'as-entered';
  if (
    cat.includes('wall') ||
    cat === 'tv-suspended' ||
    cat === 'bath-mirror' ||
    cat === 'living-float' ||
    /^(kwall|khood|kmw|kcorn-wall|tv-susp|bath-mirror|liv-float)/.test(slug)
  ) {
    return 'as-entered';
  }
  if (cat === 'tv-back' || /^tv-back/.test(slug)) return 'as-entered';
  if (cat === 'partition' || /^part-/.test(slug)) return 'on-tile';
  const wardrobe =
    (cat.includes('wardrobe') && !cat.includes('loft')) || /^(wh|ws|wwi|wcorn)-/.test(slug);
  if (wardrobe && input.heightMm >= 1500) return 'includes-skirting';
  if ((cat === 'bath-vanity' || /^bath-vanity/.test(slug)) && input.heightMm <= 1200) {
    return 'base-excludes-skirt-and-top';
  }
  const appliance = cat.includes('kitchen-appliance') || /^kapp-/.test(slug);
  if (appliance && input.heightMm > 1100) return 'floor-skirt';
  const kitchenBase =
    cat.includes('kitchen-base') ||
    cat.includes('kitchen-corner') ||
    cat === 'kitchen' ||
    /^(kbase|ksink|kpull|kroll|kcorn-base)/.test(slug) ||
    (appliance && input.heightMm <= 1100);
  if (kitchenBase && input.heightMm <= 1100 && input.depthMm >= 400 && input.moduleType !== 'wall') {
    return 'base-excludes-skirt-and-top';
  }
  if (cat.includes('tall') || /^ktall/.test(slug)) return 'floor-skirt';
  const storage =
    cat === 'floor-storage' ||
    cat.includes('bedroom') ||
    cat.includes('dining') ||
    cat.includes('entry') ||
    cat.includes('living-storage') ||
    cat.includes('bath-storage') ||
    cat === 'tv-unit' ||
    /^(bed-|din-|entry-|stor-|liv-book|tv-low|tv-tall|tv-combo|bath-linen)/.test(slug);
  if (storage && input.heightMm >= 400 && input.moduleType !== 'wall') return 'floor-skirt';
  const floorBase =
    (input.moduleType === 'base' || input.moduleType === 'corner') &&
    input.heightMm >= 400 &&
    input.heightMm <= 1100 &&
    input.depthMm >= 500;
  if (!cat && floorBase) return 'base-excludes-skirt-and-top';
  return 'as-entered';
}

function skirtingMm(rule: CabinetHeightRule, style: CabinetStackStyle | undefined, heightMm: number, overrideMm?: number): number {
  if (rule === 'as-entered' || rule === 'on-tile') return 0;
  const toe = style?.toeKick;
  const fallback = rule === 'includes-skirting' ? INFURNIA_WARDROBE_SKIRTING_MM : INFURNIA_BASE_SKIRTING_MM;
  const requested = overrideMm ?? (toe?.enabled === false ? 0 : toe?.height ?? fallback);
  const capped = Math.max(0, Math.min(requested, 300));
  if (rule === 'includes-skirting') return Math.min(capped, Math.max(0, heightMm - 50));
  return capped;
}

export function resolveCabinetStack(
  mod: Pick<Module, 'type' | 'height' | 'depth' | 'catalogItemId' | 'countertopSpec' | 'skirtingSpec'>,
  style?: CabinetStackStyle,
  category?: string | null,
  opts?: { countertopMm?: number }
): CabinetStack {
  const cat = category ?? cabinetCategoryFromCatalogId(mod.catalogItemId);
  const rule = cabinetHeightRule({
    moduleType: mod.type,
    category: cat,
    heightMm: mod.height,
    depthMm: mod.depth,
    catalogItemId: mod.catalogItemId,
  });
  const tile = rule === 'as-entered' ? 0 : INFURNIA_FLOOR_TILE_MM;
  const skirt = skirtingMm(rule, style, mod.height, mod.skirtingSpec?.heightMm);
  const recess = skirt > 0 ? (style?.toeKick?.depth ?? 60) : 0;
  if (rule === 'base-excludes-skirt-and-top' || rule === 'floor-skirt') {
    const counter =
      rule === 'floor-skirt'
        ? 0
        : opts?.countertopMm != null
          ? Math.max(0, opts.countertopMm)
          : (mod.countertopSpec?.thicknessMm ?? INFURNIA_COUNTERTOP_MM);
    const carcassBottom = tile + skirt;
    const carcassTop = carcassBottom + mod.height;
    return {
      rule,
      floorTileMm: tile,
      skirtingMm: skirt,
      skirtingRecessMm: recess,
      carcassMm: mod.height,
      countertopMm: counter,
      elevationMm: tile,
      carcassBottomMm: carcassBottom,
      carcassTopMm: carcassTop,
      assemblyTopMm: carcassTop + counter,
    };
  }
  if (rule === 'includes-skirting') {
    const carcassBottom = tile;
    return {
      rule,
      floorTileMm: tile,
      skirtingMm: skirt,
      skirtingRecessMm: 0,
      carcassMm: mod.height,
      countertopMm: 0,
      elevationMm: tile,
      carcassBottomMm: carcassBottom,
      carcassTopMm: carcassBottom + mod.height,
      assemblyTopMm: carcassBottom + mod.height,
    };
  }
  if (rule === 'on-tile') {
    return {
      rule,
      floorTileMm: tile,
      skirtingMm: 0,
      skirtingRecessMm: 0,
      carcassMm: mod.height,
      countertopMm: 0,
      elevationMm: tile,
      carcassBottomMm: tile,
      carcassTopMm: tile + mod.height,
      assemblyTopMm: tile + mod.height,
    };
  }
  return {
    rule,
    floorTileMm: 0,
    skirtingMm: 0,
    skirtingRecessMm: 0,
    carcassMm: mod.height,
    countertopMm: 0,
    elevationMm: 0,
    carcassBottomMm: 0,
    carcassTopMm: mod.height,
    assemblyTopMm: mod.height,
  };
}

/**
 * Centre of the height the inspector edits.
 * Wall units hang with their bottom at 1400 mm. Floor units use the carcass centre.
 */
export function moduleStatedHeightCenterYMm(
  mod: Pick<Module, 'type' | 'height' | 'depth' | 'catalogItemId' | 'countertopSpec' | 'skirtingSpec' | 'mountBottomMm'>,
  style?: CabinetStackStyle,
  category?: string | null
): number {
  if (mod.type === 'massing') return (mod.mountBottomMm ?? 0) + mod.height / 2;
  if (wallMounted(mod, category)) return (mod.mountBottomMm ?? 1400) + mod.height / 2;
  const stack = resolveCabinetStack(mod, style, category);
  if (stack.rule === 'as-entered') return mod.height / 2;
  return stack.carcassBottomMm + stack.carcassMm / 2;
}

/** World Y of the carcass bbox centre, mm. Wall units stay at the 1400 mm mount. */
export function moduleCarcassCenterYMm(
  mod: Pick<Module, 'type' | 'height' | 'depth' | 'catalogItemId' | 'countertopSpec' | 'skirtingSpec' | 'mountBottomMm'>,
  style?: CabinetStackStyle,
  category?: string | null
): number {
  if (mod.type === 'massing') return (mod.mountBottomMm ?? 0) + mod.height / 2;
  if (wallMounted(mod, category)) return (mod.mountBottomMm ?? 1400) + mod.height / 2;
  const stack = resolveCabinetStack(mod, style, category);
  if (stack.rule === 'as-entered') return mod.height / 2;
  return stack.carcassBottomMm + stack.carcassMm / 2;
}

/**
 * World Z centre for a single IFC box of `module.height`.
 * Walls stay on the slab (existing IFC placement). Base boxes are the carcass.
 * Wardrobe boxes are the stated height, skirting included, on the tile.
 */
export function moduleIfcCenterZMm(
  mod: Pick<Module, 'type' | 'height' | 'depth' | 'catalogItemId' | 'countertopSpec' | 'skirtingSpec' | 'mountBottomMm'>
): number {
  if (mod.mountBottomMm != null) return mod.mountBottomMm + mod.height / 2;
  if (mod.type === 'wall' || mod.type === 'massing') return mod.height / 2;
  const stack = resolveCabinetStack(mod);
  if (stack.rule === 'as-entered') return mod.height / 2;
  return stack.carcassBottomMm + stack.carcassMm / 2;
}

export function worktopTopZForModules(
  modules: Module[],
  opts?: { thicknessMm?: number; styles?: CabinetStackStyle[] }
): number {
  let top = 0;
  const thickness = opts?.thicknessMm ?? INFURNIA_COUNTERTOP_MM;
  for (const m of modules) {
    if (!m) continue;
    const style = opts?.styles?.find((s) => s.moduleId === m.id);
    const stack = resolveCabinetStack(m, style, undefined, { countertopMm: thickness });
    if (stack.assemblyTopMm > top) top = stack.assemblyTopMm;
  }
  return top;
}

/** Saved worktops used `topZ = max(module.height)`. Lift those to the stack. */
export function displayWorktopTopZ(
  worktop: { topZ: number; thickness: number; polygon: Point2D[] },
  modules: Module[],
  styles?: CabinetStackStyle[]
): number {
  const covered = modules.filter((m) => {
    if (m.hidden) return false;
    const stack = resolveCabinetStack(m, styles?.find((s) => s.moduleId === m.id));
    if (stack.rule !== 'base-excludes-skirt-and-top') return false;
    const [a, , c] = modulePlanCorners(m);
    return pointInPolygon({ x: (a!.x + c!.x) / 2, y: (a!.y + c!.y) / 2 }, worktop.polygon);
  });
  if (!covered.length) return worktop.topZ;
  const legacy = Math.max(...covered.map((m) => m.height));
  const next = worktopTopZForModules(covered, { thicknessMm: worktop.thickness, styles });
  if (Math.abs(worktop.topZ - legacy) < 1.5) return next;
  return worktop.topZ;
}
