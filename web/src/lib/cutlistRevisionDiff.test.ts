import { describe, expect, it } from 'vitest';
import type { CutlistRow } from '@lamna/types';
import { cutlistDiffToCsv, diffCutlistRows } from './cutlistRevisionDiff';

const row = (panel: string, copies = 1): CutlistRow => ({
  panel,
  copies,
  thick: 18,
  width: 600,
  length: 560,
  material: 'mdf-18',
  f: '0',
  b: '0',
  l: '0',
  r: '0',
  info: '',
});

describe('cutlistRevisionDiff', () => {
  it('records a sheet-only reissue and identifies both project stock IDs in CSV', () => {
    const sheet = { projectId: 77, materialId: 10, catalogueName: 'Oak, A', finish: 'Oak', core: 'MDF' as const,
      thick: 18, width: 1200, length: 2400, hasGrain: false };
    const previous = { ...row('Door'), stockSelection: sheet };
    const next = { ...previous, stockSelection: { ...sheet, materialId: 11, width: 1500 } };
    const diff = diffCutlistRows([previous], [next]);
    expect(diff.changed).toHaveLength(1);
    expect(cutlistDiffToCsv(diff, 2, 3)).toContain('"Project 77 #10 Oak, A 18mm 1200x2400 no grain","Project 77 #11 Oak, A 18mm 1500x2400 no grain"');
  });
  it('detects added and removed rows', () => {
    const diff = diffCutlistRows([row('A')], [row('A'), row('B')]);
    expect(diff.added).toHaveLength(1);
    expect(diff.removed).toHaveLength(0);
    const csv = cutlistDiffToCsv(diff, 1, 2);
    expect(csv).toContain('added,B');
    expect(csv).toContain('from r1 to r2');
  });

  it('detects copy count changes', () => {
    const diff = diffCutlistRows([row('A', 1)], [row('A', 2)]);
    expect(diff.changed).toHaveLength(1);
    expect(cutlistDiffToCsv(diff, 2, 3)).toContain('1->2');
  });
});
