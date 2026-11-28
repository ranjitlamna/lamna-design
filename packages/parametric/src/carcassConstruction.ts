import { catalogueDrawerVariant, hettichDrawerPlanningProfile, manufacturerMetalDrawers, tandemBox } from './componentFittingProfiles.js';
import { runnerArticle } from './builtInSupplyCatalog.js';
import type { Module, PanelType } from '@lamna/types';
import { getEdgeForPanel } from './edge.js';
import type { PanelRole } from './explodedView.js';

/** Back board sits this far in from the rear face of the carcass. */
export const DEFAULT_BACK_OFFSET_MM = 12;
/** Back board thickness. The 12 mm setback plus this board puts the inner face 20 mm in. */
export const DEFAULT_BACK_THICK_MM = 8;
/** Shelf stops this far behind the front face of a hinged carcass. */
export const SHELF_FRONT_REVEAL_MM = 40;
/** Sliding-wardrobe shelf stops this far behind the front. */
export const SLIDING_SHELF_FRONT_REVEAL_MM = 100;
/** Default rear gap: setback 12 mm + back board 8 mm. The live gap is setback + thickness. */
export const SHELF_BACK_CLEAR_MM = DEFAULT_BACK_OFFSET_MM + DEFAULT_BACK_THICK_MM;
/** Air each side of an adjustable shelf so the System32 pins can take it. */
export const SHELF_SIDE_CLEAR_MM = 0.5;
export const SHUTTER_GAP_MM = 1;
export const TOP_RAIL_DEPTH_MM = 100;
export const DRAWER_SET_MM = 200;
export const DRAWER_BOX_H_MM = 150;
export const DRAWER_FRONT_H_MM = 85;
export const DRAWER_CHANNEL_MM = 13.5;
export const DRAWER_BOTTOM_OFFSET_MM = 12;
export const DRAWER_BOTTOM_EXT_MM = 5;
export const DRAWER_BOTTOM_THICK_MM = 8;
export const DRAWER_SIDE_THICK_MM = 18;
/** Sliding wardrobe top is narrower than the opening. */
export const SLIDING_TOP_REDUCTION_MM = 17;
/** Sliding wardrobe sides run past the front of the carcass. */
export const SLIDING_SIDE_EXTENSION_MM = 32;
export const TWO_LEAF_MIN_WIDTH_MM = 800;

/** Outside gaps and the centre reveal share the opening with the finished leaves. */
export function hingedFrontLayout(width: number, reveal = SHUTTER_GAP_MM, centreGap = reveal, shutterCount?: 1 | 2) {
  const count = shutterCount ?? (width > TWO_LEAF_MIN_WIDTH_MM ? 2 : 1);
  return { count, width: (width - 2 * reveal - (count - 1) * centreGap) / count };
}
/** Shortest shelf we will cut. Shallower boxes (TV backs) get no shelf. */
const MIN_SHELF_DEPTH_MM = 40;
/** Keep at least this much shelf when the back board is pulled forward. */
const MIN_SHELF_WHEN_PULLING_MM = 80;

export interface ConstructionModule {
  catalogAccessoryRefs?: Module['catalogAccessoryRefs'];
  type: string;
  width: number;
  height: number;
  depth: number;
  thick: number;
  shelves: number;
  drawers: number;
  drawerFrontGapMm?: number;
  hingedShutterCount?: 1 | 2;
  shutterMounting?: Module['shutterMounting'];
  catalogItemId?: string;
  backOffsetMm?: number;
  backThickMm?: number;
  backJoint?: Module['backJoint'];
  shutterWidthMm?: number;
  slidingFront?: Module['slidingFront'];
  edgeBands?: {
    front?: string;
    back?: string;
    left?: string;
    right?: string;
  };
  skirtingSpec?: { thicknessMm?: number; material?: string };
}

export interface StackCut {
  rule: string;
  skirtingMm: number;
  skirtingRecessMm: number;
}

export interface ShopBoard {
  info?: string;
  idSuffix: string;
  name: string;
  type: PanelType;
  role: PanelRole;
  width: number;
  length: number;
  thick: number;
  origin: [number, number, number];
  boxSize: [number, number, number];
  axis: [number, number, number];
  edges?: { f: string; b: string; l: string; r: string };
}

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

export function slugOf(catalogItemId?: string): string {
  if (!catalogItemId) return '';
  return (catalogItemId.split(':').pop() ?? catalogItemId).toLowerCase();
}

export function isSlidingWardrobe(mod: Pick<ConstructionModule, 'catalogItemId'>): boolean {
  return /^ws-/.test(slugOf(mod.catalogItemId));
}

export function splitBackJoint(mod: Pick<ConstructionModule, 'backJoint' | 'catalogItemId' | 'width' | 'thick' | 'drawers'>) {
  if (!mod.backJoint || !isSlidingWardrobe(mod)) return undefined;
  const t = mod.thick;
  const bays = mod.backJoint.bays ?? 2;
  const shelfClear = 40 + 2 * SHELF_SIDE_CLEAR_MM;
  const shelfEnd = 1.5 * t + shelfClear;
  const drawerEnd = 2.5 * t + 2 * DRAWER_CHANNEL_MM + 2 * Math.min(t, DRAWER_SIDE_THICK_MM) + 40;
  const min = Math.ceil(mod.drawers ? Math.max(drawerEnd, shelfEnd) : shelfEnd);
  const max = Math.floor(mod.width - shelfEnd - (bays - 2) * (shelfClear + t));
  if (max < min) return undefined;
  const equalClear = (mod.width - (bays + 1) * t) / bays;
  const fromLeft = clamp(mod.backJoint.fromLeftMm ?? (1.5 * t + equalClear), min, max);
  const pitch = (mod.width - t / 2 - fromLeft) / (bays - 1);
  const axes = Array.from({ length: bays - 1 }, (_, i) => Number((fromLeft + i * pitch).toFixed(3)));
  const clearSpans = [...axes.map(value => value - t / 2), mod.width - t]
    .map((right, i) => right - (i ? axes[i - 1]! + t / 2 : t));
  return { fromLeft: axes[0]!, axes, clearSpans, bays, min, max };
}

