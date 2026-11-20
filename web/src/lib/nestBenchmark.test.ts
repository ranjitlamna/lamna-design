import { describe, expect, it } from 'vitest';
import { generateCutlist } from '@lamna/parametric';
import { runLocalNest } from '../hooks/useNesting';
import { buildKitchenRunModules } from './kitchenRunKit';
import type { Space } from '@lamna/types';
import { boardSpecsFromCutlist } from '../services/productionPack';

const benchRoom: Space = {
  id: 'r-bench',
  name: 'Kitchen',
  walls: [{ id: 'w1', start: { x: 0, y: 0 }, end: { x: 4800, y: 0 }, thickness: 100, height: 2700 }],
  modules: [],
  doors: [],
  windows: [],
};

describe('nestBenchmark (rev 10 P1)', () => {
  it('nests full kitchen cutlist under 2s locally', () => {
    const kit = buildKitchenRunModules(benchRoom, undefined, { baseCount: 4, baseWidthMm: 600 });
    expect(kit).not.toBeNull();
    const modules = [
      ...kit!.tallModules,
      ...kit!.baseModules,
      ...kit!.applianceModules,
      ...kit!.wallModules,
      ...kit!.loftModules,
    ];
    const t0 = performance.now();
    const rows = generateCutlist(modules);
    expect(rows.length).toBeGreaterThanOrEqual(8);
    const boards = boardSpecsFromCutlist(rows);
    const nest = runLocalNest(rows, boards, 'panel-saw');
    const elapsed = performance.now() - t0;
    expect(nest.boards.length).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(2000);
  });
});
