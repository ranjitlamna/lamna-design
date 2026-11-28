import { describe, expect, it } from 'vitest';
import { canonicalizeCutlistRows } from './cutlistHash.js';

const left = {
  panel: 'Left Panel',
  copies: 1,
  thick: 18,
  width: 580,
  length: 720,
  material: 'White Laminate',
  f: '',
  b: '',
  l: '',
  r: '',
};
const shelf = {
  panel: 'Shelf 1',
  copies: 1,
  thick: 18,
  width: 564,
  length: 562,
  material: 'White Laminate',
  f: '',
  b: '',
  l: '',
  r: '',
};

describe('canonicalizeCutlistRows', () => {
  it('changes the factory fingerprint when a different laminate master has the same printed code', () => {
    const finishCatalogue = { manufacturer: 'Stylam', code: '7404 SD', laminateMasterId: 147 };
    expect(canonicalizeCutlistRows([{ ...left, finishCatalogue }]))
      .not.toBe(canonicalizeCutlistRows([{ ...left, finishCatalogue: { ...finishCatalogue, laminateMasterId: 148 } }]));
  });
  it('changes the factory fingerprint when a different sheet is chosen without changing the part', () => {
    const sheet = { projectId: 19, materialId: 4, catalogueName: 'Oak BWR', finish: 'Oak', core: 'BWR' as const,
      thick: 18, width: 1220, length: 2440, hasGrain: true };
    expect(canonicalizeCutlistRows([{ ...left, stockSelection: sheet }]))
      .not.toBe(canonicalizeCutlistRows([{ ...left, stockSelection: { ...sheet, materialId: 5 } }]));
  });
  it('is stable under row reorder', () => {
    expect(canonicalizeCutlistRows([shelf, left])).toBe(canonicalizeCutlistRows([left, shelf]));
  });

  it('changes when a dimension changes', () => {
    expect(canonicalizeCutlistRows([left])).not.toBe(canonicalizeCutlistRows([{ ...left, width: 600 }]));
  });
});
