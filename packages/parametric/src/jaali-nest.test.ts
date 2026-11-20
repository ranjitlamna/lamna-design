import { describe, expect, it } from 'vitest';
import type { CutlistRow, Module, SweepSolid } from '@lamna/types';
import { generateCutlist } from './engine.js';
import { nestPanels } from './nesting.js';
import { rowToHomagMpr, rowToBiesseCix } from './postprocessor.js';
import { rowToPgmx } from './cncFormats.js';
import type { ShapedCutlistRow } from './panelShape.js';

const baseModule: Module = {
  id: 'm-jaali-nest',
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

function buildJaaliModule(): { mod: Module; sweeps: SweepSolid[]; backRow: ShapedCutlistRow } {
  const sweeps: SweepSolid[] = [];
  const csgOps = [];
  let n = 0;
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 4; col++) {
      const id = `sw-${n++}`;
      sweeps.push(rectMotifSweep(id, 120 + col * 120, 250 + row * 120));
      csgOps.push({
        id: `csg-${id}`,
        op: 'subtract' as const,
        toolRef: { kind: 'sweep-solid' as const, entityId: id },
      });
    }
  }
  const mod: Module = { ...baseModule, csgOps };
  const rows = generateCutlist([mod], undefined, sweeps);
  const backRow = rows.find((r) => r.panel === 'Back Panel') as ShapedCutlistRow;
  return { mod, sweeps, backRow };
}

describe('jaali server production path', () => {
  it('design → cutlist → nest places holed back panel without overlap', () => {
    const { backRow } = buildJaaliModule();
    expect(backRow.shape?.holesMm?.length).toBe(12);

    const result = nestPanels([backRow as CutlistRow], [
      { material: 'White Laminate', thick: backRow.thick, width: 1220, length: 2440, kerf: 4 },
    ]);
    expect(result.unplaced).toHaveLength(0);
    expect(result.boards[0]?.placed).toHaveLength(1);
    expect(result.summary.overallUtilization).toBeGreaterThan(0);
  });

  it('Homag / Biesse / SCM postprocessors accept jaali back panel row', () => {
    const { backRow } = buildJaaliModule();
    const homag = rowToHomagMpr(backRow, 1, { project: 'jaali-demo' });
    expect(homag.contents).toContain('[ENDE]');
    expect(homag.contents).toContain('564.00');

    const biesse = rowToBiesseCix(backRow, 1, { project: 'jaali-demo' });
    expect(biesse.contents).toContain('BEGIN PANEL');

    const scm = rowToPgmx(backRow, 1, { project: 'jaali-demo', pgmxFull: true });
    expect(scm.contents).toContain('<InnerContour index="1" through="true">');
    expect(scm.contents).toContain('<InnerContour index="12" through="true">');
  });
});