/** Closed inset doors. Widths include the actual overlap at each adjoining pair. */
export function slidingWardrobeLayout(mod: Pick<ConstructionModule, 'catalogItemId' | 'slidingFront' | 'width' | 'depth' | 'thick'>, reveal = SHUTTER_GAP_MM) {
  if (!isSlidingWardrobe(mod)) return undefined;
  const trackCount = /^ws-3t/.test(slugOf(mod.catalogItemId)) ? 3 : 2;
  const doorCount = clamp(Math.round(mod.slidingFront?.doorCount ?? trackCount), trackCount, 6);
  const opening = mod.width - 2 * (mod.thick + reveal);
  if (opening / doorCount < 40) return undefined;
  const overlapMm = clamp(mod.slidingFront?.overlapMm ?? 10, 0, Math.min(100, opening / (doorCount + 1)));
  const trackClearanceMm = clamp(mod.slidingFront?.trackClearanceMm ?? 4, 0, 30);
  const leafWidth = (opening + (doorCount - 1) * overlapMm) / doorCount;
  const pitch = leafWidth - overlapMm;
  const frontZ = mod.depth / 2 + SLIDING_SIDE_EXTENSION_MM - mod.thick / 2;
  const leaves = Array.from({ length: doorCount }, (_, index) => {
    const track = index % trackCount;
    const start = Math.round(index * leafWidth * 1000);
    const end = Math.round((index + 1) * leafWidth * 1000);
    const width = (end - start) / 1000;
    return { track: track + 1, width, x: -opening / 2 + start / 1000 - index * overlapMm + width / 2,
      z: frontZ - (trackCount - 1 - track) * (mod.thick + trackClearanceMm) };
  });
  return { trackCount, doorCount, overlapMm, trackClearanceMm, opening, leafWidth, pitch, leaves };
}

export function slidingLeafTravel(layout: NonNullable<ReturnType<typeof slidingWardrobeLayout>>, index: number) {
  const leaf = layout.leaves[index];
  if (!leaf) return { min: 0, max: 0 };
  let left = -layout.opening / 2, right = layout.opening / 2;
  for (const other of layout.leaves) {
    if (leaf === other || other.track !== leaf.track) continue;
    if (other.x < leaf.x) left = Math.max(left, other.x + other.width / 2 + SHUTTER_GAP_MM);
    else right = Math.min(right, other.x - other.width / 2 - SHUTTER_GAP_MM);
  }
  return { min: Math.min(0, Math.ceil(left - leaf.x + leaf.width / 2)) || 0,
    max: Math.max(0, Math.floor(right - leaf.x - leaf.width / 2)) };
}

export function isSink(mod: Pick<ConstructionModule, 'catalogItemId'>): boolean {
  return /ksink/.test(slugOf(mod.catalogItemId));
}

export function isRollingShutter(mod: Pick<ConstructionModule, 'catalogItemId'>): boolean {
  return /^kroll/.test(slugOf(mod.catalogItemId));
}

export function isBlindCorner(mod: Pick<ConstructionModule, 'catalogItemId'>): boolean {
  return /blind/.test(slugOf(mod.catalogItemId));
}

/** L-shape and magic corner. Blind, lazy, and diagonal stay rectangles. */
export function isLCornerModule(mod: Pick<ConstructionModule, 'catalogItemId'>): boolean {
  const slug = slugOf(mod.catalogItemId);
  return /magic/.test(slug) || /^(?:kcorn-(?:base|wall)-l|wcorn-l)-/.test(slug);
}

/** Carcass depth of each leg. The other number on the module is the return. */
export function lCornerNominalLegMm(mod: Pick<ConstructionModule, 'catalogItemId'>): number {
  const slug = slugOf(mod.catalogItemId);
  if (/wall-l/.test(slug)) return 320;
  if (/^wcorn-l-/.test(slug)) return 600;
  return 580;
}

export interface LCornerExtents {
  spanX: number;
  spanY: number;
  leg: number;
}

/**
 * Bounding square of an L or magic corner, plus the leg depth.
 * Older catalog rows stored the leg in `depth` (900 × 580 for a 900 × 900 L).
 * Those still draw as a square whose return equals the width.
 */
export function lCornerExtents(
  mod: Pick<ConstructionModule, 'catalogItemId' | 'width' | 'depth'>
): LCornerExtents | null {
  if (!isLCornerModule(mod)) return null;
  const nominal = lCornerNominalLegMm(mod);
  const legacy = Math.abs(mod.depth - nominal) <= 20 && mod.width > nominal + 80;
  const spanX = mod.width;
  const spanY = legacy ? mod.width : mod.depth;
  const leg = Math.round(legacy ? mod.depth : Math.min(nominal, spanX - 80, spanY - 80));
  if (leg < 80 || spanX < leg + 40 || spanY < leg + 40) return null;
  return { spanX, spanY, leg };
}

/** Plan polygon, module-local mm, origin at the back-left corner. Six corners, notch toward the room. */
export function lCornerPlanPoints(
  mod: Pick<ConstructionModule, 'catalogItemId' | 'width' | 'depth'>
): number[] | null {
  const ext = lCornerExtents(mod);
  if (!ext) return null;
  const { spanX, spanY, leg } = ext;
  return [0, 0, spanX, 0, spanX, leg, leg, leg, leg, spanY, 0, spanY];
}

/**
 * Depth written when a catalog card is dropped.
 * Sliding units that still advertise 650 or 700 land at 600.
 * An L whose card still stores the leg depth lands as a square return.
 */
export function placementDepthMm(item: {
  id?: string;
  catalogItemId?: string;
  defaultWidth: number;
  defaultDepth: number;
}): number {
  const id = item.catalogItemId ?? item.id;
  const probe = { catalogItemId: id, width: item.defaultWidth, depth: item.defaultDepth };
  if (/^ws-/.test(slugOf(id)) && (item.defaultDepth === 650 || item.defaultDepth === 700)) return 600;
  const ext = lCornerExtents(probe);
  if (ext && ext.spanY !== item.defaultDepth) return ext.spanY;
  return item.defaultDepth;
}

