import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import type { CutlistRow, Module, SweepSolid } from '@lamna/types';
import { rowToPgmx } from './cncFormats.js';
import { generateCutlist, deriveModuleCutHoles } from './engine.js';
import type { ShapedCutlistRow } from './panelShape.js';

const FIXTURE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../docs/cnc-validation/fixtures');

const baseModule: Module = {
  id: 'm-jaali',
  type: 'base',
  x: 100,
  y: 200,
  width: 600,
  height: 720,
  depth: 580,
  thick: 18,
  shelves: 0,
  drawers: 0,
  material: 'White Laminate',
};

function rectMotifSweep(id: string, uCenter: number, dCenter: number): SweepSolid {
  const cx = baseModule.x + uCenter;
  const cy = baseModule.y + dCenter;
  const hw = 40;
  const hd = 10;
  return {
    id,
    profileId: 'rectangle',
    profileSizeMm: 120,
    elevation: 200,
    closedPath: true,
    mode: 'path',
    path: [
      { x: cx - hw, y: cy - hd },
      { x: cx + hw, y: cy - hd },
      { x: cx + hw, y: cy + hd },
      { x: cx - hw, y: cy + hd },
    ],
  };
}

describe('jaali production path', () => {
  it('deriveModuleCutHoles projects sweep subtract ops onto panel-local holes', () => {
    const sw = rectMotifSweep('sw1', 300, 290);
    const mod: Module = {
      ...baseModule,
      csgOps: [{ id: 'c1', op: 'subtract', toolRef: { kind: 'sweep-solid', entityId: sw.id } }],
    };
    const holes = deriveModuleCutHoles(mod, [mod], [sw]);
    expect(holes).toHaveLength(1);
    expect(holes[0]).toEqual([
      [260, 200],
      [340, 200],
      [340, 320],
      [260, 320],
    ]);
  });

  it('generateCutlist attaches holesMm on Back Panel for 3×4 jaali grid', () => {
    const sweeps: SweepSolid[] = [];
    const csgOps = [];
    let n = 0;
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 4; col++) {
        const u = 120 + col * 120;
        const d = 250 + row * 120;
        const id = `sw-${n++}`;
        sweeps.push(rectMotifSweep(id, u, d));
        csgOps.push({
          id: `csg-${id}`,
          op: 'subtract' as const,
          toolRef: { kind: 'sweep-solid' as const, entityId: id },
        });
      }
    }
    const mod: Module = { ...baseModule, csgOps };
    const rows = generateCutlist([mod], undefined, sweeps);
    const back = rows.find((r) => r.panel === 'Back Panel') as ShapedCutlistRow | undefined;
    expect(back?.shape?.holesMm?.length).toBe(12);
    expect(back?.info).toContain('jaali:12');
  });

  it('jaali-back-panel.json emits PGMX inner contours for CNC', () => {
    const fx = JSON.parse(
      readFileSync(path.join(FIXTURE_DIR, 'jaali-back-panel.json'), 'utf8')
    ) as {
      project: string;
      index: number;
      row: CutlistRow;
      expectedSnippets: string[];
    };
    const { filename, contents } = rowToPgmx(fx.row, fx.index, {
      project: fx.project,
      pgmxFull: true,
    });
    expect(filename).toMatch(/jaali-demo-0001-Back_Panel\.pgmx$/);
    for (const snippet of fx.expectedSnippets) {
      expect(contents).toContain(snippet);
    }
  });
});
