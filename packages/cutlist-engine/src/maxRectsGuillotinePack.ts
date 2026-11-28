// @ts-nocheck — ported from lamnaplus frontend guillotinePacking (legacy JS semantics).
/**
 * Guillotine + strip bin-packing for CNC / panel-saw optimization.
 *
 * All layouts are guillotine-feasible (through-cuts only).
 *
 * Features:
 *   - Open-bin selection across partial boards
 *   - Multiple placement heuristics (BSSF, BLSF, best-area, contact-point)
 *   - Multiple split heuristics (max-area, min-max, short-side, long-side)
 *   - Rip-first, cross-first, and free-rect guillotine pack modes
 *   - Strip-height lookahead for shelf packing
 *   - Partial multi-bin consolidation + tail repack
 *   - 11 sort passes including height/width/component clustering
 */

import { edgeBandingSides, parseEdgeTape } from './edgeTape.js'

// ─── Types ──────────────────────────────────────────────────────────────────

export interface OptimizerMaterial {
  name: string
  thickness: number
  width: number
  length: number
  hasGrain: boolean
}

export interface OptimizerPart {
  id: number
  partNumber: number
  /** Source cutlist row id — bridges optimizer parts back to labels/machining. */
  cutlistId?: number
  /** Per-copy part numbers (index 0 = copy 1). Matches the printed label numbers. */
  copyPartNumbers?: number[]
  /** Which physical copy (1-based) this part represents, set during copy expansion. */
  copyIndex?: number
  component: string
  subAssembly: string
  description: string
  copies: number
  thickness: number
  width: number
  length: number
  materialName: string
  edgeBanding: string
  grainConstraint: boolean
  /** Width-grain panels must nest rotated (grain runs across panel width). */
  grainWidthConstraint?: boolean
  info?: string
  /** Board size from the material record, e.g. "1220x2135" — overrides name-parsing when set. */
  boardSize?: string | null
  /** Grain-matching set key — members are kept together, in order, unrotated so grain flows across the set. */
  grainMatchGroup?: string
  /** Order of this part within its grain-match set (left→right / top→bottom of the finished assembly). */
  grainMatchSeq?: number
}

type PreparedOptimizerPart = OptimizerPart & {
  roughCutWidth: number
  roughCutLength: number
  packW: number
  packL: number
}

export interface OptimizationConfig {
  packingStrategy: 'low-waste' | 'balanced' | 'easy-cutting'
  rotation: boolean
  grainConstraint: boolean
  kerf: number
  stockTrim: number
  partPadding: number
  /** Keep grain-match sets together, in sequence, unrotated for continuous grain (G5). */
  grainMatching?: boolean
  /** Panel saw: low-waste uses large-first anchor + strip-fill packing. */
  nestMachine?: 'beam-saw' | 'panel-saw'
}

export interface PlacedPart {
  partId: number
  partNumber: number
  /** Source cutlist row id + which physical copy (1-based) this placement is. */
  cutlistId?: number
  copyIndex?: number
  x: number
  y: number
  width: number
  length: number
  rectWidth: number
  rectLength: number
  originalWidth: number
  originalLength: number
  rotation: number
  isRotated: boolean
  rotated: boolean
  description: string
  edgeBanding: string
  component: string
  subAssembly: string
  thickness: number
  copies: number
  info?: string
  grainMatchGroup?: string
}

export interface Sheet {
  sheetNumber: number
  width: number
  length: number
  parts: PlacedPart[]
  waste: number
  efficiency: number
  materialName: string
}

export interface Layout {
  id: number
  materialName: string
  thickness: number
  wastePercentage: number
  efficiencyPercentage: number
  totalParts: number
  totalSheets: number
  sheets: Sheet[]
  materialGroup: string
}

export interface MaterialGroup {
  materialKey: string
  materialName: string
  thickness: number
  parts: OptimizerPart[]
  totalParts: number
  totalArea: number
  hasGrain: boolean
  boardWidth: number
  boardLength: number
}

export interface LayoutResult {
  materialGroup: MaterialGroup | null
  layouts: Layout[]
  summary: {
    totalSheets: number
    totalWaste: number
    efficiency: number
    totalParts: number
    totalArea: number
  }
}

export interface BinPlacementRect {
  x: number
  y: number
  w: number
  h: number
}

export interface LayoutValidation {
  valid: boolean
  overlaps: boolean
  outOfBounds: boolean
}

// ─── Internal algorithm types ────────────────────────────────────────────────

interface FreeRect {
  x: number
  y: number
  w: number
  h: number
}

interface BinPlacement {
  itemIndex: number
  x: number
  y: number
  w: number
  h: number
  rotated: boolean
}

interface Bin {
  placements: BinPlacement[]
  freeRects: FreeRect[]
}

type SplitHeuristic = 'max-area' | 'min-max' | 'short-side' | 'long-side'
type PlacementHeuristic = 'bssf' | 'blsf' | 'best-area' | 'contact-point'
type PackMode = 'guillotine' | 'rip-first' | 'cross-first' | 'anchor-fill'

interface GuillotinePackOptions {
  splitHeuristic: SplitHeuristic
  placementHeuristic: PlacementHeuristic
  openBin: boolean
}

interface StripPackOptions {
  strategy: 'balanced' | 'easy-cutting'
  stripLookahead: boolean
  splitHeuristic: SplitHeuristic
}

type PackItem = {
  w: number
  h: number
  origIdx: number
  component: string
  subAssembly: string
  /** Per-part grain lock: when true this part may never be rotated (grain must run lengthwise). */
  noRotate?: boolean
  /** Grain-match set key (G5) — clustered + sequenced so grain flows across the set. */
  grainKey?: string
  /** Position within the grain-match set. */
  grainSeq?: number
}

/** Width/height (+ optional grain lock) passed into pack algorithms. */
type PackDims = Pick<PackItem, 'w' | 'h' | 'noRotate'>

function toPackDims(item: Pick<PackItem, 'w' | 'h' | 'noRotate'>): PackDims {
  return { w: item.w, h: item.h, noRotate: item.noRotate }
}

const SPLIT_HEURISTICS: SplitHeuristic[] = ['max-area', 'min-max', 'short-side', 'long-side']
const PLACEMENT_HEURISTICS: PlacementHeuristic[] = ['bssf', 'blsf', 'best-area', 'contact-point']

// ─── Data transformer ────────────────────────────────────────────────────────

// ─── Edge-banding helpers ────────────────────────────────────────────────────

export function calcEdgeBandingReduction(edgeBanding: string): {
  widthReduction: number
  lengthReduction: number
} {
  if (!edgeBanding || edgeBanding.trim() === '') {
    return { widthReduction: 0, lengthReduction: 0 }
  }
  const [front, back, left, right] = edgeBandingSides(edgeBanding)
  const gauge = (side: string) => {
    const parsed = parseEdgeTape(side)
    if (!parsed.ok) throw new Error(parsed.reason)
    return parsed.gaugeMm
  }
  return {
    widthReduction: gauge(front) + gauge(back),
    lengthReduction: gauge(left) + gauge(right),
  }
}

