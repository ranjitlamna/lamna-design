import { describe, expect, it } from 'vitest';
import type { CutlistRow } from '@lamna/types';
import { materialRequirementCsv, summarizeMaterialRequirements } from './materialRequirementSheet';

describe('material purchasing quantities', () => {
  it('keeps different cores and finishes separate before a project sheet has been assigned', () => {
    const row: CutlistRow = { panel: 'Door', material: 'Panel', stockCore: 'BWR', finishMaterial: 'Oak',
      length: 900, width: 400, thick: 18, copies: 1, f: '', b: '', l: '', r: '', info: '' };
    const summary = summarizeMaterialRequirements([row, { ...row, stockCore: 'MDF' },
      { ...row, finishMaterial: 'Teak' }, row]);
    expect(summary.map(s => [s.core, s.finish, s.panelCount])).toEqual([
      ['BWR', 'Oak', 2], ['MDF', 'Oak', 1], ['BWR', 'Teak', 1],
    ]);
  });
  it('counts every ordered panel and only banded edges and escapes catalogue names in the CSV', () => {
    const row: CutlistRow = { panel: 'Shelf', material: 'Oak, "warm"', length: 1000, width: 500, thick: 18,
      copies: 2, qty: 3, f: '0.8', b: 'bare', l: 'NIL', r: '0', info: '' };
    expect(summarizeMaterialRequirements([row])[0]).toMatchObject({ panelCount: 6, areaM2: 3, edgeBandM: 6 });
    expect(materialRequirementCsv([row], 'Library')).toContain('"Oak, ""warm""",18,6,3.000,6.00,');
  });
});
