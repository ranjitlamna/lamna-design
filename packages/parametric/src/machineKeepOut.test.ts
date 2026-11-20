import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import type { CutlistRow, MachineProfile } from '@lamna/types';
import {
  applyMachineKeepOut,
  applyMachineKeepOutsToRows,
  chooseCncRotation,
  opsClearKeepOuts,
  workpieceSize,
} from './machineKeepOut.js';
import { rowToPgmx } from './cncFormats.js';

const FIXTURE = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../docs/cnc-validation/fixtures/jaali-back-panel.json'
);

const clampRight: MachineProfile = {
  id: 'scm-clamp',
  vendor: 'scm',
  bedX: 3200,
  bedY: 1600,
  keepOuts: [{ x: 0.7, y: 0, w: 0.3, h: 100, xUnit: 'fraction', yUnit: 'mm' }],
};

describe('machine keep-outs (A6)', () => {
  it('jaali-back-panel re-emits with keep-out (0.7L–1.0L, 0–100 mm); ops stay outside', () => {
    const fx = JSON.parse(readFileSync(FIXTURE, 'utf8')) as { row: CutlistRow };
    const chosen = chooseCncRotation(fx.row, clampRight);
    expect(chosen.blocker).toBeUndefined();
    expect([0, 90, 180, 270]).toContain(chosen.rotation);
    const applied = applyMachineKeepOut(fx.row, clampRight);
    expect(applied.blocker).toBeUndefined();
    expect(applied.row.cncRotation).toBe(chosen.rotation);
    expect(opsClearKeepOuts(applied.row, clampRight, chosen.rotation)).toBe(true);
    const { contents } = rowToPgmx(applied.row, 1, { project: 'jaali-demo', pgmxFull: true });
    expect(contents).toMatch(/cncRotation="(0|90|180|270)"/);
    expect(contents).toContain('InnerContour');
  });

  it('raises factory.blocker when no rotation clears keep-outs', () => {
    const row: CutlistRow = {
      panel: 'Back Panel',
      copies: 1,
      thick: 18,
      width: 400,
      length: 400,
      material: 'White Laminate',
      f: '',
      b: '',
      l: '',
      r: '',
      info: '',
      shape: {
        kind: 'rect',
        holesMm: [
          [
            [0, 0],
            [400, 0],
            [400, 400],
            [0, 400],
          ],
        ],
      },
    };
    const wall: MachineProfile = {
      id: 'full-clamp',
      vendor: 'homag',
      bedX: 2000,
      bedY: 1000,
      keepOuts: [{ x: 0, y: 0, w: 1, h: 1, unit: 'fraction' }],
    };
    const chosen = chooseCncRotation(row, wall);
    expect(chosen.blocker?.code).toBe('factory.blocker');
    expect(applyMachineKeepOut(row, wall).row.publishBlockReasons?.[0]).toMatch(/keep-out/i);
  });
});

function panel(length: number, width: number, panel = 'Side Panel'): CutlistRow {
  return {
    panel,
    copies: 1,
    thick: 18,
    width,
    length,
    material: 'White Laminate',
    f: '',
    b: '',
    l: '',
    r: '',
    info: '',
  };
}

describe('machine maxY (E8)', () => {
  const maxYOnly: MachineProfile = {
    id: 'scm-maxy',
    vendor: 'scm',
    bedX: 3200,
    bedY: 1600,
    maxY: 1600,
    keepOuts: [],
  };

  it('rejects every rotation when workpiece W exceeds maxY on both axes', () => {
    const row = panel(2000, 1800, 'Tall Side');
    const chosen = chooseCncRotation(row, maxYOnly);
    expect(chosen.blocker?.code).toBe('factory.blocker');
    expect(chosen.blocker?.message).toMatch(/maxY/);
    expect(applyMachineKeepOut(row, maxYOnly).row.publishBlockReasons?.[0]).toMatch(/maxY/);
  });

  it('keeps 0/180 when 90/270 would make W > maxY', () => {
    const row = panel(2000, 400);
    const chosen = chooseCncRotation(row, maxYOnly);
    expect(chosen.blocker).toBeUndefined();
    expect([0, 180]).toContain(chosen.rotation);
    expect(workpieceSize(row.length, row.width, chosen.rotation).W).toBeLessThanOrEqual(1600);
  });

  it('applyMachineKeepOutsToRows honours maxY when keepOuts are empty', () => {
    const rows = applyMachineKeepOutsToRows([panel(2000, 1800, 'Tall Side')], [maxYOnly]);
    expect(rows[0]?.publishBlockReasons?.[0]).toMatch(/maxY/);
  });
});