function expandPartsByCopies(parts: OptimizerPart[]): OptimizerPart[] {
  const expanded: OptimizerPart[] = []
  let counter = 0
  for (const part of parts) {
    const copies = part.copies || 1
    for (let i = 0; i < copies; i++) {
      // Each physical copy carries its OWN label-matching part number + copyIndex.
      const partNumber = part.copyPartNumbers?.[i] ?? part.partNumber + i
      expanded.push({ ...part, id: part.id * 10_000 + counter++, partNumber, copyIndex: i + 1 })
    }
  }
  return expanded
}

// ─── Layout validation ───────────────────────────────────────────────────────

function rectsOverlap(a: BinPlacementRect, b: BinPlacementRect): boolean {
  return a.x < b.x + b.w - 0.01 && a.x + a.w > b.x + 0.01 && a.y < b.y + b.h - 0.01 && a.y + a.h > b.y + 0.01
}

function sortPlacementsForReplay(placements: BinPlacement[]): BinPlacement[] {
  return [...placements].sort((a, b) => a.y - b.y || a.x - b.x || b.h - a.h || b.w - a.w)
}

function placementRect(p: BinPlacement): BinPlacementRect {
  return { x: p.x, y: p.y, w: p.w, h: p.h }
}

function overlapsAnyPlacement(candidate: BinPlacement, others: BinPlacement[]): boolean {
  const c = placementRect(candidate)
  for (const o of others) {
    if (rectsOverlap(c, placementRect(o))) return true
  }
  return false
}

function binPlacementsAreValid(placements: BinPlacement[], binW: number, binH: number): boolean {
  return validateBinPlacements(placements.map(placementRect), binW, binH).valid
}

function binsAreValid(bins: Bin[], binW: number, binH: number): boolean {
  return bins.every((bin) => binPlacementsAreValid(bin.placements, binW, binH))
}

export function validateBinPlacements(
  placements: BinPlacementRect[],
  binW: number,
  binH: number,
): LayoutValidation {
  let overlaps = false
  let outOfBounds = false

  for (const p of placements) {
    if (p.x < -0.01 || p.y < -0.01 || p.x + p.w > binW + 0.01 || p.y + p.h > binH + 0.01) {
      outOfBounds = true
    }
  }

  for (let i = 0; i < placements.length && !overlaps; i++) {
    for (let j = i + 1; j < placements.length; j++) {
      if (rectsOverlap(placements[i], placements[j])) {
        overlaps = true
        break
      }
    }
  }

  return { valid: !overlaps && !outOfBounds, overlaps, outOfBounds }
}

// ─── Guillotine split ────────────────────────────────────────────────────────

function childLongSide(r: FreeRect): number {
  return Math.max(r.w, r.h)
}

function childShortSide(r: FreeRect): number {
  return Math.min(r.w, r.h)
}

function preferHorizontalSplit(
  aRight: FreeRect,
  aBottom: FreeRect,
  bBottom: FreeRect,
  bRight: FreeRect,
  heuristic: SplitHeuristic,
): boolean {
  switch (heuristic) {
    case 'max-area': {
      const aMax = Math.max(aRight.w * aRight.h, aBottom.w * aBottom.h)
      const bMax = Math.max(bBottom.w * bBottom.h, bRight.w * bRight.h)
      return aMax >= bMax
    }
    case 'min-max': {
      const aScore = Math.max(aRight.w * aRight.h, aBottom.w * aBottom.h)
      const bScore = Math.max(bBottom.w * bBottom.h, bRight.w * bRight.h)
      return aScore <= bScore
    }
    case 'short-side': {
      const aScore = Math.max(childShortSide(aRight), childShortSide(aBottom))
      const bScore = Math.max(childShortSide(bBottom), childShortSide(bRight))
      return aScore <= bScore
    }
    case 'long-side': {
      const aScore = Math.max(childLongSide(aRight), childLongSide(aBottom))
      const bScore = Math.max(childLongSide(bBottom), childLongSide(bRight))
      return aScore <= bScore
    }
    default:
      return true
  }
}

function guillotineSplit(
  rects: FreeRect[],
  rectIndex: number,
  placedW: number,
  placedH: number,
  heuristic: SplitHeuristic,
): void {
  const rect = rects[rectIndex]
  const remainW = rect.w - placedW
  const remainH = rect.h - placedH

  rects.splice(rectIndex, 1)

  if (remainW <= 0 && remainH <= 0) return

  if (remainW <= 0) {
    if (remainH > 0) rects.push({ x: rect.x, y: rect.y + placedH, w: rect.w, h: remainH })
    return
  }
  if (remainH <= 0) {
    if (remainW > 0) rects.push({ x: rect.x + placedW, y: rect.y, w: remainW, h: rect.h })
    return
  }

  const aRight: FreeRect = { x: rect.x + placedW, y: rect.y, w: remainW, h: placedH }
  const aBottom: FreeRect = { x: rect.x, y: rect.y + placedH, w: rect.w, h: remainH }
  const bBottom: FreeRect = { x: rect.x, y: rect.y + placedH, w: placedW, h: remainH }
  const bRight: FreeRect = { x: rect.x + placedW, y: rect.y, w: remainW, h: rect.h }

  if (preferHorizontalSplit(aRight, aBottom, bBottom, bRight, heuristic)) {
    rects.push(aRight, aBottom)
  } else {
    rects.push(bBottom, bRight)
  }
}

function mergeAdjacentRects(rects: FreeRect[]): void {
  let merged = true
  while (merged) {
    merged = false
    for (let i = 0; i < rects.length && !merged; i++) {
      for (let j = i + 1; j < rects.length && !merged; j++) {
        const a = rects[i]
        const b = rects[j]

        if (Math.abs(a.x - b.x) < 0.1 && Math.abs(a.w - b.w) < 0.1) {
          if (Math.abs(a.y + a.h - b.y) < 0.1) {
            rects[i] = { x: a.x, y: a.y, w: a.w, h: a.h + b.h }
            rects.splice(j, 1)
            merged = true
          } else if (Math.abs(b.y + b.h - a.y) < 0.1) {
            rects[i] = { x: b.x, y: b.y, w: b.w, h: b.h + a.h }
            rects.splice(j, 1)
            merged = true
          }
        }

        if (!merged && Math.abs(a.y - b.y) < 0.1 && Math.abs(a.h - b.h) < 0.1) {
          if (Math.abs(a.x + a.w - b.x) < 0.1) {
            rects[i] = { x: a.x, y: a.y, w: a.w + b.w, h: a.h }
            rects.splice(j, 1)
            merged = true
          } else if (Math.abs(b.x + b.w - a.x) < 0.1) {
            rects[i] = { x: b.x, y: b.y, w: b.w + a.w, h: b.h }
            rects.splice(j, 1)
            merged = true
          }
        }
      }
    }
  }
}

function cloneBin(bin: Bin): Bin {
  return {
    placements: bin.placements.map((p) => ({ ...p })),
    freeRects: bin.freeRects.map((r) => ({ ...r })),
  }
}

function rebuildFreeRects(
  binW: number,
  binH: number,
  placements: BinPlacement[],
  heuristic: SplitHeuristic,
): FreeRect[] | null {
  const rects: FreeRect[] = [{ x: 0, y: 0, w: binW, h: binH }]
  for (const p of sortPlacementsForReplay(placements)) {
    const ri = rects.findIndex(
      (r) => p.x >= r.x - 0.01 && p.y >= r.y - 0.01 && p.x + p.w <= r.x + r.w + 0.01 && p.y + p.h <= r.y + r.h + 0.01,
    )
    if (ri < 0) return null
    guillotineSplit(rects, ri, p.w, p.h, heuristic)
    mergeAdjacentRects(rects)
  }
  return rects
}