export function isWardrobeModule(
  mod: Pick<ConstructionModule, 'catalogItemId'>,
  category?: string | null
): boolean {
  if (category && /wardrobe/i.test(category) && !/loft/i.test(category)) return true;
  return /^(wh|ws|wwi|wcorn)-/.test(slugOf(mod.catalogItemId));
}

export function maxBackOffsetMm(depth: number, backThick: number, frontReveal = SHELF_FRONT_REVEAL_MM): number {
  return Math.max(0, depth - backThick - frontReveal - MIN_SHELF_WHEN_PULLING_MM);
}

export function backSpec(
  mod: Pick<ConstructionModule, 'depth' | 'backOffsetMm' | 'backThickMm' | 'catalogItemId'>
): {
  offset: number;
  thick: number;
} {
  const thick = clamp(mod.backThickMm ?? DEFAULT_BACK_THICK_MM, 4, 40);
  const front = shelfFrontRevealMm(mod);
  const offset = clamp(
    mod.backOffsetMm ?? DEFAULT_BACK_OFFSET_MM,
    0,
    maxBackOffsetMm(mod.depth, thick, front)
  );
  return { offset, thick };
}

/**
 * Drag along the back board's thickness. +Z (toward the room) increases the
 * setback. −Z decreases it. The carcass depth stays put.
 */
export function nextBackOffsetMm(
  mod: Pick<ConstructionModule, 'depth' | 'backOffsetMm' | 'backThickMm' | 'catalogItemId'>,
  normalZ: number,
  deltaMm: number
): number {
  const { thick } = backSpec(mod);
  const sign = normalZ >= 0 ? 1 : -1;
  const current = mod.backOffsetMm ?? DEFAULT_BACK_OFFSET_MM;
  const front = shelfFrontRevealMm(mod);
  return Math.round(clamp(current + deltaMm * sign, 0, maxBackOffsetMm(mod.depth, thick, front)));
}

export function shelfFrontRevealMm(
  mod: Pick<ConstructionModule, 'catalogItemId'>
): number {
  return isSlidingWardrobe(mod) ? SLIDING_SHELF_FRONT_REVEAL_MM : SHELF_FRONT_REVEAL_MM;
}

/** Shelf stops on the inner face of the back. A thinner board or a smaller setback lengthens it. */
export function shelfBackClearMm(offset: number, thick: number): number {
  return offset + thick;
}

export function shelfDepthMm(depth: number, frontReveal: number, backClear: number): number {
  return Math.round((depth - frontReveal - backClear) * 10) / 10;
}

export function shelfCenterZMm(depth: number, shelfLen: number, frontReveal: number): number {
  return depth / 2 - frontReveal - shelfLen / 2;
}

export function backCenterZMm(depth: number, offset: number, thick: number): number {
  return -depth / 2 + offset + thick / 2;
}

export function shelfSpanMm(width: number, thick: number): number {
  return Math.round((width - 2 * thick - 2 * SHELF_SIDE_CLEAR_MM) * 10) / 10;
}

export interface ShelfLayout {
  span: number;
  depth: number;
  centerZ: number;
  frontReveal: number;
  backClear: number;
}

export function shelfLayout(mod: ConstructionModule): ShelfLayout | null {
  const front = shelfFrontRevealMm(mod);
  const back = backSpec(mod);
  const backClear = shelfBackClearMm(back.offset, back.thick);
  const depth = shelfDepthMm(mod.depth, front, backClear);
  if (depth < MIN_SHELF_DEPTH_MM) return null;
  return {
    span: shelfSpanMm(mod.width, mod.thick),
    depth,
    centerZ: shelfCenterZMm(mod.depth, depth, front),
    frontReveal: front,
    backClear,
  };
}

export interface BackLayout {
  span: number;
  height: number;
  thick: number;
  offset: number;
  centerZ: number;
}

export function backLayout(mod: ConstructionModule): BackLayout {
  const back = backSpec(mod);
  return {
    span: Math.max(40, Math.round(mod.width - 2 * mod.thick)),
    height: Math.max(40, Math.round(mod.height - 2 * mod.thick)),
    thick: back.thick,
    offset: back.offset,
    centerZ: backCenterZMm(mod.depth, back.offset, back.thick),
  };
}

export function sideDepthMm(mod: ConstructionModule): number {
  return mod.depth + (isSlidingWardrobe(mod) ? SLIDING_SIDE_EXTENSION_MM : 0);
}

export function sideCenterZMm(mod: ConstructionModule): number {
  return isSlidingWardrobe(mod) ? SLIDING_SIDE_EXTENSION_MM / 2 : 0;
}

export function topSpanMm(mod: ConstructionModule): number {
  const span = mod.width - 2 * mod.thick;
  return span - (isSlidingWardrobe(mod) ? SLIDING_TOP_REDUCTION_MM : 0);
}

export function wantsDoor(mod: ConstructionModule): boolean {
  if (mod.drawers > 0) return false;
  if (mod.type === 'open' || mod.type === 'massing') return false;
  if (isRollingShutter(mod) || isSlidingWardrobe(mod)) return false;
  const slug = slugOf(mod.catalogItemId);
  if (/^part-|^tv-back/.test(slug)) return false;
  if (mod.width < 80 || mod.height < 80) return false;
  return true;
}

