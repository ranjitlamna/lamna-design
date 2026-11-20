import { describe, expect, it } from 'vitest';
import type { CutlistRow } from '@lamna/types';
import { buildMachineCamCsv, isCncBundleFormat, parseMachiningOps, rowToPgmx } from './cncFormats.js';

const row: CutlistRow = {
  panel: 'Left Panel',
  copies: 2,
  thick: 18,
  width: 580,
  length: 720,
  material: 'BWR Ply',
  f: '1mm white',
  b: '',
  l: '',
  r: '',
  info: 'test',
};

describe('cncFormats', () => {
  it('isCncBundleFormat guards known ids', () => {
    expect(isCncBundleFormat('mpr')).toBe(true);
    expect(isCncBundleFormat('csv')).toBe(true);
    expect(isCncBundleFormat('ban')).toBe(true);
    expect(isCncBundleFormat('tcn')).toBe(true);
    expect(isCncBundleFormat('nope')).toBe(false);
  });

  it('rowToPgmx embeds stock dimensions', () => {
    const { filename, contents } = rowToPgmx(row, 3, { project: 'Kitchen A' });
    expect(filename.endsWith('.pgmx')).toBe(true);
    expect(contents).toContain('<PGMX');
    expect(contents).toContain('720.000');
    expect(contents).toContain('580.000');
  });

  it('parseMachiningOps extracts bores, dados and system32 rows', () => {
    const ops = parseMachiningOps(
      'bore F x=32 y=8 d=5 z=12.5; bore F x=32 y=712 d=5 z=12.5, dado F x1=0 y1=20 x2=580 y2=20 z=10; system32 F y=37 d=5 z=13'
    );
    expect(ops.bores).toHaveLength(2);
    expect(ops.bores[0]).toMatchObject({ face: 'F', x: 32, y: 8, diameter: 5, depth: 12.5 });
    expect(ops.dados[0]).toMatchObject({ x1: 0, x2: 580, depth: 10 });
    expect(ops.system32[0]).toMatchObject({ face: 'F', y: 37, diameter: 5, depth: 13 });
  });

  it('rowToPgmx with pgmxFull does not invent corner dowels when info has no bores', () => {
    const { contents } = rowToPgmx(row, 1, { pgmxFull: true });
    expect(contents).not.toContain('<Drills');
  });

  it('rowToPgmx with pgmxFull emits Drills, Groove and System32 from info DSL', () => {
    const r: CutlistRow = {
      ...row,
      info: 'bore F x=32 y=8 d=5 z=12.5, dado F x1=0 y1=20 x2=580 y2=20 z=10, system32 F y=37 d=5 z=13',
    };
    const { contents } = rowToPgmx(r, 1, { pgmxFull: true });
    expect(contents).toContain('<Drills face="F" depth="12.500">');
    expect(contents).toContain('<Groove face="F" depth="10.000">');
    expect(contents).toContain('<System32 face="F"');
    expect(contents).toContain('pitch="32"');
  });

  it('rowToPgmx with pgmxFull emits contour outline for shaped panels', () => {
    const r: CutlistRow = {
      ...row,
      panel: 'Curved Front',
      shape: {
        kind: 'contour',
        outlineMm: [
          [0, 0],
          [400, 0],
          [400, 600],
          [0, 600],
        ],
      },
    };
    const { contents } = rowToPgmx(r, 1, { pgmxFull: true });
    expect(contents).toContain('<Outline>');
    expect(contents).toContain('x1="400.000" y1="0.000" x2="400.000" y2="600.000"');
  });

  it('buildMachineCamCsv includes header and rows', () => {
    const { filename, contents } = buildMachineCamCsv([row], { project: 'P1' });
    expect(filename.endsWith('.csv')).toBe(true);
    const lines = contents.split('\n');
    expect(lines[0]).toContain('length_mm');
    expect(lines.length).toBe(2);
    expect(lines[1]).toContain('Left Panel');
  });
});