function syncBinFreeRects(bin: Bin, binW: number, binH: number, heuristic: SplitHeuristic): boolean {
  if (bin.placements.length === 0) {
    bin.freeRects = [{ x: 0, y: 0, w: binW, h: binH }]
    return true
  }
  const rebuilt = rebuildFreeRects(binW, binH, bin.placements, heuristic)
  if (rebuilt === null) {
    bin.freeRects = []
    return false
  }
  bin.freeRects = rebuilt
  return true
}

// ─── Placement scoring ───────────────────────────────────────────────────────

function placementScore(
  heuristic: PlacementHeuristic,
  rect: FreeRect,
  w: number,
  h: number,
  binW: number,
  binH: number,
  placements: BinPlacement[],
): { primary: number; secondary: number } {
  const rw = rect.w - w
  const rh = rect.h - h

  switch (heuristic) {
    case 'blsf':
      return { primary: Math.max(rw, rh), secondary: Math.min(rw, rh) }
    case 'best-area':
      return { primary: rw * rh, secondary: Math.min(rw, rh) }
    case 'contact-point': {
      let contact = 0
      if (Math.abs(rect.x) < 0.1) contact++
      if (Math.abs(rect.y) < 0.1) contact++
      if (Math.abs(rect.x + w - binW) < 0.1) contact++
      if (Math.abs(rect.y + h - binH) < 0.1) contact++
      for (const p of placements) {
        if (Math.abs(rect.x - (p.x + p.w)) < 0.1 || Math.abs(p.x - (rect.x + w)) < 0.1) contact++
        if (Math.abs(rect.y - (p.y + p.h)) < 0.1 || Math.abs(p.y - (rect.y + h)) < 0.1) contact++
      }
      return { primary: Math.min(rw, rh) - contact * 100, secondary: Math.max(rw, rh) }
    }
    case 'bssf':
    default:
      return { primary: Math.min(rw, rh), secondary: Math.max(rw, rh) }
  }
}

function isBetterScore(
  a: { primary: number; secondary: number },
  b: { primary: number; secondary: number },
): boolean {
  return a.primary < b.primary || (a.primary === b.primary && a.secondary < b.secondary)
}

// ─── Open-bin guillotine packing ─────────────────────────────────────────────

function guillotineBinPack(
  items: PackDims[],
  binW: number,
  binH: number,
  allowRotation: boolean,
  options: GuillotinePackOptions,
): Bin[] {
  const bins: Bin[] = []
  const packed = new Set<number>()

  while (packed.size < items.length) {
    let bestScore = { primary: Infinity, secondary: Infinity }
    let bestBinIdx = -1
    let bestItemIdx = -1
    let bestRotated = false
    let bestRectIdx = -1

    const searchBins = options.openBin ? bins : bins.length > 0 ? [bins[bins.length - 1]] : []

    for (let b = 0; b < searchBins.length; b++) {
      const bin = searchBins[b]
      for (let i = 0; i < items.length; i++) {
        if (packed.has(i)) continue
        const item = items[i]

        for (let r = 0; r < bin.freeRects.length; r++) {
          const rect = bin.freeRects[r]

          if (item.w <= rect.w && item.h <= rect.h) {
            const score = placementScore(options.placementHeuristic, rect, item.w, item.h, binW, binH, bin.placements)
            if (isBetterScore(score, bestScore)) {
              bestScore = score
              bestBinIdx = b
              bestItemIdx = i
              bestRectIdx = r
              bestRotated = false
            }
          }

          if (allowRotation && !item.noRotate && Math.abs(item.w - item.h) > 0.1 && item.h <= rect.w && item.w <= rect.h) {
            const score = placementScore(options.placementHeuristic, rect, item.h, item.w, binW, binH, bin.placements)
            if (isBetterScore(score, bestScore)) {
              bestScore = score
              bestBinIdx = b
              bestItemIdx = i
              bestRectIdx = r
              bestRotated = true
            }
          }
        }
      }
    }

    if (bestItemIdx < 0) {
      if (bins.length > 0 && bins.every((b) => b.placements.length > 0) && packed.size < items.length) {
        bins.push({ placements: [], freeRects: [{ x: 0, y: 0, w: binW, h: binH }] })
        continue
      }
      if (bins.length === 0) {
        bins.push({ placements: [], freeRects: [{ x: 0, y: 0, w: binW, h: binH }] })
        continue
      }
      break
    }

    const bin = bins[bestBinIdx]
    const item = items[bestItemIdx]
    const rect = bin.freeRects[bestRectIdx]
    const placedW = bestRotated ? item.h : item.w
    const placedH = bestRotated ? item.w : item.h

    bin.placements.push({
      itemIndex: bestItemIdx,
      x: rect.x,
      y: rect.y,
      w: placedW,
      h: placedH,
      rotated: bestRotated,
    })
    guillotineSplit(bin.freeRects, bestRectIdx, placedW, placedH, options.splitHeuristic)
    mergeAdjacentRects(bin.freeRects)
    packed.add(bestItemIdx)
  }

  return bins.filter((b) => b.placements.length > 0)
}

/**
 * Panel-saw low-waste: place largest panels first (new sheet when needed), then let
 * smaller parts fill guillotine free rects on earlier sheets before opening more bins.
 */
function tryPlaceOneItemInBins(
  bins: Bin[],
  itemIdx: number,
  items: PackDims[],
  allowRotation: boolean,
  options: GuillotinePackOptions,
  binW: number,
  binH: number,
): boolean {
  const item = items[itemIdx]
  let bestScore = { primary: Infinity, secondary: Infinity }
  let bestBinIdx = -1
  let bestRectIdx = -1
  let bestRotated = false

  for (let b = 0; b < bins.length; b++) {
    const bin = bins[b]
    if (!syncBinFreeRects(bin, binW, binH, options.splitHeuristic)) continue

    for (let r = 0; r < bin.freeRects.length; r++) {
      const rect = bin.freeRects[r]

      if (item.w <= rect.w && item.h <= rect.h) {
        const score = placementScore(options.placementHeuristic, rect, item.w, item.h, binW, binH, bin.placements)
        if (isBetterScore(score, bestScore)) {
          bestScore = score
          bestBinIdx = b
          bestRectIdx = r
          bestRotated = false
        }
      }

      if (allowRotation && !item.noRotate && Math.abs(item.w - item.h) > 0.1 && item.h <= rect.w && item.w <= rect.h) {
        const score = placementScore(options.placementHeuristic, rect, item.h, item.w, binW, binH, bin.placements)
        if (isBetterScore(score, bestScore)) {
          bestScore = score
          bestBinIdx = b
          bestRectIdx = r
          bestRotated = true
        }
      }
    }
  }

  if (bestBinIdx < 0) return false

  const bin = bins[bestBinIdx]
  const rect = bin.freeRects[bestRectIdx]
  const placedW = bestRotated ? item.h : item.w
  const placedH = bestRotated ? item.w : item.h

  bin.placements.push({
    itemIndex: itemIdx,
    x: rect.x,
    y: rect.y,
    w: placedW,
    h: placedH,
    rotated: bestRotated,
  })
  guillotineSplit(bin.freeRects, bestRectIdx, placedW, placedH, options.splitHeuristic)
  mergeAdjacentRects(bin.freeRects)
  return true
}