export function panelEdgeBands(
  mod: Pick<ConstructionModule, 'edgeBands'>,
  panelName: string,
  keywords: Record<string, string>
): { f: string; b: string; l: string; r: string } {
  const fallback = getEdgeForPanel(panelName, keywords);
  const all = { f: fallback, b: fallback, l: fallback, r: fallback };
  const bands = mod.edgeBands;
  if (!bands || !Object.values(bands).some((v) => v && v.length > 0)) return all;
  const band = (key: 'front' | 'back' | 'left' | 'right', hidden = false): string => {
    const v = bands[key];
    if (hidden) return 'none';
    if (v == null || v === '') return fallback;
    if (v === 'none') return 'none';
    return v;
  };
  const n = panelName.toLowerCase();
  if (n.includes('left panel') || n === 'left side') {
    return { f: band('front'), b: band('back'), l: band('left'), r: 'none' };
  }
  if (n.includes('right panel') || n === 'right side') {
    return { f: band('front'), b: band('back'), l: 'none', r: band('right') };
  }
  if (n.includes('top')) return { f: band('front'), b: band('back'), l: band('left'), r: band('right') };
  if (n.includes('bottom')) return { f: band('front'), b: 'none', l: band('left'), r: band('right') };
  if (n.includes('shelf')) return { f: band('front'), b: 'none', l: 'none', r: 'none' };
  if (n.includes('shutter') || /drawer front/.test(n)) {
    return { f: band('front'), b: band('front'), l: band('front'), r: band('front') };
  }
  if (n.includes('back panel') || n === 'back') return { f: 'none', b: band('back'), l: 'none', r: 'none' };
  return all;
}

export interface DrawerPack {
  baySpan: number;
  frontSetback: number;
  n: number;
  setH: number;
  boxH: number;
  frontH: number;
  sideLen: number;
  sideT: number;
  innerW: number;
}

type DrawerCavity = Pick<ConstructionModule, 'width' | 'depth' | 'thick' | 'backOffsetMm' | 'backThickMm' | 'catalogItemId' | 'slidingFront'>;

function drawerFrontSetback(mod: DrawerCavity, sliding: ReturnType<typeof slidingWardrobeLayout>) {
  return sliding ? Math.max(SLIDING_SHELF_FRONT_REVEAL_MM,
    mod.depth / 2 - sliding.leaves[0]!.z + mod.thick / 2 + mod.thick + 22) : 0;
}

/** Distance from the closed drawer bay front to the inner face of its back board. */
export function drawerCavityDepth(mod: DrawerCavity, sliding = slidingWardrobeLayout(mod)) {
  const back = backSpec(mod);
  return Math.max(0, mod.depth - back.offset - back.thick - drawerFrontSetback(mod, sliding));
}

export function drawerPack(mod: ConstructionModule, frontOverride?: number, reveal = SHUTTER_GAP_MM): DrawerPack | null {
  if (mod.drawers <= 0) return null;
  if (mod.type === 'wall' || mod.type === 'massing') return null;
  const n = mod.drawers;
  const t = mod.thick;
  const interior = mod.height - 2 * t;
  if (interior < 40) return null;

  const sliding = slidingWardrobeLayout(mod, reveal);
  const frontSetback = drawerFrontSetback(mod, sliding);
  const selected = (mod.catalogAccessoryRefs ?? []).filter(r => r.role === 'runner' || r.role === 'slide');
  const ref = selected.length === 1 ? selected[0] : undefined;
  const runner = ref && runnerArticle({catalogItemId:ref.catalogItemId, sku:ref.hardwareSku, brand:ref.hardwareVariant?.brand});
  const sideT = Math.min(t, runner?.sideLimit ?? DRAWER_SIDE_THICK_MM, DRAWER_SIDE_THICK_MM);
  const sideLen = runner?.drawerLength ?? Math.round(drawerCavityDepth(mod, sliding));
  if (sideLen < 40) return null;
  // The left-hand drawer bay must clear the first parked door and support both runners.
  let baySpan = sliding ? sliding.leaves[0]!.width - 2 * sliding.overlapMm - t : mod.width - 2 * t;
  const joint = splitBackJoint(mod);
  if (joint) {
    // Keep both the drawer bay and its supporting gable on one side of the partition.
    baySpan = Math.min(baySpan, joint.fromLeft - 2.5 * t);
  }
  const clearWidth = baySpan - (runner ? runner.deduction + ('telescopic' in runner ? 2 * sideT : 0) : (2 * DRAWER_CHANNEL_MM + 2 * sideT));
  const innerW = sliding || runner ? Number(clearWidth.toFixed(3)) : Math.round(clearWidth);
  if (innerW < 40) return null;
  let setH = DRAWER_SET_MM;
  let boxH = DRAWER_BOX_H_MM;
  let frontH = frontOverride ?? DRAWER_FRONT_H_MM;
  if (n * setH > interior) {
    setH = interior / n;
    boxH = Math.min(DRAWER_BOX_H_MM, Math.max(40, setH - 20));
    if (frontOverride == null) frontH = Math.min(DRAWER_FRONT_H_MM, Math.max(40, setH - 10));
  }
  if (frontH > setH) frontH = Math.max(40, setH - 4);
  return {
    n,
    setH: Math.round(setH * 10) / 10,
    boxH: Math.round(boxH),
    frontH: Math.round(frontH),
    sideLen,
    sideT,
    innerW,
    baySpan, frontSetback,
  };
}

export function defaultBlindShutterWidth(width: number, depth: number): number {
  return Math.round(Math.min(width - 120, Math.max(300, depth)));
}

const SKIRT_EDGE = { f: '0.8', b: '0.8', l: '0.8', r: '0.8' };

function doorOpening(
  mod: ConstructionModule,
  stack: StackCut,
  gap: number
): { leafH: number; centerY: number } {
  if (stack.rule === 'includes-skirting' && stack.skirtingMm > 0) {
    const opening = mod.height - stack.skirtingMm;
    return { leafH: opening - 2 * gap, centerY: stack.skirtingMm / 2 };
  }
  return { leafH: mod.height - 2 * gap, centerY: 0 };
}

/**
 * Doors, drawer boxes, and the base/tall plinth boards.
 * Wardrobe fascias stay in `withWardrobePlinth` so they are not cut twice.
 */
