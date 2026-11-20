import { describe, expect, it } from 'vitest';
import { generateCutlist } from '@lamna/parametric';
import { runLocalNest } from '../hooks/useNesting';
import { buildKitchenRunModules } from './kitchenRunKit';
import { estimateViewportFpsBudget } from './viewportPerfBudget';
import type { Module, Space } from '@lamna/types';
import { boardSpecsFromCutlist } from '../services/productionPack';
import { newId } from './ids';

function benchRoom(spanMm = 4800): Space {
  return {
    id: 'r-bench',
    name: 'Kitchen',
    walls: [{ id: 'w1', start: { x: 0, y: 0 }, end: { x: spanMm, y: 0 }, thickness: 100, height: 2700 }],
    modules: [],
    doors: [],
    windows: [],
  };
}

function kitModules(baseCount = 3): Module[] {
  const kit = buildKitchenRunModules(benchRoom(4800 + baseCount * 600), undefined, {
    baseCount,
    baseWidthMm: 600,
  });
  expect(kit).not.toBeNull();
  return [
    ...kit!.tallModules,
    ...kit!.baseModules,
    ...kit!.applianceModules,
    ...kit!.wallModules,
    ...kit!.loftModules,
  ];
}

function buildScaledKitchen(copies: number): Module[] {
  const all: Module[] = [];
  for (let c = 0; c < copies; c++) {
    const baseCount = 3 + (c % 3);
    const run = kitModules(baseCount);
    const dx = c * 5200;
    for (const m of run) {
      all.push({ ...m, id: newId('mod'), x: m.x + dx });
    }
  }
  return all;
}

function benchNest(modules: Module[]) {
  const t0 = performance.now();
  const rows = generateCutlist(modules);
  const boards = boardSpecsFromCutlist(rows);
  const nest = runLocalNest(rows, boards, 'panel-saw');
  const elapsed = performance.now() - t0;
  return { rows, nest, elapsed, moduleCount: modules.length };
}

/** Rev 12 P0 — scaled module count matrix (CI gate). */
describe('modelPerfMatrix (rev 12 P0)', () => {
  it('nests ~10-module kitchen run under 2s', () => {
    const { nest, elapsed, rows, moduleCount } = benchNest(kitModules(3));
    expect(moduleCount).toBeGreaterThanOrEqual(8);
    expect(rows.length).toBeGreaterThanOrEqual(8);
    expect(nest.boards.length).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(2000);
  });

  it('nests ~30-module kitchen run under 4s', () => {
    const scaled = buildScaledKitchen(3);
    const { nest, elapsed, rows, moduleCount } = benchNest(scaled);
    expect(moduleCount).toBeGreaterThanOrEqual(24);
    expect(nest.boards.length).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(4000);
  });

  it('nests ~50-module kitchen run under 8s', () => {
    const scaled = buildScaledKitchen(5);
    const { nest, elapsed, moduleCount } = benchNest(scaled);
    expect(moduleCount).toBeGreaterThanOrEqual(40);
    expect(nest.boards.length).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(8000);
  });
});

/** Rev 13 P0 — heuristic viewport FPS budget (CI gate; DevTools still authoritative). */
describe('viewportPerfMatrix (rev 13 P0)', () => {
  it('targets 60 FPS for small kitchen runs', () => {
    const mods = kitModules(3);
    const budget = estimateViewportFpsBudget(mods.length, 1);
    expect(budget.tier).toBe('ok');
    expect(budget.targetFps).toBeGreaterThanOrEqual(30);
  });

  it('warns on large module counts', () => {
    const scaled = buildScaledKitchen(5);
    const budget = estimateViewportFpsBudget(scaled.length, 5);
    expect(['warn', 'critical']).toContain(budget.tier);
    expect(budget.targetFps).toBeLessThanOrEqual(20);
  });
});