function openBinAndPlaceItem(
  bins: Bin[],
  itemIdx: number,
  items: PackDims[],
  allowRotation: boolean,
  options: GuillotinePackOptions,
  binW: number,
  binH: number,
): boolean {
  const item = items[itemIdx]
  const orientations: { w: number; h: number; rotated: boolean }[] = [{ w: item.w, h: item.h, rotated: false }]
  if (allowRotation && !item.noRotate && Math.abs(item.w - item.h) > 0.1) {
    orientations.push({ w: item.h, h: item.w, rotated: true })
  }

  for (const orient of orientations) {
    if (orient.w > binW || orient.h > binH) continue
    const bin: Bin = { placements: [], freeRects: [{ x: 0, y: 0, w: binW, h: binH }] }
    bin.placements.push({
      itemIndex: itemIdx,
      x: 0,
      y: 0,
      w: orient.w,
      h: orient.h,
      rotated: orient.rotated,
    })
    guillotineSplit(bin.freeRects, 0, orient.w, orient.h, options.splitHeuristic)
    mergeAdjacentRects(bin.freeRects)
    bins.push(bin)
    return true
  }

  return false
}

function anchorFillGuillotineBinPack(
  items: PackDims[],
  binW: number,
  binH: number,
  allowRotation: boolean,
  options: GuillotinePackOptions,
): Bin[] {
  const bins: Bin[] = []
  const packed = new Set<number>()
  const byAreaDesc = items
    .map((_, i) => i)
    .sort((a, b) => items[b].w * items[b].h - items[a].w * items[a].h || b - a)

  for (const itemIdx of byAreaDesc) {
    if (packed.has(itemIdx)) continue
    const placed =
      tryPlaceOneItemInBins(bins, itemIdx, items, allowRotation, options, binW, binH) ||
      openBinAndPlaceItem(bins, itemIdx, items, allowRotation, options, binW, binH)
    if (placed) packed.add(itemIdx)
  }

  return bins.filter((b) => b.placements.length > 0)
}

// ─── Strip packing helpers ───────────────────────────────────────────────────

function collectStripHeightCandidates(
  items: PackDims[],
  placed: Set<number>,
  binW: number,
  remainH: number,
  allowRotation: boolean,
): number[] {
  const heights = new Set<number>()
  for (let idx = 0; idx < items.length; idx++) {
    if (placed.has(idx)) continue
    const item = items[idx]
    if (item.w <= binW && item.h <= remainH) heights.add(item.h)
    if (allowRotation && !item.noRotate && Math.abs(item.w - item.h) > 0.1 && item.h <= binW && item.w <= remainH) {
      heights.add(item.w)
    }
  }
  return [...heights].sort((a, b) => b - a)
}

function simulateStripFillScore(
  items: PackDims[],
  placed: Set<number>,
  binW: number,
  stripHeight: number,
  allowRotation: boolean,
  strategy: 'balanced' | 'easy-cutting',
): number {
  const trialPlaced = new Set<number>()
  let currentX = 0
  let area = 0

  if (strategy === 'easy-cutting') {
    for (let idx = 0; idx < items.length; idx++) {
      if (placed.has(idx) || trialPlaced.has(idx)) continue
      if (currentX >= binW) break
      const item = items[idx]
      if (item.h <= stripHeight && item.w <= binW - currentX) {
        currentX += item.w
        area += item.w * item.h
        trialPlaced.add(idx)
      } else if (
        allowRotation &&
        !item.noRotate &&
        Math.abs(item.w - item.h) > 0.1 &&
        item.w <= stripHeight &&
        item.h <= binW - currentX
      ) {
        currentX += item.h
        area += item.w * item.h
        trialPlaced.add(idx)
      }
    }
    return area + trialPlaced.size * 0.01
  }

  let foundItem = true
  while (foundItem && currentX < binW) {
    foundItem = false
    let bestIdx = -1
    let bestHeightWaste = Infinity
    let bestPartArea = 0
    let bestW = 0
    const availW = binW - currentX

    for (let idx = 0; idx < items.length; idx++) {
      if (placed.has(idx) || trialPlaced.has(idx)) continue
      const item = items[idx]
      if (item.h <= stripHeight && item.w <= availW) {
        const hw = stripHeight - item.h
        const partArea = item.w * item.h
        if (hw < bestHeightWaste || (hw === bestHeightWaste && partArea > bestPartArea)) {
          bestHeightWaste = hw
          bestPartArea = partArea
          bestIdx = idx
          bestW = item.w
        }
      }
      if (allowRotation && !item.noRotate && Math.abs(item.w - item.h) > 0.1 && item.w <= stripHeight && item.h <= availW) {
        const hw = stripHeight - item.w
        const partArea = item.w * item.h
        if (hw < bestHeightWaste || (hw === bestHeightWaste && partArea > bestPartArea)) {
          bestHeightWaste = hw
          bestPartArea = partArea
          bestIdx = idx
          bestW = item.h
        }
      }
    }

    if (bestIdx >= 0) {
      currentX += bestW
      area += items[bestIdx].w * items[bestIdx].h
      trialPlaced.add(bestIdx)
      foundItem = true
    }
  }

  return area + trialPlaced.size * 0.01
}

function chooseStripHeight(
  items: PackDims[],
  placed: Set<number>,
  binW: number,
  remainH: number,
  allowRotation: boolean,
  strategy: 'balanced' | 'easy-cutting',
  stripLookahead: boolean,
): number {
  const candidates = collectStripHeightCandidates(items, placed, binW, remainH, allowRotation)
  if (candidates.length === 0) return 0
  if (!stripLookahead || candidates.length === 1) return candidates[0]

  const topK = candidates.slice(0, 5)
  let bestH = topK[0]
  let bestScore = -1
  for (const h of topK) {
    const score = simulateStripFillScore(items, placed, binW, h, allowRotation, strategy)
    if (score > bestScore) {
      bestScore = score
      bestH = h
    }
  }
  return bestH
}