export function buildShopBoards(mod: ConstructionModule, stack: StackCut, reveal = SHUTTER_GAP_MM, centreGap = reveal): ShopBoard[] {
  const out: ShopBoard[] = [];
  const t = mod.thick;
  const hz = mod.depth / 2;
  const sliding = slidingWardrobeLayout(mod, reveal);
  const pack = drawerPack(mod, undefined, reveal);

  if (pack) {
    const selectedMetal = mod.catalogAccessoryRefs?.find(ref => ref.role === 'tandem-box');
    const metal = (selectedMetal?.hardwareSku ? hettichDrawerPlanningProfile(selectedMetal.hardwareSku, mod.thick) : undefined) ??
      selectedMetal?.metalDrawerProfile ??
      manufacturerMetalDrawers.find(entry => entry.profile.sku === selectedMetal?.hardwareSku)?.profile ??
      (selectedMetal?.hardwareSku === tandemBox.sku ? tandemBox : undefined);
    const hy = mod.height / 2;
    const plinth = stack.rule === 'includes-skirting' ? stack.skirtingMm : 0;
    const bottom = -hy + plinth + t;
    const top = hy - t;
    const span = Math.max(t, top - bottom);
    const step = pack.n * pack.setH <= span + 0.5 ? pack.setH : span / pack.n;
    const overlay = !sliding && !splitBackJoint(mod);
    const opening = doorOpening(mod, stack, reveal);
    const frontGap = mod.drawerFrontGapMm ?? centreGap;
    const frontHeight = overlay
      ? Math.max(0, (opening.leafH - (pack.n - 1) * frontGap) / pack.n)
      : mod.drawerFrontGapMm == null || pack.n < 2 ? pack.frontH : Math.max(0, step - frontGap);
    const boxFrontZ = hz - pack.frontSetback;
    const bayLeft = -mod.width / 2 + t;
    const bayCenter = bayLeft + pack.baySpan / 2;
    const frontW = overlay ? mod.width - 2 * reveal : pack.baySpan - 2 * reveal;
    if (sliding) {
      const partitionHeight = Math.min(span, pack.n * step);
      out.push({ idSuffix: 'drawer-bay-gable', name: 'Drawer bay gable', type: 'other', role: 'divider',
        width: pack.sideLen, length: partitionHeight, thick: t, axis: [1, 0, 0],
        origin: [bayLeft + pack.baySpan + t / 2, bottom + partitionHeight / 2, boxFrontZ - pack.sideLen / 2],
        boxSize: [t, partitionHeight, pack.sideLen] });
    }
    const bottomW = pack.innerW + 2 * DRAWER_BOTTOM_EXT_MM;
    const bottomD = pack.sideLen - 2 * pack.sideT + 2 * DRAWER_BOTTOM_EXT_MM;
    for (let i = 0; i < pack.n; i++) {
      const frontY = opening.centerY - opening.leafH / 2 + frontHeight / 2 + i * (frontHeight + frontGap);
      const y = overlay ? clamp(frontY, bottom + pack.boxH / 2, top - pack.boxH / 2) : bottom + i * step + step / 2;
      const n = i + 1;
      const sideZ = boxFrontZ - pack.sideLen / 2;
      const leftX = bayCenter - (pack.innerW + pack.sideT) / 2;
      const rightX = bayCenter + (pack.innerW + pack.sideT) / 2;
      out.push({
        idSuffix: `drawer-${n}-front`,
        name: `Drawer Front ${n}`,
        type: 'drawer_front',
        role: 'drawer-front',
        width: frontW,
        length: frontHeight,
        thick: t,
        origin: [overlay ? 0 : bayCenter,
          overlay ? frontY : y,
          boxFrontZ + t / 2],
        boxSize: [frontW, frontHeight, t],
        axis: [0, 0, 1],
      });
      if (metal) {
        const bw = pack.baySpan - metal.bottomDeduction;
        const rw = pack.baySpan - metal.backDeduction;
        const panelT = metal.thickness;
        if (bw > 0 && rw > 0) {
          const slotPitch = span / pack.n;
          const lower = bottom + i * slotPitch;
          const rearOnBottom = 'rearPanelOnBottom' in metal && metal.rearPanelOnBottom;
          const info = metal.sku + ' metal drawer · supplier cutting data: ' + metal.source;
          out.push({ idSuffix: 'drawer-' + n + '-bottom', name: 'Drawer ' + n + ' Bottom', type: 'drawer_bottom', role: 'drawer-bottom',
            width: bw, length: metal.bottomLength, thick: panelT, axis: [0, 1, 0],
            origin: [bayCenter, lower + panelT / 2, boxFrontZ - metal.bottomLength / 2],
            boxSize: [bw, panelT, metal.bottomLength], info });
          out.push({ idSuffix: 'drawer-' + n + '-back', name: 'Drawer ' + n + ' Back', type: 'drawer_back', role: 'drawer-back',
            width: rw, length: metal.backHeight, thick: panelT, axis: [0, 0, -1],
            origin: [bayCenter,
              lower + metal.backHeight / 2 + (rearOnBottom ? panelT : 0),
              boxFrontZ - metal.bottomLength + (rearOnBottom ? panelT / 2 : -panelT / 2)],
            boxSize: [rw, metal.backHeight, panelT], info });
        }
        continue;
      }
      if (selectedMetal?.hardwareSku && catalogueDrawerVariant(selectedMetal.hardwareSku)) continue;
      out.push({
        idSuffix: `drawer-${n}-side-l`,
        name: `Drawer ${n} Left Side`,
        type: 'drawer_side',
        role: 'drawer-side',
        width: pack.sideLen,
        length: pack.boxH,
        thick: pack.sideT,
        origin: [leftX, y, sideZ],
        boxSize: [pack.sideT, pack.boxH, pack.sideLen],
        axis: [-1, 0, 0],
      });
      out.push({
        idSuffix: `drawer-${n}-side-r`,
        name: `Drawer ${n} Right Side`,
        type: 'drawer_side',
        role: 'drawer-side',
        width: pack.sideLen,
        length: pack.boxH,
        thick: pack.sideT,
        origin: [rightX, y, sideZ],
        boxSize: [pack.sideT, pack.boxH, pack.sideLen],
        axis: [1, 0, 0],
      });
      out.push({
        idSuffix: `drawer-${n}-box-front`,
        name: `Drawer ${n} Box Front`,
        type: 'drawer_front',
        role: 'drawer-front',
        width: pack.innerW,
        length: pack.boxH,
        thick: pack.sideT,
        origin: [bayCenter, y, boxFrontZ - pack.sideT / 2],
        boxSize: [pack.innerW, pack.boxH, pack.sideT],
        axis: [0, 0, 1],
      });
      out.push({
        idSuffix: `drawer-${n}-back`,
        name: `Drawer ${n} Back`,
        type: 'drawer_back',
        role: 'drawer-back',
        width: pack.innerW,
        length: pack.boxH,
        thick: pack.sideT,
        origin: [bayCenter, y, boxFrontZ - pack.sideLen + pack.sideT / 2],
        boxSize: [pack.innerW, pack.boxH, pack.sideT],
        axis: [0, 0, -1],
      });
      const bottomY = y - pack.boxH / 2 + DRAWER_BOTTOM_OFFSET_MM + DRAWER_BOTTOM_THICK_MM / 2;
      out.push({
        idSuffix: `drawer-${n}-bottom`,
        name: `Drawer ${n} Bottom`,
        type: 'drawer_bottom',
        role: 'drawer-bottom',
        width: bottomW,
        length: bottomD,
        thick: DRAWER_BOTTOM_THICK_MM,
        origin: [bayCenter, bottomY, sideZ],
        boxSize: [bottomW, DRAWER_BOTTOM_THICK_MM, bottomD],
        axis: [0, 1, 0],
      });
    }
  }

  if (sliding) {
    const { leafH, centerY } = doorOpening(mod, stack, reveal);
    const height = leafH - 2 * t;
    if (height >= 40) sliding.leaves.forEach((leaf, i) => {
      out.push({ idSuffix: 'sliding-' + (i + 1), name: 'Sliding shutter ' + (i + 1),
        type: 'shutter', role: 'shutter', width: leaf.width, length: height, thick: t,
        info: 'Sliding track ' + leaf.track + ' of ' + sliding.trackCount + '; overlap ' + sliding.overlapMm +
          ' mm; system ' + (mod.slidingFront?.systemSku || 'awaiting supplier selection'),
        origin: [leaf.x, centerY, leaf.z], boxSize: [leaf.width, height, t], axis: [0, 0, 1] });
    });
  } else if (wantsDoor(mod)) {
    const standard = !isBlindCorner(mod);
    const inset = standard && mod.shutterMounting === 'inset';
    const sideReduction = inset ? t : standard && mod.shutterMounting === 'half-overlay' ? t / 2 : 0;
    const { leafH, centerY } = doorOpening(mod, stack, reveal + (inset ? t : 0));
    const z = hz + (inset ? -t : t) / 2;
    if (leafH >= 40) {
      if (isBlindCorner(mod)) {
        const shutterW = clamp(
          mod.shutterWidthMm ?? defaultBlindShutterWidth(mod.width, mod.depth),
          100,
          mod.width - 80
        );
        const blindW = mod.width - shutterW - 2 * reveal - centreGap;
        const shutterX = -mod.width / 2 + reveal + shutterW / 2;
        const blindX = mod.width / 2 - reveal - blindW / 2;
        out.push({
          idSuffix: 'shutter',
          name: 'Shutter',
          type: 'shutter',
          role: 'shutter',
          width: shutterW,
          length: leafH,
          thick: t,
          origin: [shutterX, centerY, z],
          boxSize: [shutterW, leafH, t],
          axis: [0, 0, 1],
        });
        if (blindW >= 40) {
          out.push({
            idSuffix: 'blind',
            name: 'Blind Panel',
            type: 'other',
            role: 'front',
            width: blindW,
            length: leafH,
            thick: t,
            origin: [blindX, centerY, z],
            boxSize: [blindW, leafH, t],
            axis: [0, 0, 1],
          });
        }
      } else {
        const { count: leaves, width: leafW } = hingedFrontLayout(mod.width, reveal + sideReduction, centreGap, mod.hingedShutterCount);
        for (let i = 0; leafW > 0 && i < leaves; i++) {
          const x =
            leaves === 1
              ? 0
              : i === 0
                ? -mod.width / 2 + reveal + sideReduction + leafW / 2
                : mod.width / 2 - reveal - sideReduction - leafW / 2;
          out.push({
            idSuffix: leaves === 1 ? 'shutter' : `shutter-${i + 1}`,
            name: leaves === 1 ? 'Shutter' : `Shutter ${i + 1}`,
            type: 'shutter',
            role: 'shutter',
            width: leafW,
            length: leafH,
            thick: t,
            origin: [x, centerY, z],
            boxSize: [leafW, leafH, t],
            axis: [0, 0, 1],
          });
        }
      }
    }
  }

  const skirtBelow =
    (stack.rule === 'base-excludes-skirt-and-top' || stack.rule === 'floor-skirt') && stack.skirtingMm > 0;
  if (skirtBelow) {
    const board = clamp(mod.skirtingSpec?.thicknessMm ?? 18, 6, 40);
    const skirtH = Math.round(stack.skirtingMm);
    const recess = stack.skirtingRecessMm;
    const y = -mod.height / 2 - skirtH / 2;
    const frontW = Math.max(40, Math.round(mod.width - 2 * board));
    const runD = Math.max(40, Math.round(mod.depth - recess));
    out.push({
      idSuffix: 'skirt-f',
      name: 'Front Skirting',
      type: 'other',
      role: 'front',
      width: frontW,
      length: skirtH,
      thick: board,
      origin: [0, y, hz - recess - board / 2],
      boxSize: [frontW, skirtH, board],
      axis: [0, 0, 1],
      edges: SKIRT_EDGE,
    });
    out.push({
      idSuffix: 'skirt-l',
      name: 'Left Skirting',
      type: 'other',
      role: 'side-L',
      width: runD,
      length: skirtH,
      thick: board,
      origin: [-mod.width / 2 + board / 2, y, -recess / 2],
      boxSize: [board, skirtH, runD],
      axis: [-1, 0, 0],
      edges: SKIRT_EDGE,
    });
    out.push({
      idSuffix: 'skirt-r',
      name: 'Right Skirting',
      type: 'other',
      role: 'side-R',
      width: runD,
      length: skirtH,
      thick: board,
      origin: [mod.width / 2 - board / 2, y, -recess / 2],
      boxSize: [board, skirtH, runD],
      axis: [1, 0, 0],
      edges: SKIRT_EDGE,
    });
    out.push({
      idSuffix: 'skirt-b',
      name: 'Back Skirting',
      type: 'other',
      role: 'back',
      width: frontW,
      length: skirtH,
      thick: board,
      origin: [0, y, -hz + board / 2],
      boxSize: [frontW, skirtH, board],
      axis: [0, 0, -1],
      edges: SKIRT_EDGE,
    });
  }

  return out;
}

