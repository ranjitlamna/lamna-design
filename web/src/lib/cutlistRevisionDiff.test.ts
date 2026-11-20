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