function fillStripRow(
  items: PackDims[],
  placed: Set<number>,
  placements: BinPlacement[],
  currentX: number,
  currentY: number,
  binW: number,
  stripHeight: number,
  allowRotation: boolean,
  strategy: 'balanced' | 'easy-cutting',
): number {
  let x = currentX
  let placedAny = false

  if (strategy === 'easy-cutting') {
    for (let idx = 0; idx < items.length; idx++) {
      if (placed.has(idx)) continue
      if (x >= binW) break
      const item = items[idx]
      if (item.h <= stripHeight && item.w <= binW - x) {
        placements.push({ itemIndex: idx, x, y: currentY, w: item.w, h: item.h, rotated: false })
        x += item.w
        placed.add(idx)
        placedAny = true
      } else if (
        allowRotation &&
        !item.noRotate &&
        Math.abs(item.w - item.h) > 0.1 &&
        item.w <= stripHeight &&
        item.h <= binW - x
      ) {
        placements.push({ itemIndex: idx, x, y: currentY, w: item.h, h: item.w, rotated: true })
        x += item.h
        placed.add(idx)
        placedAny = true
      }
    }
    return placedAny ? x : currentX
  }

  let foundItem = true
  while (foundItem && x < binW) {
    foundItem = false
    let bestIdx = -1
    let bestHeightWaste = Infinity
    let bestArea = 0
    let bestRotated = false
    let bestW = 0
    let bestH = 0
    const availW = binW - x

    for (let idx = 0; idx < items.length; idx++) {
      if (placed.has(idx)) continue
      const item = items[idx]
      if (item.h <= stripHeight && item.w <= availW) {
        const hw = stripHeight - item.h
        const area = item.w * item.h
        if (hw < bestHeightWaste || (hw === bestHeightWaste && area > bestArea)) {
          bestHeightWaste = hw
          bestArea = area
          bestIdx = idx
          bestRotated = false
          bestW = item.w
          bestH = item.h
        }
      }
      if (allowRotation && !item.noRotate && Math.abs(item.w - item.h) > 0.1 && item.w <= stripHeight && item.h <= availW) {
        const hw = stripHeight - item.w
        const area = item.w * item.h
        if (hw < bestHeightWaste || (hw === bestHeightWaste && area > bestArea)) {
          bestHeightWaste = hw
          bestArea = area
          bestIdx = idx
          bestRotated = true
          bestW = item.h
          bestH = item.w
        }
      }
    }

    if (bestIdx >= 0) {
      placements.push({
        itemIndex: bestIdx,
        x,
        y: currentY,
        w: bestW,
        h: bestH,
        rotated: bestRotated,
      })
      x += bestW
      placed.add(bestIdx)
      placedAny = true
      foundItem = true
    }
  }

  return placedAny ? x : currentX
}

function stripBinPack(
  items: PackDims[],
  binW: number,
  binH: number,
  allowRotation: boolean,
  options: StripPackOptions,
): Bin[] {
  const bins: Bin[] = []
  const placed = new Set<number>()

  while (placed.size < items.length) {
    const placements: BinPlacement[] = []
    let currentY = 0
    let placedAny = false

    while (currentY < binH) {
      const remainH = binH - currentY
      const stripHeight = chooseStripHeight(
        items,
        placed,
        binW,
        remainH,
        allowRotation,
        options.strategy,
        options.stripLookahead,
      )
      if (stripHeight <= 0) break

      const endX = fillStripRow(
        items,
        placed,
        placements,
        0,
        currentY,
        binW,
        stripHeight,
        allowRotation,
        options.strategy,
      )
      if (endX > 0) placedAny = true
      currentY += stripHeight
    }

    if (!placedAny) break

    const bin: Bin = { placements, freeRects: [] }
    syncBinFreeRects(bin, binW, binH, options.splitHeuristic)
    bins.push(bin)
  }

  return bins
}

function crossFirstStripBinPack(
  items: PackDims[],
  binW: number,
  binH: number,
  allowRotation: boolean,
  options: StripPackOptions,
): Bin[] {
  const bins: Bin[] = []
  const placed = new Set<number>()

  while (placed.size < items.length) {
    const placements: BinPlacement[] = []
    let currentX = 0
    let placedAny = false

    while (currentX < binW) {
      const remainW = binW - currentX

      let colWidth = 0
      for (let idx = 0; idx < items.length; idx++) {
        if (placed.has(idx)) continue
        const item = items[idx]
        if (item.w <= remainW && item.h <= binH) colWidth = Math.max(colWidth, item.w)
        if (allowRotation && !item.noRotate && Math.abs(item.w - item.h) > 0.1 && item.h <= remainW && item.w <= binH) {
          colWidth = Math.max(colWidth, item.h)
        }
      }
      if (colWidth <= 0) break

      if (options.stripLookahead) {
        const candidates = new Set<number>()
        for (let idx = 0; idx < items.length; idx++) {
          if (placed.has(idx)) continue
          const item = items[idx]
          if (item.w <= remainW && item.h <= binH) candidates.add(item.w)
          if (allowRotation && !item.noRotate && Math.abs(item.w - item.h) > 0.1 && item.h <= remainW && item.w <= binH) {
            candidates.add(item.h)
          }
        }
        let bestW = colWidth
        let bestScore = -1
        for (const w of [...candidates].sort((a, b) => b - a).slice(0, 5)) {
          let y = 0
          let score = 0
          const trial = new Set<number>()
          while (y < binH) {
            let placedInCol = false
            for (let idx = 0; idx < items.length; idx++) {
              if (placed.has(idx) || trial.has(idx)) continue
              const item = items[idx]
              if (item.w <= w && item.h <= binH - y) {
                score += item.w * item.h
                y += item.h
                trial.add(idx)
                placedInCol = true
                break
              }
              if (allowRotation && !item.noRotate && Math.abs(item.w - item.h) > 0.1 && item.h <= w && item.w <= binH - y) {
                score += item.w * item.h
                y += item.w
                trial.add(idx)
                placedInCol = true
                break
              }
            }
            if (!placedInCol) break
          }
          score += trial.size * 0.01
          if (score > bestScore) {
            bestScore = score
            bestW = w
          }
        }
        colWidth = bestW
      }

      let currentY = 0
      let colPlaced = false
      while (currentY < binH) {
        let found = false
        for (let idx = 0; idx < items.length; idx++) {
          if (placed.has(idx)) continue
          const item = items[idx]
          if (item.w <= colWidth && item.h <= binH - currentY) {
            placements.push({ itemIndex: idx, x: currentX, y: currentY, w: item.w, h: item.h, rotated: false })
            currentY += item.h
            placed.add(idx)
            found = true
            colPlaced = true
            break
          }
          if (allowRotation && !item.noRotate && Math.abs(item.w - item.h) > 0.1 && item.h <= colWidth && item.w <= binH - currentY) {
            placements.push({ itemIndex: idx, x: currentX, y: currentY, w: item.h, h: item.w, rotated: true })
            currentY += item.w
            placed.add(idx)
            found = true
            colPlaced = true
            break
          }
        }
        if (!found) break
      }

      if (colPlaced) placedAny = true
      currentX += colWidth
    }

    if (!placedAny) break

    const bin: Bin = { placements, freeRects: [] }
    syncBinFreeRects(bin, binW, binH, options.splitHeuristic)
    bins.push(bin)
  }

  return bins
}

// ─── Consolidation + tail repack ─────────────────────────────────────────────

function binEfficiency(bin: Bin, binW: number, binH: number): number {
  if (binW <= 0 || binH <= 0) return 0
  return bin.placements.reduce((s, p) => s + p.w * p.h, 0) / (binW * binH)
}

/** Lower is better: sheet count, then waste (negated used area), then weak tail efficiency. */
function tailRepackScore(bins: Bin[], binW: number, binH: number): [number, number, number] {
  const sheets = bins.length
  const usedArea = binsUsedArea(bins)
  const lastEff = bins.length ? binEfficiency(bins[bins.length - 1], binW, binH) : 0
  return [sheets, -usedArea, -lastEff]
}

function compareTailRepackScore(a: [number, number, number], b: [number, number, number]): number {
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] - b[i]
  }
  return 0
}

