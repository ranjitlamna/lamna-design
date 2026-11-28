import { describe, expect, it } from 'vitest';
import { edgebandingProgram, edgebandingProgramToCsv, edgebandingProgramToHomagCsv, edgebandingProgramToBiesseCsv, edgebandingProgramToOemCsv } from './edgebandingProgram.js';
import type { CutlistRow } from './types.js';

const row = (over: Partial<CutlistRow> = {}): CutlistRow => ({
  panel: 'Side L',
  copies: 1,
  thick: 18,
  width: 560,
  length: 720,
  material: 'PLY-18',
  f: 'pvc-2mm',
  b: '',
  l: 'pvc-1mm',
  r: 'none',
  info: '',
  ...over,
});

describe('edgebandingProgram', () => {
  it('emits one line per banded edge per copy', () => {
    const lines = edgebandingProgram([row({ copies: 2 })]);
    expect(lines).toHaveLength(4); // f + l × 2 copies
    expect(lines.filter((l) => l.edge === 'f')).toHaveLength(2);
    expect(lines[0]!.lengthMm).toBe(720);
    expect(lines.find((l) => l.edge === 'l')!.lengthMm).toBe(560);
  });

  it('skips none/empty band codes', () => {
    const lines = edgebandingProgram([row({ f: 'none', b: '0', l: '-', r: '' })]);
    expect(lines).toHaveLength(0);
  });

  it('CSV has stable header and escaped panel names', () => {
    const csv = edgebandingProgramToCsv(edgebandingProgram([row({ panel: 'Side, "A"' })]));
    expect(csv.split('\n')[0]).toBe(
      'PanelKey,Panel,Copy,Edge,BandCode,LengthMm,ThickMm,Material,PremillMm'
    );
    expect(csv).toContain('"Side, ""A"""');
  });

  it('OEM homag and biesse CSV variants', () => {
    const lines = edgebandingProgram([row()]);
    const homag = edgebandingProgramToHomagCsv(lines);
    expect(homag.split('\n')[0]).toContain('PartName;Copy');
    expect(homag).toContain('pvc-2mm');
    const biesse = edgebandingProgramToBiesseCsv(lines);
    expect(biesse.split('\n')[0]).toContain('EdgeTape');
    expect(edgebandingProgramToOemCsv(lines, 'homag')).toBe(homag);
  });
});
