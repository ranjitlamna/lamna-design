/**
 * Yield benchmark runner (PROD-1247).
 * Runs canonical fixture jobs through guillotine or true-shape nest and reports waste/board metrics.
 */
import { readFileSync } from 'node:fs';
import { nestPanelsGuillotine } from './guillotineNesting.js';
import { nestPanelsTrueShape } from './trueShapeNesting.js';
import type { CutlistRow } from './types.js';
import type { OffcutBoardSpec } from './offcutLibrary.js';

export type YieldBenchmarkNestMode = 'guillotine' | 'true-shape';

export interface YieldBenchmarkFixture {
  id: string;
  label: string;
  /** Optional CutListEvo baseline waste % for delta reporting. */
  cleBaselineWastePct?: number;
  /** Nest engine for this job. Default guillotine; L-cut jobs should use true-shape. */
  nestMode?: YieldBenchmarkNestMode;
  board: { material: string; thick: number; width: number; length: number; kerf?: number };
  nest: {
    stockTrim?: number;
    partPadding?: number;
    rotation?: boolean;
    grainMatching?: boolean;
    packingStrategy?: 'low-waste' | 'balanced' | 'easy-cutting' | 'auto';
    /** Try all guillotine strategies and pick best yield. */
    autoStrategy?: boolean;
    bookMatchStacking?: boolean;
    /** CUT-EASE-C16. Default 1 = today’s one-sheet-per-pass. */
    stackHeight?: number;
  };
  /** Optional offcuts to prefer before stock (Phase 1.3+). */
  offcutBoards?: OffcutBoardSpec[];
  rows: CutlistRow[];
}

export interface YieldBenchmarkResult {
  id: string;
  label: string;
  nestMode: YieldBenchmarkNestMode;
  algorithm: string;
  sheetCount: number;
  wastePct: number;
  efficiencyPct: number;
  unplacedCount: number;
  cleBaselineWastePct: number | null;
  deltaVsClePct: number | null;
  /** Guillotine saw passes after stacking (same waste as unstacked). */
  sawOps: number | null;
  unstackedSawOps: number | null;
}

function wasteFromSummary(summary: { overallUtilization: number }): number {
  return Math.round((1 - summary.overallUtilization) * 1000) / 10;
}

function boardSpecFromFixture(fixture: YieldBenchmarkFixture) {
  return {
    material: fixture.board.material,
    thick: fixture.board.thick,
    width: fixture.board.width,
    length: fixture.board.length,
    kerf: fixture.board.kerf ?? 4,
  };
}

function resolveNestMode(fixture: YieldBenchmarkFixture): YieldBenchmarkNestMode {
  return fixture.nestMode ?? 'guillotine';
}

function runGuillotineBenchmark(fixture: YieldBenchmarkFixture) {
  const boardSpec = boardSpecFromFixture(fixture);
  const packingStrategy =
    fixture.nest.packingStrategy ??
    (fixture.nest.autoStrategy ? 'auto' : 'low-waste');
  return nestPanelsGuillotine(fixture.rows, [boardSpec], {
    machine: 'beam-saw',
    stockTrim: fixture.nest.stockTrim ?? 5,
    partPadding: fixture.nest.partPadding ?? 0,
    rotation: fixture.nest.rotation ?? true,
    grainMatching: fixture.nest.grainMatching ?? false,
    packingStrategy,
    bookMatchStacking: fixture.nest.bookMatchStacking ?? false,
    stackHeight: fixture.nest.stackHeight ?? 1,
    offcutBoards: fixture.offcutBoards,
  });
}

function runTrueShapeBenchmark(fixture: YieldBenchmarkFixture) {
  const boardSpec = boardSpecFromFixture(fixture);
  return nestPanelsTrueShape(fixture.rows, [boardSpec]);
}

export function runYieldBenchmark(fixture: YieldBenchmarkFixture): YieldBenchmarkResult {
  const nestMode = resolveNestMode(fixture);
  const result =
    nestMode === 'true-shape' ? runTrueShapeBenchmark(fixture) : runGuillotineBenchmark(fixture);
  const wastePct = wasteFromSummary(result.summary);
  const cle = fixture.cleBaselineWastePct ?? null;
  const stacking = 'stacking' in result ? result.stacking : undefined;
  return {
    id: fixture.id,
    label: fixture.label,
    nestMode,
    algorithm: result.algorithm,
    sheetCount: result.summary.sheetCount,
    wastePct,
    efficiencyPct: Math.round(result.summary.overallUtilization * 1000) / 10,
    unplacedCount: result.summary.unplacedPanelCount,
    cleBaselineWastePct: cle,
    deltaVsClePct: cle != null ? Math.round((wastePct - cle) * 10) / 10 : null,
    sawOps: stacking?.sawOps ?? null,
    unstackedSawOps: stacking?.unstackedSawOps ?? null,
  };
}

export function runYieldBenchmarkSuite(fixtures: YieldBenchmarkFixture[]): YieldBenchmarkResult[] {
  return fixtures.map(runYieldBenchmark);
}

export function loadYieldBenchmarkFixture(path: string): YieldBenchmarkFixture {
  const raw = JSON.parse(readFileSync(path, 'utf8')) as YieldBenchmarkFixture;
  return raw;
}

export function formatYieldBenchmarkMarkdown(results: YieldBenchmarkResult[]): string {
  const lines = [
    '# Yield benchmark',
    '',
    '| Job | Nest | Sheets | Waste % | Yield % | Unplaced | Saw ops | Unstacked ops | CLE waste % | Δ vs CLE |',
    '|-----|------|--------|---------|---------|----------|---------|---------------|-------------|----------|',
  ];
  for (const r of results) {
    lines.push(
      `| ${r.label} | ${r.nestMode} | ${r.sheetCount} | ${r.wastePct} | ${r.efficiencyPct} | ${r.unplacedCount} | ${r.sawOps ?? '—'} | ${r.unstackedSawOps ?? '—'} | ${r.cleBaselineWastePct ?? '—'} | ${r.deltaVsClePct ?? '—'} |`,
    );
  }
  return `${lines.join('\n')}\n`;
}