const TAIL_REPACK_SORTS: ((a: PackDims, b: PackDims) => number)[] = [
  (a, b) => b.w * b.h - a.w * a.h,
  (a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h) || b.w * b.h - a.w * a.h,
  (a, b) => b.h - a.h || b.w * b.h - a.w * a.h,
  (a, b) => b.w - a.w || b.w * b.h - a.w * a.h,
  (a, b) => Math.min(b.w, b.h) - Math.min(a.w, a.h) || b.w * b.h - a.w * a.h,
]

/**
 * Re-pack the last N boards together — fixes sparse final boards (e.g. 68% + 26% → better split)
 * when one-by-one absorption into existing guillotine free rects fails.
 */
function repackCombinedTailBins(
  bins: Bin[],
  items: PackDims[],
  allowRotation: boolean,
  options: GuillotinePackOptions,
  binW: number,
  binH: number,
  groupSize = 2,
): Bin[] {
  if (bins.length < groupSize) return bins

  const tail = bins.slice(-groupSize)
  const last = tail[tail.length - 1]
  const lastEff = binEfficiency(last, binW, binH)
  const prevEff = tail.length >= 2 ? binEfficiency(tail[tail.length - 2], binW, binH) : 1

  const shouldRepack =
    lastEff < 0.55 ||
    (last.placements.length <= 8 && lastEff < 0.65) ||
    (lastEff < 0.45 && prevEff < 0.8)

  if (!shouldRepack) return bins

  const beforeScore = tailRepackScore(tail, binW, binH)
  const combinedPlacements = tail.flatMap((b) => b.placements)
  const combinedEntries = combinedPlacements.map((p) => ({
    itemIndex: p.itemIndex,
    w: items[p.itemIndex].w,
    h: items[p.itemIndex].h,
    noRotate: items[p.itemIndex].noRotate,
  }))

  const optionVariants: GuillotinePackOptions[] = [
    options,
    { ...options, placementHeuristic: 'bssf', openBin: true },
    { ...options, placementHeuristic: 'best-area', openBin: true },
    { ...options, splitHeuristic: 'min-max', openBin: true },
  ]

  let bestRemapped: Bin[] | null = null
  let bestScore: [number, number, number] | null = null

  for (const packOptions of optionVariants) {
    for (const sortFn of TAIL_REPACK_SORTS) {
      const sorted = [...combinedEntries].sort((a, b) => sortFn(a, b))
      const packItems = sorted.map((e) => toPackDims(e))
      const idxMap = sorted.map((e) => e.itemIndex)

      const repacked = guillotineBinPack(packItems, binW, binH, allowRotation, packOptions)
      const remapped: Bin[] = repacked.map((bin) => ({
        placements: bin.placements.map((p) => ({ ...p, itemIndex: idxMap[p.itemIndex] })),
        freeRects: bin.freeRects,
      }))

      if (!binsAreValid(remapped, binW, binH)) continue

      const score = tailRepackScore(remapped, binW, binH)
      if (bestScore == null || compareTailRepackScore(score, bestScore) < 0) {
        bestScore = score
        bestRemapped = remapped
      }
    }
  }

  if (!bestRemapped || bestScore == null) return bins
  if (compareTailRepackScore(bestScore, beforeScore) >= 0) return bins

  const prefix = bins.slice(0, -groupSize)
  const candidate = [...prefix, ...bestRemapped]
  return binsAreValid(candidate, binW, binH) ? candidate : bins
}

function tryAbsorbPlacement(
  bins: Bin[],
  upToBin: number,
  placement: BinPlacement,
  items: PackDims[],
  allowRotation: boolean,
  options: GuillotinePackOptions,
  binW: number,
  binH: number,
): boolean {
  const item = items[placement.itemIndex]

  for (let b = 0; b < upToBin; b++) {
    const bin = bins[b]
    if (!syncBinFreeRects(bin, binW, binH, options.splitHeuristic)) continue

    const orientations: { w: number; h: number; rotated: boolean }[] = [
      { w: item.w, h: item.h, rotated: false },
    ]
    if (allowRotation && !item.noRotate && Math.abs(item.w - item.h) > 0.1) {
      orientations.push({ w: item.h, h: item.w, rotated: true })
    }

    for (let r = 0; r < bin.freeRects.length; r++) {
      const rect = bin.freeRects[r]

      for (const orient of orientations) {
        if (orient.w > rect.w || orient.h > rect.h) continue

        const candidate: BinPlacement = {
          itemIndex: placement.itemIndex,
          x: rect.x,
          y: rect.y,
          w: orient.w,
          h: orient.h,
          rotated: orient.rotated,
        }
        if (overlapsAnyPlacement(candidate, bin.placements)) continue

        bin.placements.push(candidate)
        guillotineSplit(bin.freeRects, r, orient.w, orient.h, options.splitHeuristic)
        mergeAdjacentRects(bin.freeRects)
        return true
      }
    }
  }

  return false
}

function consolidateBins(
  bins: Bin[],
  items: PackDims[],
  allowRotation: boolean,
  options: GuillotinePackOptions,
  binW: number,
  binH: number,
): Bin[] {
  if (bins.length <= 1) return bins

  let working = bins.map(cloneBin)

  let changed = true
  while (changed) {
    changed = false

    for (let i = working.length - 1; i >= 1; i--) {
      const source = working[i]
      const remaining: BinPlacement[] = []

      for (const placement of source.placements) {
        if (tryAbsorbPlacement(working, i, placement, items, allowRotation, options, binW, binH)) {
          changed = true
        } else {
          remaining.push(placement)
        }
      }

      if (remaining.length === 0) {
        working.splice(i, 1)
        changed = true
      } else if (remaining.length < source.placements.length) {
        working[i] = { placements: remaining, freeRects: [] }
        syncBinFreeRects(working[i], binW, binH, options.splitHeuristic)
        changed = true
      }
    }
  }

  return working
}

function repackTailBins(
  bins: Bin[],
  items: PackDims[],
  allowRotation: boolean,
  options: GuillotinePackOptions,
  binW: number,
  binH: number,
): Bin[] {
  if (bins.length <= 1) return bins

  let working = bins.map(cloneBin)
  const last = working[working.length - 1]
  const usedArea = last.placements.reduce((s, p) => s + p.w * p.h, 0)
  const efficiency = usedArea / (binW * binH)

  if (efficiency > 0.6 || last.placements.length > 8) return working

  const tailParts = [...last.placements]
  working.pop()

  for (const placement of tailParts) {
    if (tryAbsorbPlacement(working, working.length, placement, items, allowRotation, options, binW, binH)) {
      continue
    }

    const orphanItems = [items[placement.itemIndex]]
    const orphanPack = guillotineBinPack(orphanItems, binW, binH, allowRotation, options)
    if (orphanPack.length === 0) continue

    const orphanPlacement = { ...orphanPack[0].placements[0], itemIndex: placement.itemIndex }
    if (!tryAbsorbPlacement(working, working.length, orphanPlacement, items, allowRotation, options, binW, binH)) {
      const bin: Bin = { placements: [orphanPlacement], freeRects: [] }
      syncBinFreeRects(bin, binW, binH, options.splitHeuristic)
      working.push(bin)
    }
  }

  return working
}

function binsUsedArea(bins: Bin[]): number {
  return bins.reduce((sum, bin) => sum + bin.placements.reduce((s, p) => s + p.w * p.h, 0), 0)
}

