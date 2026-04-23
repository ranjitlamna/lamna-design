import type { LightFixture, Module, WardrobeInternal } from '@lamna/types';
import type { LuxGrid } from './luxGrid.js';

/**
 * Photometric report — distilled stats over a `LuxGrid` so designers can
 * compare a layout against IES / EN 12464 / IS SP 72 thresholds without
 * having to eyeball the heatmap.
 *
 * `uniformityRatio = avg / min`. Lower is better; values >= 0.6 are
 * acceptable for residential general lighting per IS SP 72:2010.
 */
export interface PhotometricReport {
  cellCount: number;
  /** Cells inside the bounded grid that received any contribution. */
  litCellCount: number;
  avgLux: number;
  medianLux: number;
  minLux: number;
  maxLux: number;
  /** avg / min ratio. `Infinity` when min is 0. */
  uniformityRatio: number;
  /** Fraction of cells below `targetLux`. */
  fractionBelowTarget: number;
  /** Fraction of cells above `targetLux × 1.5` (over-lit, glare risk). */
  fractionOverlit: number;
  /** The threshold the report was compared against. */
  targetLux: number;
  /** Pass/fail per the simple rule (avg >= target AND uniformity >= 0.4). */
  meetsTarget: boolean;
  /** Code-table label resolved from the use-case (e.g. "kitchen-task"). */
  useCase: string;
}

export interface PhotometricReportOptions {
  /** Target lux level the report compares against. Defaults to 300 lux. */
  targetLux?: number;
  /** Use-case label (kitchen-task, living-general, bedroom-bedside). */
  useCase?: string;
}

/** Reasonable IS SP 72 / EN 12464 task targets for common rooms. */
/**
 * Map wardrobe `led-strip` internals to synthetic down-facing strip fixtures
 * for the coarse {@link computeLuxGrid} stub. Intended when wardrobe doors
 * are treated as open so interior lighting reaches the working plane.
 */
export function wardrobeLedStripsAsLightFixtures(
  modules: Module[],
  internals: WardrobeInternal[],
  options: { assumeDoorsOpen?: boolean } = {}
): LightFixture[] {
  if (options.assumeDoorsOpen === false) return [];
  const byId = new Map(modules.map((m) => [m.id, m]));
  const out: LightFixture[] = [];
  let seq = 0;
  for (const wi of internals) {
    if (wi.kind !== 'led-strip') continue;
    const mod = byId.get(wi.moduleId);
    if (!mod) continue;
    const cx = mod.x + mod.width / 2;
    const cy = mod.y + mod.depth / 2;
    const lmPerM = wi.ledLumensPerM ?? 900;
    const lenM = wi.width / 1000;
    const lumens = Math.min(20_000, Math.max(50, lenM * lmPerM * 0.12));
    out.push({
      id: `wardrobe-led-stub-${wi.id}-${seq++}`,
      kind: 'strip',
      x: cx,
      y: cy,
      z: Math.max(200, mod.height * 0.88),
      lumens,
      beamDeg: 110,
      length: wi.width,
      kelvin: wi.ledKelvin ?? 4000,
      on: true,
    });
  }
  return out;
}

export const PHOTOMETRIC_TARGETS: Record<string, number> = {
  'living-general': 100,
  'living-task': 300,
  'kitchen-general': 300,
  'kitchen-task': 500,
  'bedroom-general': 100,
  'bedroom-bedside': 300,
  'bath-general': 200,
  'bath-mirror': 500,
  'office-task': 500,
  'office-detail': 750,
  'corridor': 100,
};

export function generatePhotometricReport(
  grid: LuxGrid,
  opts: PhotometricReportOptions = {}
): PhotometricReport {
  const useCase = opts.useCase ?? 'living-general';
  const targetLux = opts.targetLux ?? PHOTOMETRIC_TARGETS[useCase] ?? 300;
  const arr = Array.from(grid.values);
  const cellCount = arr.length;
  if (cellCount === 0) {
    return {
      cellCount: 0,
      litCellCount: 0,
      avgLux: 0,
      medianLux: 0,
      minLux: 0,
      maxLux: 0,
      uniformityRatio: Infinity,
      fractionBelowTarget: 1,
      fractionOverlit: 0,
      targetLux,
      meetsTarget: false,
      useCase,
    };
  }
  const sorted = arr.slice().sort((a, b) => a - b);
  const sum = arr.reduce((s, v) => s + v, 0);
  const avgLux = sum / cellCount;
  const minLux = sorted[0]!;
  const maxLux = sorted[sorted.length - 1]!;
  const medianLux = sorted[Math.floor(cellCount / 2)]!;
  const uniformityRatio = minLux > 0 ? avgLux / minLux : Infinity;
  const litCellCount = arr.filter((v) => v > 0.5).length;
  const fractionBelowTarget = arr.filter((v) => v < targetLux).length / cellCount;
  const overlitThreshold = targetLux * 1.5;
  const fractionOverlit = arr.filter((v) => v > overlitThreshold).length / cellCount;
  const meetsTarget =
    avgLux >= targetLux &&
    (uniformityRatio === Infinity ? false : uniformityRatio <= 2.5);
  return {
    cellCount,
    litCellCount,
    avgLux,
    medianLux,
    minLux,
    maxLux,
    uniformityRatio,
    fractionBelowTarget,
    fractionOverlit,
    targetLux,
    meetsTarget,
    useCase,
  };
}
