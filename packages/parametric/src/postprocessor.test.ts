import { describe, it, expect } from 'vitest';
import type { CutlistRow } from '@lamna/types';
import { rowToBiesseCix, rowToHomagMpr, rowToKdtBan, rowToFelderTcn, exportCutlist, POSTPROCESSORS } from './postprocessor.js';

const baseRow: CutlistRow = {
  panel: 'side-L',
  length: 720,
  width: 580,
  thick: 18,
  copies: 2,
  material: 'BWR Ply',
  f: 'PVC-2', b: 'PVC-2', l: 'none', r: 'none',
  grain: 'length',
  info: 'bore F x=32 y=37 d=5 z=12.5; bore F x=688 y=37 d=5 z=12.5; dado B x1=0 y1=20 x2=720 y2=20 z=10; system32 F y=37 d=5 z=13',
};

describe('postprocessor — machining ops', () => {
  it('rowToBiesseCix emits BH / GROOVE / SYS32 setups from info DSL', () => {
    const { filename, contents } = rowToBiesseCix(baseRow, 1, { project: 'p1', author: 'qa' });
    expect(filename).toMatch(/p1-0001-side-L\.cix$/);
    expect(contents).toContain('BEGIN MACRO');
    expect(contents).toMatch(/SETUP=1 TYPE=BH X=32\.00 Y=37\.00/);
    expect(contents).toMatch(/SETUP=2 TYPE=BH X=688\.00/);
    expect(contents).toMatch(/TYPE=GROOVE X1=0\.00 Y1=20\.00 X2=720\.00/);
    expect(contents).toMatch(/TYPE=SYS32 Y=37\.00 PITCH=32 .*XSTART=32 XEND=688\.00/);
    expect(contents).toContain('END MACRO');
  });

  it('rowToBiesseCix omits MACRO block when no ops', () => {
    const { contents } = rowToBiesseCix({ ...baseRow, info: '' }, 1);
    expect(contents).not.toContain('BEGIN MACRO');
  });

  it('rowToHomagMpr emits TY=21/51 blocks per op + KZ-style System32 row', () => {
    const { filename, contents } = rowToHomagMpr(baseRow, 3, { project: 'p1' });
    expect(filename).toMatch(/p1-0003-side-L\.mpr$/);
    expect(contents).toContain('[H]');
    expect(contents).toContain('L=720.00');
    expect(contents).toContain('B=580.00');
    expect(contents).toContain('D=18.00');
    expect(contents).toMatch(/\[002\]\r\nTY=21\r\nXA=32\.00\r\nYA=37\.00/);
    expect(contents).toMatch(/TY=51\r\nXA=0\.00\r\nYA=20\.00\r\nXE=720\.00/);
    expect(contents).toMatch(/KOMM="System32"/);
    expect(contents.endsWith('[ENDE]')).toBe(true);
  });

  it('POSTPROCESSORS registry covers homag + biesse + scm + felder + pgmx + gcode + kdt + tpa', () => {
    expect(Object.keys(POSTPROCESSORS).sort()).toEqual(
      ['biesse', 'felder', 'gcode', 'homag', 'kdt', 'pgmx', 'scm', 'tpa'].sort()
    );
  });

  it('rowToKdtBan emits .ban stock + drills', () => {
    const { filename, contents } = rowToKdtBan(baseRow, 1, { project: 'p1' });
    expect(filename).toMatch(/p1-0001-side-L\.ban$/);
    expect(contents).toContain('[BAN]');
    expect(contents).toContain('L=720.00');
    expect(contents).toContain('W=580.00');
    expect(contents).toContain('T=18.00');
    expect(contents).toContain('DRILL FACE=F X=32.00 Y=37.00');
    expect(contents).toContain('[END]');
  });

  it('rowToFelderTcn emits .tcn XML stock + drills', () => {
    const { filename, contents } = rowToFelderTcn(baseRow, 2, { project: 'p1' });
    expect(filename).toMatch(/p1-0002-side-L\.tcn$/);
    expect(contents).toContain('<TPA');
    expect(contents).toContain('L="720.00"');
    expect(contents).toContain('H="580.00"');
    expect(contents).toContain('S="18.00"');
    expect(contents).toContain('x="32.00" y="37.00"');
  });

  it('exportCutlist returns one file per row for each vendor', () => {
    const rows = [baseRow, { ...baseRow, panel: 'side-R' }];
    for (const v of ['biesse', 'homag', 'pgmx', 'scm', 'felder', 'gcode', 'kdt', 'tpa'] as const) {
      const out = exportCutlist(rows, v, { project: 'p1' });
      expect(out).toHaveLength(2);
      expect(out[0]!.filename).toContain(POSTPROCESSORS[v].fileExt);
    }
  });
});