function runPackCandidate(
  packItems: PackDims[],
  usableWidth: number,
  usableLength: number,
  allowRotation: boolean,
  _packingStrategy: OptimizationConfig['packingStrategy'],
  mode: PackMode,
  guillotineOptions: GuillotinePackOptions,
  stripOptions: StripPackOptions,
): Bin[] {
  if (mode === 'anchor-fill') {
    return anchorFillGuillotineBinPack(packItems, usableWidth, usableLength, allowRotation, guillotineOptions)
  }
  if (mode === 'rip-first') {
    return crossFirstStripBinPack(packItems, usableWidth, usableLength, allowRotation, stripOptions)
  }
  if (mode === 'cross-first') {
    return stripBinPack(packItems, usableWidth, usableLength, allowRotation, stripOptions)
  }
  return guillotineBinPack(packItems, usableWidth, usableLength, allowRotation, guillotineOptions)
}

function postProcessBins(
  bins: Bin[],
  packItems: PackDims[],
  allowRotation: boolean,
  guillotineOptions: GuillotinePackOptions,
  binW: number,
  binH: number,
): Bin[] {
  const baseline = bins.map(cloneBin)
  if (!binsAreValid(baseline, binW, binH)) return baseline

  let result = consolidateBins(baseline, packItems, allowRotation, guillotineOptions, binW, binH)
  result = repackTailBins(result, packItems, allowRotation, guillotineOptions, binW, binH)
  result = repackCombinedTailBins(result, packItems, allowRotation, guillotineOptions, binW, binH)

  if (!binsAreValid(result, binW, binH)) return baseline
  return result
}

// ─── Main entry point ─────────────────────────────────────────────────────────