/**
 * L and magic corner carcass. The bounding box is the square return.
 * Each leg is the standard carcass depth. The notch faces the room.
 * Blind corners stay on the rectangular path.
 */
export function buildLCornerBoards(mod: ConstructionModule, stack: StackCut, reveal = SHUTTER_GAP_MM): ShopBoard[] {
  const ext = lCornerExtents(mod);
  if (!ext) return [];
  const { spanX, spanY, leg } = ext;
  const t = mod.thick;
  const hx = spanX / 2;
  const hz = spanY / 2;
  const hy = mod.height / 2;
  const skirtIn = stack.rule === 'includes-skirting' ? stack.skirtingMm : 0;
  const bottomY = -hy + skirtIn + t / 2;
  const topY = hy - t / 2;
  const backLen = Math.max(t, Math.round(mod.height - skirtIn - 2 * t));
  const backY = skirtIn / 2;
  const out: ShopBoard[] = [];
  const add = (board: ShopBoard) => {
    out.push(board);
  };

  const back = backSpec({ ...mod, depth: leg });
  const frontReveal = shelfFrontRevealMm(mod);
  const backClear = shelfBackClearMm(back.offset, back.thick);

  add({
    idSuffix: 'left',
    name: 'Left Panel',
    type: 'left',
    role: 'side-L',
    width: spanY,
    length: mod.height,
    thick: t,
    origin: [-hx + t / 2, 0, 0],
    boxSize: [t, mod.height, spanY],
    axis: [-1, 0, 0],
  });
  add({
    idSuffix: 'right',
    name: 'Right Panel',
    type: 'right',
    role: 'side-R',
    width: leg,
    length: mod.height,
    thick: t,
    origin: [hx - t / 2, 0, -hz + leg / 2],
    boxSize: [t, mod.height, leg],
    axis: [1, 0, 0],
  });

  const innerLen = Math.round(spanY - leg - t);
  if (innerLen >= 40) {
    add({
      idSuffix: 'return-inner',
      name: 'Return Inner Panel',
      type: 'other',
      role: 'divider',
      width: innerLen,
      length: mod.height,
      thick: t,
      origin: [-hx + leg - t / 2, 0, (leg - t) / 2],
      boxSize: [t, mod.height, innerLen],
      axis: [1, 0, 0],
    });
  }

  const endW = Math.round(leg - 2 * t);
  if (endW >= 40) {
    add({
      idSuffix: 'return-end',
      name: 'Return End',
      type: 'other',
      role: 'front',
      width: endW,
      length: mod.height,
      thick: t,
      origin: [-hx + leg / 2, 0, hz - t / 2],
      boxSize: [endW, mod.height, t],
      axis: [0, 0, 1],
    });
  }

  const backW = Math.round(spanX - 2 * t);
  add({
    idSuffix: 'back',
    name: 'Back Panel',
    type: 'back',
    role: 'back',
    width: backW,
    length: backLen,
    thick: back.thick,
    origin: [0, backY, -hz + back.offset + back.thick / 2],
    boxSize: [backW, backLen, back.thick],
    axis: [0, 0, -1],
  });

  const deck = (
    suffix: string,
    name: string,
    role: 'top' | 'bottom' | 'shelf',
    y: number,
    w: number,
    d: number,
    x: number,
    z: number
  ) => {
    add({
      idSuffix: suffix,
      name,
      type: role === 'shelf' ? 'shelf' : role,
      role,
      width: w,
      length: d,
      thick: role === 'shelf' ? t : t,
      origin: [x, y, z],
      boxSize: [w, t, d],
      axis: [0, 1, 0],
    });
  };

  const legW = Math.round(spanX - 2 * t);
  const returnW = Math.round(leg - 2 * t);
  const returnD = Math.round(spanY - leg - t);
  if (legW >= 40) {
    deck('top', 'Top Panel', 'top', topY, legW, leg, 0, -hz + leg / 2);
    deck('bottom', 'Bottom Panel', 'bottom', bottomY, legW, leg, 0, -hz + leg / 2);
  }
  if (returnW >= 40 && returnD >= 40) {
    deck('return-top', 'Return Top', 'top', topY, returnW, returnD, -hx + leg / 2, (leg - t) / 2);
    deck('return-bottom', 'Return Bottom', 'bottom', bottomY, returnW, returnD, -hx + leg / 2, (leg - t) / 2);
  }

  const innerBottom = -hy + skirtIn + t;
  const innerTop = hy - t;
  const spanH = Math.max(t, innerTop - innerBottom);
  const shelfD = Math.round(leg - frontReveal - backClear);
  const shelfW = Math.round(spanX - 2 * t - 2 * SHELF_SIDE_CLEAR_MM);
  const returnShelfD = Math.round(spanY - leg - frontReveal);
  const returnShelfW = Math.round(leg - 2 * t - 2 * SHELF_SIDE_CLEAR_MM);
  for (let i = 0; i < mod.shelves; i++) {
    const y = innerBottom + ((i + 1) / (mod.shelves + 1)) * spanH;
    if (shelfD >= MIN_SHELF_DEPTH_MM && shelfW >= 40) {
      deck(
        `shelf-${i + 1}`,
        `Shelf ${i + 1}`,
        'shelf',
        y,
        shelfW,
        shelfD,
        0,
        -hz + backClear + shelfD / 2
      );
    }
    if (returnShelfD >= MIN_SHELF_DEPTH_MM && returnShelfW >= 40) {
      deck(
        `return-shelf-${i + 1}`,
        `Return Shelf ${i + 1}`,
        'shelf',
        y,
        returnShelfW,
        returnShelfD,
        -hx + leg / 2,
        -hz + leg + returnShelfD / 2
      );
    }
  }

  const openingW = Math.round(spanX - leg - t);
  const openCenterX = (leg - t) / 2;
  const faceZ = -hz + leg;

  if (mod.drawers > 0 && openingW >= 80) {
    const fake: ConstructionModule = {
      ...mod,
      width: openingW,
      depth: leg,
      catalogItemId: undefined,
      type: 'base',
    };
    const dz = (leg - spanY) / 2;
    for (const board of buildShopBoards(fake, stack, reveal)) {
      if (!board.name.startsWith('Drawer')) continue;
      out.push({
        ...board,
        idSuffix: `open-${board.idSuffix}`,
        origin: [board.origin[0] + openCenterX, board.origin[1], board.origin[2] + dz],
      });
    }
  } else if (wantsDoor(mod) && openingW >= 80) {
    const { leafH, centerY } = doorOpening(mod, stack, reveal);
    const shutterW = openingW - 2 * reveal;
    if (leafH >= 40 && shutterW >= 40) {
      add({
        idSuffix: 'shutter',
        name: 'Shutter',
        type: 'shutter',
        role: 'shutter',
        width: shutterW,
        length: leafH,
        thick: t,
        origin: [openCenterX, centerY, faceZ + t / 2],
        boxSize: [shutterW, leafH, t],
        axis: [0, 0, 1],
      });
    }
  }

  const skirtBelow =
    (stack.rule === 'base-excludes-skirt-and-top' || stack.rule === 'floor-skirt') && stack.skirtingMm > 0;
  if (skirtBelow) {
    const board = clamp(mod.skirtingSpec?.thicknessMm ?? 18, 6, 40);
    const skirtH = Math.round(stack.skirtingMm);
    const recess = stack.skirtingRecessMm;
    const y = -hy - skirtH / 2;
    const leftRun = Math.max(40, Math.round(spanY - recess));
    const rightRun = Math.max(40, Math.round(leg - recess));
    const openSkirt = Math.max(40, Math.round(openingW - board));
    const returnSkirt = Math.max(40, Math.round(leg - 2 * board));
    add({
      idSuffix: 'skirt-b',
      name: 'Back Skirting',
      type: 'other',
      role: 'back',
      width: Math.max(40, spanX - 2 * board),
      length: skirtH,
      thick: board,
      origin: [0, y, -hz + board / 2],
      boxSize: [Math.max(40, spanX - 2 * board), skirtH, board],
      axis: [0, 0, -1],
      edges: SKIRT_EDGE,
    });
    add({
      idSuffix: 'skirt-l',
      name: 'Left Skirting',
      type: 'other',
      role: 'side-L',
      width: leftRun,
      length: skirtH,
      thick: board,
      origin: [-hx + board / 2, y, -hz + leftRun / 2],
      boxSize: [board, skirtH, leftRun],
      axis: [-1, 0, 0],
      edges: SKIRT_EDGE,
    });
    add({
      idSuffix: 'skirt-r',
      name: 'Right Skirting',
      type: 'other',
      role: 'side-R',
      width: rightRun,
      length: skirtH,
      thick: board,
      origin: [hx - board / 2, y, -hz + rightRun / 2],
      boxSize: [board, skirtH, rightRun],
      axis: [1, 0, 0],
      edges: SKIRT_EDGE,
    });
    add({
      idSuffix: 'skirt-f',
      name: 'Front Skirting',
      type: 'other',
      role: 'front',
      width: openSkirt,
      length: skirtH,
      thick: board,
      origin: [openCenterX, y, faceZ - recess - board / 2],
      boxSize: [openSkirt, skirtH, board],
      axis: [0, 0, 1],
      edges: SKIRT_EDGE,
    });
    add({
      idSuffix: 'skirt-return',
      name: 'Return Skirting',
      type: 'other',
      role: 'front',
      width: returnSkirt,
      length: skirtH,
      thick: board,
      origin: [-hx + leg / 2, y, hz - recess - board / 2],
      boxSize: [returnSkirt, skirtH, board],
      axis: [0, 0, 1],
      edges: SKIRT_EDGE,
    });
  }

  if (stack.rule === 'includes-skirting' && stack.skirtingMm > 0) {
    const skirtH = Math.round(stack.skirtingMm);
    const y = -hy + skirtH / 2;
    add({
      idSuffix: 'skirt-b',
      name: 'Back Skirting',
      type: 'other',
      role: 'other',
      width: Math.max(40, spanX - 2 * t),
      length: skirtH,
      thick: t,
      origin: [0, y, -hz + t / 2],
      boxSize: [Math.max(40, spanX - 2 * t), skirtH, t],
      axis: [0, 0, -1],
      edges: SKIRT_EDGE,
    });
    add({
      idSuffix: 'skirt-f',
      name: 'Front Skirting',
      type: 'other',
      role: 'other',
      width: Math.max(40, openingW),
      length: skirtH,
      thick: t,
      origin: [openCenterX, y, faceZ - t / 2],
      boxSize: [Math.max(40, openingW), skirtH, t],
      axis: [0, 0, 1],
      edges: SKIRT_EDGE,
    });
  }

  return out;
}