export function packWithMaxRects(
  parts: OptimizerPart[],
  material: OptimizerMaterial,
  config: OptimizationConfig,
): LayoutResult {
  const boardWidth = Number(material.width) || 1220
  const boardLength = Number(material.length) || 2440
  const kerf = Number(config.kerf) || 3.2
  const stockTrim = Number(config.stockTrim) || 3.0
  const partPadding = Number(config.partPadding) || 0.0
  // Rotation is a global on/off. Grain now locks rotation PER PART (not per group),
  // so non-grain parts (e.g. internal panels) can still rotate to plug gaps even
  // when the same material has grained parts on the sheet.
  const allowRotation = !!config.rotation
  const grainLockActive = !!config.grainConstraint
  const grainMatchActive = !!config.grainMatching
  const partGrainLocked = (part: OptimizerPart) => grainLockActive && part.grainConstraint === true
  const partGrainWidthOnly = (part: OptimizerPart) => part.grainWidthConstraint === true
  const partGrainKey = (part: OptimizerPart) =>
    grainMatchActive && part.grainMatchGroup ? String(part.grainMatchGroup) : ''

  // Usable nest bin: trim both edges + one lead kerf; each packed part slot is roughSize + kerf.
  const usableWidth = boardWidth - stockTrim * 2 - kerf
  const usableLength = boardLength - stockTrim * 2 - kerf

  const expandedParts = expandPartsByCopies(parts)

  const adjustedParts: PreparedOptimizerPart[] = expandedParts.map((part) => {
    const { widthReduction, lengthReduction } = calcEdgeBandingReduction(part.edgeBanding)
    const roughW = Math.max(0, Number(part.width) - widthReduction)
    const roughL = Math.max(0, Number(part.length) - lengthReduction)
    if (partGrainWidthOnly(part)) {
      // Width-grain: nest in rotated footprint only (see orientPanel in guillotineNesting).
      return {
        ...part,
        roughCutWidth: roughL,
        roughCutLength: roughW,
        packW: roughL + kerf,
        packL: roughW + kerf,
      }
    }
    return { ...part, roughCutWidth: roughW, roughCutLength: roughL, packW: roughW + kerf, packL: roughL + kerf }
  })

  const minPartSize = 10
  const validParts = adjustedParts.filter((part) => {
    if (part.roughCutWidth < minPartSize || part.roughCutLength < minPartSize) return false
    const iw = part.packW + 2 * partPadding
    const ih = part.packL + 2 * partPadding
    if (partGrainWidthOnly(part)) {
      return iw <= usableWidth && ih <= usableLength
    }
    const fitsOriginal = iw <= usableWidth && ih <= usableLength
    const fitsRotated =
      allowRotation && !partGrainLocked(part) && ih <= usableWidth && iw <= usableLength
    return fitsOriginal || fitsRotated
  })

  if (validParts.length === 0) {
    return {
      materialGroup: null,
      layouts: [
        {
          id: 1,
          materialName: material.name,
          thickness: material.thickness,
          wastePercentage: 0,
          efficiencyPercentage: 0,
          totalParts: 0,
          totalSheets: 0,
          sheets: [],
          materialGroup: material.name,
        },
      ],
      summary: { totalSheets: 0, totalWaste: 0, efficiency: 0, totalParts: 0, totalArea: 0 },
    }
  }

  const baseItems: PackItem[] = validParts.map((part, idx) => {
    const grainKey = partGrainKey(part)
    return {
      w: part.packW + 2 * partPadding,
      h: part.packL + 2 * partPadding,
      origIdx: idx,
      component: part.component || '',
      subAssembly: part.subAssembly || '',
      // Grain-matched fronts must keep grain direction → never rotate.
      noRotate: partGrainLocked(part) || partGrainWidthOnly(part) || grainKey !== '',
      grainKey: grainKey || undefined,
      grainSeq: part.grainMatchSeq ?? 0,
    }
  })

  const hasGrainMatch = baseItems.some((i) => i.grainKey)
  // When grain matching is on, pin a single sort that clusters each set together
  // in sequence so members are cut adjacent and grain flows across them. This can
  // trade a little yield for visual continuity (the documented MaxCut behaviour).
  const grainMatchSort = (a: PackItem, b: PackItem): number => {
    const ka = a.grainKey ?? ''
    const kb = b.grainKey ?? ''
    if (ka !== kb) {
      if (ka === '') return 1
      if (kb === '') return -1
      return ka.localeCompare(kb)
    }
    if (ka !== '') return (a.grainSeq ?? 0) - (b.grainSeq ?? 0)
    return b.w * b.h - a.w * a.h
  }

  const sortStrategies: ((a: PackItem, b: PackItem) => number)[] = [
    (a, b) => {
      const d = b.w * b.h - a.w * a.h
      return Math.abs(d) > 1 ? d : Math.max(b.w, b.h) - Math.max(a.w, a.h)
    },
    (a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h) || b.w * b.h - a.w * a.h,
    (a, b) => b.w - a.w || b.h - a.h,
    (a, b) => b.h - a.h || b.w - a.w,
    (a, b) => b.w + b.h - (a.w + a.h) || b.w * b.h - a.w * a.h,
    (a, b) => Math.min(b.w, b.h) - Math.min(a.w, a.h) || b.w * b.h - a.w * a.h,
    (a, b) => {
      const ra = Math.max(a.w, a.h) / (Math.min(a.w, a.h) || 1)
      const rb = Math.max(b.w, b.h) / (Math.min(b.w, b.h) || 1)
      return rb - ra || b.w * b.h - a.w * a.h
    },
    (a, b) => {
      const dh = Math.abs(b.h - a.h)
      if (dh > 0.1) return b.h - a.h
      return b.w * b.h - a.w * a.h
    },
    (a, b) => {
      const dw = Math.abs(b.w - a.w)
      if (dw > 0.1) return b.w - a.w
      return b.w * b.h - a.w * a.h
    },
    (a, b) => {
      const hb = Math.round(b.h / 10) * 10
      const ha = Math.round(a.h / 10) * 10
      if (hb !== ha) return hb - ha
      return b.w * b.h - a.w * a.h
    },
    (a, b) => {
      const ca = `${a.component}|${a.subAssembly}`
      const cb = `${b.component}|${b.subAssembly}`
      if (ca !== cb) return ca.localeCompare(cb)
      return b.w * b.h - a.w * a.h
    },
  ]

  const packingStrategy = config.packingStrategy || 'low-waste'
  const usePanelSawAnchorFill =
    packingStrategy === 'low-waste' && config.nestMachine === 'panel-saw'

  const packModes: PackMode[] =
    packingStrategy === 'easy-cutting'
      ? ['rip-first']
      : usePanelSawAnchorFill
        ? ['anchor-fill', 'guillotine']
        : packingStrategy === 'balanced'
          ? ['guillotine', 'rip-first', 'cross-first']
          : ['guillotine', 'rip-first', 'cross-first']

  const guillotineCombos: GuillotinePackOptions[] =
    packingStrategy === 'easy-cutting'
      ? [{ splitHeuristic: 'max-area', placementHeuristic: 'bssf', openBin: true }]
      : SPLIT_HEURISTICS.flatMap((splitHeuristic) =>
          PLACEMENT_HEURISTICS.map((placementHeuristic) => ({
            splitHeuristic,
            placementHeuristic,
            openBin: true,
          })),
        )

  const stripOptions: StripPackOptions = {
    strategy: packingStrategy === 'easy-cutting' ? 'easy-cutting' : 'balanced',
    stripLookahead: true,
    splitHeuristic: 'max-area',
  }

  let bestBins: Bin[] | null = null
  let bestSheetCount = Infinity
  let bestUsedArea = 0

  const activeSortStrategies = hasGrainMatch ? [grainMatchSort] : sortStrategies

  for (const sortFn of activeSortStrategies) {
    const sorted = [...baseItems].sort(sortFn)
    const idxMap = sorted.map((item) => item.origIdx)
    const packItems = sorted.map((item) => toPackDims(item))

    for (const mode of packModes) {
      const combos =
        mode === 'guillotine'
          ? guillotineCombos
          : [{ splitHeuristic: 'max-area' as SplitHeuristic, placementHeuristic: 'bssf' as PlacementHeuristic, openBin: true }]

      for (const guillotineOptions of combos) {
        const rawBins = runPackCandidate(
          packItems,
          usableWidth,
          usableLength,
          allowRotation,
          packingStrategy,
          mode,
          guillotineOptions,
          stripOptions,
        )

        const remappedBins: Bin[] = rawBins.map((bin) => ({
          placements: bin.placements.map((p) => ({ ...p, itemIndex: idxMap[p.itemIndex] })),
          freeRects: bin.freeRects,
        }))

        if (!binsAreValid(remappedBins, usableWidth, usableLength)) continue

        const processed = postProcessBins(
          remappedBins,
          baseItems.map(toPackDims),
          allowRotation,
          guillotineOptions,
          usableWidth,
          usableLength,
        )

        if (!binsAreValid(processed, usableWidth, usableLength)) continue

        const sheetCount = processed.length
        const usedArea = binsUsedArea(processed)

        if (sheetCount < bestSheetCount || (sheetCount === bestSheetCount && usedArea > bestUsedArea)) {
          bestBins = processed
          bestSheetCount = sheetCount
          bestUsedArea = usedArea
        }
      }
    }
  }

  if (!bestBins) {
    return {
      materialGroup: null,
      layouts: [
        {
          id: 1,
          materialName: material.name,
          thickness: material.thickness,
          wastePercentage: 100,
          efficiencyPercentage: 0,
          totalParts: expandedParts.length,
          totalSheets: 0,
          sheets: [],
          materialGroup: material.name,
        },
      ],
      summary: {
        totalSheets: 0,
        totalWaste: 100,
        efficiency: 0,
        totalParts: expandedParts.length,
        totalArea: expandedParts.reduce((s, p) => s + Number(p.width) * Number(p.length), 0),
      },
    }
  }

  const bins = bestBins
  const items = baseItems

  const sheets: Sheet[] = bins.map((bin, binIndex) => {
    const placedParts: PlacedPart[] = bin.placements.map((p) => {
      const item = items[p.itemIndex]
      const partData = validParts[item.origIdx]

      const roughW = partData.roughCutWidth
      const roughL = partData.roughCutLength
      const origW = Number(partData.width)
      const origL = Number(partData.length)

      const isRotated = p.rotated || partGrainWidthOnly(partData)
      const dispRoughW = isRotated ? roughL : roughW
      const dispRoughL = isRotated ? roughW : roughL

      return {
        partId: partData.id,
        partNumber: partData.partNumber,
        cutlistId: partData.cutlistId,
        copyIndex: partData.copyIndex,
        x: p.x + stockTrim + kerf + partPadding,
        y: p.y + stockTrim + kerf + partPadding,
        width: dispRoughW,
        length: dispRoughL,
        rectWidth: dispRoughW + kerf,
        rectLength: dispRoughL + kerf,
        originalWidth: origW,
        originalLength: origL,
        rotation: isRotated ? 90 : 0,
        isRotated,
        rotated: isRotated,
        description: partData.description,
        edgeBanding: partData.edgeBanding,
        component: partData.component,
        subAssembly: partData.subAssembly,
        thickness: partData.thickness,
        copies: 1,
        info: partData.info ?? '',
        grainMatchGroup: partData.grainMatchGroup,
      }
    })

    const usableArea = usableWidth * usableLength
    const usedArea = placedParts.reduce((s, pt) => s + pt.width * pt.length, 0)
    const efficiency = usableArea > 0 ? Math.min(100, Math.round((usedArea / usableArea) * 100)) : 0

    return {
      sheetNumber: binIndex + 1,
      width: boardWidth,
      length: boardLength,
      parts: placedParts,
      waste: Math.max(0, 100 - efficiency),
      efficiency,
      materialName: material.name,
    }
  })

  const avgEff = sheets.length > 0 ? Math.round(sheets.reduce((s, sh) => s + sh.efficiency, 0) / sheets.length) : 0
  const avgWaste = Math.max(0, 100 - avgEff)

  const layout: Layout = {
    id: 1,
    materialName: material.name,
    thickness: material.thickness,
    wastePercentage: avgWaste,
    efficiencyPercentage: avgEff,
    totalParts: expandedParts.length,
    totalSheets: sheets.length,
    sheets,
    materialGroup: material.name,
  }

  return {
    materialGroup: null,
    layouts: [layout],
    summary: {
      totalSheets: sheets.length,
      totalWaste: avgWaste,
      efficiency: avgEff,
      totalParts: expandedParts.length,
      totalArea: validParts.reduce((s, p) => s + p.roughCutWidth * p.roughCutLength, 0),
    },
  }
}
